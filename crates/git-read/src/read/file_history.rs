//! 单文件提交历史：沿拓扑索引比较目标路径的条目 OID，只发出真正改动过该路径的提交。
//!
//! 规则与边界见 ADR-0031 / ADR-0042：与第一父比较（merge 只按第一父视角），
//! 按「同一 blob OID + 旧路径被删除」精确跟随重命名；cursor 复用 `git-core::cursor`，
//! 重命名后把当前跟踪路径写入游标，翻页仍从旧路径继续。

use std::collections::HashMap;
use std::sync::Arc;

use git_core::{
    decode_cursor, encode_cursor_with_path, ErrorCode, FileHistoryEntryDto, FileHistoryPageDto,
    FileStatus, GraphScope, Oid, Result, UserVisibleError,
};
use gix::prelude::FindExt;

use super::rename::{detect_rename_source, RenameBudget};
use super::{commit_summary, gix_error, GitReadModule, MAX_PAGE_LIMIT};
use crate::index::{self, GraphIndex};
use crate::util::{gix_oid, normalize_repo_path, oid_from_gix};

/// 单次请求最多扫描的提交数：文件长期未改时避免一次扫穿全库。
const MAX_SCAN: usize = 20_000;
/// 首次打开且已命中至少一条提交时的扫描软预算：先行返回首屏结果并让前端按游标续页，
/// 防止冷门历史把弹窗首帧卡死在全页 20,000 次提交扫描上。
const FIRST_PAGE_HIT_SCAN_BUDGET: usize = 2_000;
/// 单次请求用于重命名识别的父树条目预算；耗尽后按 Added 安全降级。
const MAX_RENAME_SCAN_ENTRIES: usize = 50_000;

impl GitReadModule {
    /// 读取一页单文件历史。`oid_or_scope` 解析规则见 ADR-0031 §2.4。
    pub fn read_file_history(
        &self,
        path: &str,
        oid_or_scope: Option<&str>,
        cursor: Option<&str>,
        limit: usize,
    ) -> Result<FileHistoryPageDto> {
        let limit = limit.clamp(1, MAX_PAGE_LIMIT);
        let path = normalize_repo_path(path)?;
        let mut repo = self.repo()?;
        // 历史扫描会反复读取提交头与高层公共目录树；开启对象缓存避免重复 zlib 解压与 delta 重建。
        repo.object_cache_size_if_unset(32 * 1024 * 1024);
        let generation = self.fingerprint(&repo)?;
        let (view_key, index) = self.history_index(&repo, oid_or_scope, generation)?;
        let (start, cursor_path) = start_from_cursor(&index, &view_key, generation, cursor)?;

        // 翻页时沿用游标里的跟踪路径；首页从请求路径开始。
        let mut tracked_path = cursor_path.unwrap_or_else(|| path.clone());
        let mut tracked_parts = split_path(&tracked_path);
        let mut rename_budget = RenameBudget::new(MAX_RENAME_SCAN_ENTRIES);

        let first_page = cursor.is_none();
        let mut entries: Vec<FileHistoryEntryDto> = Vec::new();
        let mut processed: Option<Oid> = None;
        let end_of_scan = (start + MAX_SCAN).min(index.order.len());
        let snapshot = self.refs_snapshot(&repo, generation)?;
        let mut lookup = PathLookupCache::new();
        for (offset, oid) in index.order[start..end_of_scan].iter().enumerate() {
            if entries.len() >= limit
                || (first_page && !entries.is_empty() && offset >= FIRST_PAGE_HIT_SCAN_BUDGET)
            {
                break;
            }
            processed = Some(oid.clone());
            let first_parent = index.first_parent_at(start + offset);
            let change =
                lookup.path_change(&repo, oid, first_parent, &tracked_parts, &mut rename_budget)?;
            let Some(PathChange { status, old_path }) = change else {
                continue;
            };
            entries.push(FileHistoryEntryDto {
                commit: commit_summary(&repo, oid, &snapshot.badges)?,
                status,
                path: tracked_path.clone(),
                old_path: old_path.clone(),
            });
            // 重命名发生后，更早的提交要从旧路径继续回溯。
            if let Some(old_path) = old_path {
                tracked_path = old_path;
                tracked_parts = split_path(&tracked_path);
            }
        }

        let last_position = processed.as_ref().and_then(|oid| index.position(oid));
        let has_more = match last_position {
            Some(position) => position + 1 < index.order.len(),
            None => start < index.order.len(),
        };
        let next_cursor = if has_more {
            processed.map(|oid| {
                // 路径未变化时不写游标，保持与其它分页视图一致的紧凑载荷。
                let path = (tracked_path != path).then_some(tracked_path.as_str());
                encode_cursor_with_path(&view_key, generation, &oid, path)
            })
        } else {
            None
        };
        Ok(FileHistoryPageDto {
            generation,
            path,
            entries,
            next_cursor,
            has_more,
        })
    }

    /// 按起点参数构建（或复用）拓扑索引，返回视图键与索引。
    fn history_index(
        &self,
        repo: &gix::Repository,
        oid_or_scope: Option<&str>,
        generation: u64,
    ) -> Result<(String, Arc<GraphIndex>)> {
        match parse_scope(oid_or_scope)? {
            FileHistoryScope::Graph(scope) => {
                let view_key = scope.view_key();
                let index = self.build_index(repo, &scope, &view_key, generation)?;
                Ok((view_key, index))
            }
            FileHistoryScope::Commit(oid) => {
                let view_key = format!("commit:{oid}");
                if let Some(cached) = self.history_index_cache.lock().as_ref() {
                    if cached.generation == generation && cached.view_key == view_key {
                        return Ok((view_key, Arc::clone(cached)));
                    }
                }
                let snapshot = self.refs_snapshot(repo, generation)?;
                // 起点恰好为当前 HEAD 时直接复用 HEAD 图谱索引。
                if snapshot.head.oid.as_ref() == Some(&oid) {
                    let head_key = GraphScope::Head.view_key();
                    let index = self.build_index(repo, &GraphScope::Head, &head_key, generation)?;
                    return Ok((view_key, index));
                }
                // 优先从当前同代际完整主图谱索引纯内存派生子图（< 1ms），避免再次全仓 rev_walk + 排序；
                // 跳过仅主线索引（`:first_parent`），避免丢失被合并支线里的文件历史。
                let derived = {
                    let guard = self.index_cache.lock();
                    guard
                        .as_ref()
                        .filter(|cached| {
                            cached.generation == generation
                                && !cached.view_key.ends_with(":first_parent")
                        })
                        .and_then(|cached| cached.derive_commit_subgraph(&oid, &view_key))
                        .map(Arc::new)
                };
                let index = match derived {
                    Some(subgraph) => subgraph,
                    None => Arc::new(index::build(
                        repo,
                        std::slice::from_ref(&oid),
                        &view_key,
                        generation,
                        None,
                    )?),
                };
                *self.history_index_cache.lock() = Some(Arc::clone(&index));
                Ok((view_key, index))
            }
        }
    }
}

type TreeLookupHit = Option<(gix::object::tree::EntryMode, gix::ObjectId)>;

/// 一条历史条目的改动：状态 + 发生精确重命名时的旧路径。
struct PathChange {
    status: FileStatus,
    old_path: Option<String>,
}

/// 单次文件历史扫描期间的记忆化同步树剪枝查找器：
/// 1. 使用 `find_commit_iter` + `commit_trees` 仅解析 root tree OID（跳过正文/作者），避免重复读取；
/// 2. 使用 `find_tree_iter` 复用单缓冲区按原始字节比对树条目（零每树堆分配）；
/// 3. 按「树 OID + 子项名」缓存查询结果，支持重命名后切换路径而不重复遍历。
struct PathLookupCache {
    child_entries: HashMap<gix::ObjectId, Vec<(Vec<u8>, TreeLookupHit)>>,
    commit_trees: HashMap<gix::ObjectId, gix::ObjectId>,
    commit_buf: Vec<u8>,
    tree_buf: Vec<u8>,
}

impl PathLookupCache {
    fn new() -> Self {
        Self {
            child_entries: HashMap::new(),
            commit_trees: HashMap::new(),
            commit_buf: Vec::new(),
            tree_buf: Vec::new(),
        }
    }

    fn commit_tree(
        &mut self,
        repo: &gix::Repository,
        commit_id: gix::ObjectId,
    ) -> Result<gix::ObjectId> {
        if let Some(&tree_id) = self.commit_trees.get(&commit_id) {
            return Ok(tree_id);
        }
        let tree_id = repo
            .objects
            .find_commit_iter(&commit_id, &mut self.commit_buf)
            .map_err(gix_error)?
            .tree_id()
            .map_err(gix_error)?;
        self.commit_trees.insert(commit_id, tree_id);
        Ok(tree_id)
    }

    fn child_entry(
        &mut self,
        repo: &gix::Repository,
        tree_id: gix::ObjectId,
        name: &[u8],
    ) -> Result<TreeLookupHit> {
        if let Some(cached) = self.child_entries.get(&tree_id) {
            if let Some((_, hit)) = cached.iter().find(|(key, _)| key == name) {
                return Ok(*hit);
            }
        }
        let mut iter = repo
            .objects
            .find_tree_iter(&tree_id, &mut self.tree_buf)
            .map_err(gix_error)?;
        let mut matched: TreeLookupHit = None;
        for entry in &mut iter {
            let entry = entry.map_err(gix_error)?;
            let entry_name: &[u8] = entry.filename.as_ref();
            if entry_name == name {
                matched = Some((entry.mode, entry.oid.to_owned()));
                break;
            }
        }
        self.child_entries
            .entry(tree_id)
            .or_default()
            .push((name.to_vec(), matched));
        Ok(matched)
    }

    fn lookup_leaf(
        &mut self,
        repo: &gix::Repository,
        mut tree_id: gix::ObjectId,
        parts: &[Vec<u8>],
    ) -> Result<TreeLookupHit> {
        for (depth, part) in parts.iter().enumerate() {
            let Some((mode, oid)) = self.child_entry(repo, tree_id, part)? else {
                return Ok(None);
            };
            if depth + 1 == parts.len() {
                return Ok(Some((mode, oid)));
            }
            if !mode.is_tree() {
                return Ok(None);
            }
            tree_id = oid;
        }
        Ok(None)
    }

    /// 沿路径段同步比对父子树：同深度下目录/条目 OID 相同立刻返回 None，不穿透无关子树。
    fn path_status_between(
        &mut self,
        repo: &gix::Repository,
        old_tree: Option<gix::ObjectId>,
        new_tree: Option<gix::ObjectId>,
        parts: &[Vec<u8>],
        depth: usize,
    ) -> Result<Option<FileStatus>> {
        if old_tree == new_tree {
            return Ok(None);
        }
        let Some(tail) = parts.get(depth..) else {
            return Ok(None);
        };
        match (old_tree, new_tree) {
            (None, Some(new_id)) => Ok(self
                .lookup_leaf(repo, new_id, tail)?
                .map(|_| FileStatus::Added)),
            (Some(old_id), None) => Ok(self
                .lookup_leaf(repo, old_id, tail)?
                .map(|_| FileStatus::Deleted)),
            (None, None) => Ok(None),
            (Some(old_id), Some(new_id)) => {
                let Some(part) = parts.get(depth) else {
                    return Ok(None);
                };
                let old_child = self.child_entry(repo, old_id, part)?;
                let new_child = self.child_entry(repo, new_id, part)?;
                if old_child == new_child {
                    return Ok(None);
                }
                if depth + 1 == parts.len() {
                    return Ok(classify_leaf(old_child, new_child));
                }
                let next_old = old_child.and_then(|(mode, oid)| mode.is_tree().then_some(oid));
                let next_new = new_child.and_then(|(mode, oid)| mode.is_tree().then_some(oid));
                self.path_status_between(repo, next_old, next_new, parts, depth + 1)
            }
        }
    }

    /// 该提交相对第一父对目标路径的改动（含精确重命名识别）；未改动返回 None。
    fn path_change(
        &mut self,
        repo: &gix::Repository,
        oid: &Oid,
        first_parent: Option<&Oid>,
        parts: &[Vec<u8>],
        rename_budget: &mut RenameBudget,
    ) -> Result<Option<PathChange>> {
        let commit_id = gix_oid(oid)?;
        let new_tree = self.commit_tree(repo, commit_id)?;
        let parent_tree = match first_parent {
            Some(parent_oid) => Some(self.commit_tree(repo, gix_oid(parent_oid)?)?),
            None => None,
        };
        let Some(status) = self.path_status_between(repo, parent_tree, Some(new_tree), parts, 0)?
        else {
            return Ok(None);
        };
        if status == FileStatus::Added {
            if let (Some(parent_tree), Some((mode, blob))) =
                (parent_tree, self.lookup_leaf(repo, new_tree, parts)?)
            {
                // 只对普通文件做精确重命名识别；子树与 gitlink 不参与。
                if !mode.is_tree() && !mode.is_commit() {
                    let old_path = detect_rename_source(
                        repo,
                        &oid_from_gix(&parent_tree),
                        &oid_from_gix(&new_tree),
                        &oid_from_gix(&blob),
                        rename_budget,
                    )?;
                    if let Some(old_path) = old_path {
                        return Ok(Some(PathChange {
                            status: FileStatus::Renamed,
                            old_path: Some(old_path),
                        }));
                    }
                }
            }
        }
        Ok(Some(PathChange {
            status,
            old_path: None,
        }))
    }
}

fn classify_leaf(old_entry: TreeLookupHit, new_entry: TreeLookupHit) -> Option<FileStatus> {
    match (old_entry, new_entry) {
        (None, None) => None,
        (None, Some(_)) => Some(FileStatus::Added),
        (Some(_), None) => Some(FileStatus::Deleted),
        (Some((old_mode, old_oid)), Some((new_mode, new_oid))) => {
            if old_oid != new_oid {
                Some(FileStatus::Modified)
            } else if old_mode != new_mode {
                Some(FileStatus::TypeChanged)
            } else {
                None
            }
        }
    }
}

/// 把仓库相对路径拆成逐级字节段；空段忽略。
fn split_path(path: &str) -> Vec<Vec<u8>> {
    path.split('/')
        .filter(|part| !part.is_empty())
        .map(|part| part.as_bytes().to_vec())
        .collect()
}

/// 起点参数：图谱视图或显式提交。
enum FileHistoryScope {
    Graph(GraphScope),
    Commit(Oid),
}

/// 解析 `head` / `all` / 分支名 / 完整 OID；空值等价 head。
fn parse_scope(oid_or_scope: Option<&str>) -> Result<FileHistoryScope> {
    let Some(value) = oid_or_scope.map(str::trim).filter(|v| !v.is_empty()) else {
        return Ok(FileHistoryScope::Graph(GraphScope::Head));
    };
    match value {
        "head" => Ok(FileHistoryScope::Graph(GraphScope::Head)),
        "all" => Ok(FileHistoryScope::Graph(GraphScope::All)),
        other => match Oid::new(other) {
            Ok(oid) => Ok(FileHistoryScope::Commit(oid)),
            Err(_) => Ok(FileHistoryScope::Graph(GraphScope::Branch(
                other.to_owned(),
            ))),
        },
    }
}

fn stale_cursor() -> UserVisibleError {
    UserVisibleError::new(ErrorCode::CursorStale, "仓库状态已变化，请刷新后重新加载")
        .with_key("errors.fileHistoryCursorStale")
}

fn cursor_invalid(message: &str) -> UserVisibleError {
    UserVisibleError::new(ErrorCode::CursorInvalid, message)
        .with_key("errors.fileHistoryCursorViewMismatch")
}

/// 校验 cursor 并换算成索引起点（游标指向最后处理过的提交之后）与跟踪路径。
fn start_from_cursor(
    index: &GraphIndex,
    view_key: &str,
    generation: u64,
    cursor: Option<&str>,
) -> Result<(usize, Option<String>)> {
    let Some(token) = cursor else {
        return Ok((0, None));
    };
    let data = decode_cursor(token)?;
    if data.generation != generation {
        return Err(stale_cursor());
    }
    if data.view_key != view_key {
        return Err(cursor_invalid("分页游标与当前文件历史不匹配，请重新加载"));
    }
    let after = Oid::new(data.after).map_err(|e| {
        UserVisibleError::new(ErrorCode::CursorInvalid, "分页游标中的 OID 无效")
            .with_key("errors.fileHistoryCursorOidInvalid")
            .with_detail(e.to_string())
    })?;
    let start = index
        .position(&after)
        .map(|position| position + 1)
        .ok_or_else(stale_cursor)?;
    let path = match data.path.as_deref() {
        Some(path) => Some(
            normalize_repo_path(path)
                .map_err(|_| cursor_invalid("分页游标中的路径无效，请重新加载"))?,
        ),
        None => None,
    };
    Ok((start, path))
}
