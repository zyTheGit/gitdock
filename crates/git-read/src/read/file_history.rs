//! 单文件提交历史：沿拓扑索引比较目标路径的条目 OID，只发出真正改动过该路径的提交。
//!
//! 规则与边界见 ADR-0031：与第一父比较（merge 只按第一父视角），首版不追踪重命名，
//! cursor 复用 `git-core::cursor`（内部只记录最后处理过的提交 OID）。

use std::collections::HashMap;
use std::sync::Arc;

use git_core::{
    decode_cursor, encode_cursor, ErrorCode, FileHistoryEntryDto, FileHistoryPageDto, FileStatus,
    GraphScope, Oid, Result, UserVisibleError,
};
use gix::prelude::FindExt;

use super::{commit_summary, gix_error, GitReadModule, MAX_PAGE_LIMIT};
use crate::index::{self, GraphIndex};
use crate::util::{gix_oid, normalize_repo_path};

/// 单次请求最多扫描的提交数：文件长期未改时避免一次扫穿全库。
const MAX_SCAN: usize = 20_000;
/// 首次打开且已命中至少一条提交时的扫描软预算：先行返回首屏结果并让前端按游标续页，
/// 防止冷门历史把弹窗首帧卡死在全页 20,000 次提交扫描上。
const FIRST_PAGE_HIT_SCAN_BUDGET: usize = 2_000;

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
        let start = start_from_cursor(&index, &view_key, generation, cursor)?;

        let first_page = cursor.is_none();
        let mut entries: Vec<FileHistoryEntryDto> = Vec::new();
        let mut processed: Option<Oid> = None;
        let end_of_scan = (start + MAX_SCAN).min(index.order.len());
        let snapshot = self.refs_snapshot(&repo, generation)?;
        let mut lookup = PathLookupCache::new(&path);
        for (offset, oid) in index.order[start..end_of_scan].iter().enumerate() {
            if entries.len() >= limit
                || (first_page && !entries.is_empty() && offset >= FIRST_PAGE_HIT_SCAN_BUDGET)
            {
                break;
            }
            processed = Some(oid.clone());
            let first_parent = index.first_parent_at(start + offset);
            if let Some(status) = lookup.path_status(&repo, oid, first_parent)? {
                entries.push(FileHistoryEntryDto {
                    commit: commit_summary(&repo, oid, &snapshot.badges)?,
                    status,
                    old_path: None,
                });
            }
        }

        let last_position = processed.as_ref().and_then(|oid| index.position(oid));
        let has_more = match last_position {
            Some(position) => position + 1 < index.order.len(),
            None => start < index.order.len(),
        };
        let next_cursor = if has_more {
            processed.map(|oid| encode_cursor(&view_key, generation, &oid))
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

/// 单次文件历史扫描期间的记忆化同步树剪枝查找器：
/// 1. 使用 `find_commit_iter` + `commit_trees` 仅解析 root tree OID（跳过正文/作者），避免重复读取；
/// 2. 使用 `find_tree_iter` 复用单缓冲区按原始字节比对树条目（零每树堆分配）；
/// 3. 逐层同步比对父子树在同一路径段下的直接子项，未改动的祖先目录在顶层即 O(1) 短路返回。
struct PathLookupCache<'a> {
    parts: Vec<&'a [u8]>,
    child_entries: HashMap<(gix::ObjectId, usize), TreeLookupHit>,
    commit_trees: HashMap<gix::ObjectId, gix::ObjectId>,
    commit_buf: Vec<u8>,
    tree_buf: Vec<u8>,
}

impl<'a> PathLookupCache<'a> {
    fn new(path: &'a str) -> Self {
        let parts = path
            .split('/')
            .filter(|part| !part.is_empty())
            .map(str::as_bytes)
            .collect();
        Self {
            parts,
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
        depth: usize,
    ) -> Result<TreeLookupHit> {
        let Some(&target_part) = self.parts.get(depth) else {
            return Ok(None);
        };
        if let Some(&cached) = self.child_entries.get(&(tree_id, depth)) {
            return Ok(cached);
        }
        let mut iter = repo
            .objects
            .find_tree_iter(&tree_id, &mut self.tree_buf)
            .map_err(gix_error)?;
        let mut matched: TreeLookupHit = None;
        for entry in &mut iter {
            let entry = entry.map_err(gix_error)?;
            let name: &[u8] = entry.filename.as_ref();
            if name == target_part {
                matched = Some((entry.mode, entry.oid.to_owned()));
                break;
            }
        }
        self.child_entries.insert((tree_id, depth), matched);
        Ok(matched)
    }

    fn lookup_leaf(
        &mut self,
        repo: &gix::Repository,
        mut tree_id: gix::ObjectId,
        mut depth: usize,
    ) -> Result<TreeLookupHit> {
        loop {
            let Some((mode, oid)) = self.child_entry(repo, tree_id, depth)? else {
                return Ok(None);
            };
            if depth + 1 == self.parts.len() {
                return Ok(Some((mode, oid)));
            }
            if !mode.is_tree() {
                return Ok(None);
            }
            tree_id = oid;
            depth += 1;
        }
    }

    /// 沿路径段同步比对父子树：同深度下目录/条目 OID 相同立刻返回 None，不穿透无关子树。
    fn path_status_between(
        &mut self,
        repo: &gix::Repository,
        old_tree: Option<gix::ObjectId>,
        new_tree: Option<gix::ObjectId>,
        depth: usize,
    ) -> Result<Option<FileStatus>> {
        if old_tree == new_tree {
            return Ok(None);
        }
        match (old_tree, new_tree) {
            (None, Some(new_id)) => Ok(self
                .lookup_leaf(repo, new_id, depth)?
                .map(|_| FileStatus::Added)),
            (Some(old_id), None) => Ok(self
                .lookup_leaf(repo, old_id, depth)?
                .map(|_| FileStatus::Deleted)),
            (None, None) => Ok(None),
            (Some(old_id), Some(new_id)) => {
                let old_child = self.child_entry(repo, old_id, depth)?;
                let new_child = self.child_entry(repo, new_id, depth)?;
                if old_child == new_child {
                    return Ok(None);
                }
                if depth + 1 == self.parts.len() {
                    return Ok(classify_leaf(old_child, new_child));
                }
                let next_old = old_child.and_then(|(mode, oid)| mode.is_tree().then_some(oid));
                let next_new = new_child.and_then(|(mode, oid)| mode.is_tree().then_some(oid));
                self.path_status_between(repo, next_old, next_new, depth + 1)
            }
        }
    }

    /// 该提交相对第一父对目标路径的改动类型；未改动返回 None。
    fn path_status(
        &mut self,
        repo: &gix::Repository,
        oid: &Oid,
        first_parent: Option<&Oid>,
    ) -> Result<Option<FileStatus>> {
        let commit_id = gix_oid(oid)?;
        let new_tree = self.commit_tree(repo, commit_id)?;
        let parent_tree = match first_parent {
            Some(parent_oid) => Some(self.commit_tree(repo, gix_oid(parent_oid)?)?),
            None => None,
        };
        self.path_status_between(repo, parent_tree, Some(new_tree), 0)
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

/// 校验 cursor 并换算成索引起点（游标指向最后处理过的提交之后）。
fn start_from_cursor(
    index: &GraphIndex,
    view_key: &str,
    generation: u64,
    cursor: Option<&str>,
) -> Result<usize> {
    let Some(token) = cursor else {
        return Ok(0);
    };
    let data = decode_cursor(token)?;
    if data.generation != generation {
        return Err(stale_cursor());
    }
    if data.view_key != view_key {
        return Err(UserVisibleError::new(
            ErrorCode::CursorInvalid,
            "分页游标与当前文件历史不匹配，请重新加载",
        )
        .with_key("errors.fileHistoryCursorViewMismatch"));
    }
    let after = Oid::new(data.after).map_err(|e| {
        UserVisibleError::new(ErrorCode::CursorInvalid, "分页游标中的 OID 无效")
            .with_key("errors.fileHistoryCursorOidInvalid")
            .with_detail(e.to_string())
    })?;
    index
        .position(&after)
        .map(|position| position + 1)
        .ok_or_else(stale_cursor)
}
