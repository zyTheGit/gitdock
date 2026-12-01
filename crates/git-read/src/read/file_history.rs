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

use super::{commit_summary, gix_error, GitReadModule, MAX_PAGE_LIMIT};
use crate::index::{self, GraphIndex};
use crate::util::{gix_oid, normalize_repo_path};

/// 单次请求最多扫描的提交数：文件长期未改时避免一次扫穿全库。
const MAX_SCAN: usize = 20_000;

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
        let repo = self.repo()?;
        let generation = self.fingerprint(&repo)?;
        let (view_key, index) = self.history_index(&repo, oid_or_scope, generation)?;
        let start = start_from_cursor(&index, &view_key, generation, cursor)?;

        let mut entries: Vec<FileHistoryEntryDto> = Vec::new();
        let mut processed: Option<Oid> = None;
        let end_of_scan = (start + MAX_SCAN).min(index.order.len());
        let snapshot = self.refs_snapshot(&repo, generation)?;
        let mut lookup = PathLookupCache::new(&path);
        for oid in &index.order[start..end_of_scan] {
            if entries.len() >= limit {
                break;
            }
            processed = Some(oid.clone());
            if let Some(status) = lookup.path_status(&repo, oid)? {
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
                let snapshot = self.refs_snapshot(repo, generation)?;
                // 起点恰好为当前 HEAD 时复用 HEAD 索引（共享内存/磁盘与遍历结果）；
                // 其他旧提交不落盘写入临时文件，避免 I/O 卡顿并挤占图谱缓存配额。
                let index = if snapshot.head.oid.as_ref() == Some(&oid) {
                    let head_key = GraphScope::Head.view_key();
                    self.build_index(repo, &GraphScope::Head, &head_key, generation)?
                } else {
                    Arc::new(index::build(
                        repo,
                        std::slice::from_ref(&oid),
                        &view_key,
                        generation,
                        None,
                    )?)
                };
                Ok((view_key, index))
            }
        }
    }
}

type TreeLookupHit = Option<(gix::object::tree::EntryMode, gix::ObjectId)>;

/// 单次文件历史扫描期间的记忆化路径查找器：
/// 1. 路径段预先切为 `&[u8]`，遍历树条目时按原始字节比对（零 `String` 分配）；
/// 2. 缓存 `(tree_id, depth)` 查找到达末端的条目，未改动的子树与目录前缀直接 O(1) 命中；
/// 3. 缓存 `commit_id -> root_tree_id`，相邻提交与父提交不重复读取 commit 对象。
struct PathLookupCache<'a> {
    parts: Vec<&'a [u8]>,
    tree_entries: HashMap<(gix::ObjectId, usize), TreeLookupHit>,
    commit_trees: HashMap<gix::ObjectId, gix::ObjectId>,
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
            tree_entries: HashMap::new(),
            commit_trees: HashMap::new(),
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
        let commit = repo.find_commit(commit_id).map_err(gix_error)?;
        let tree_id = commit.tree_id().map_err(gix_error)?.detach();
        self.commit_trees.insert(commit_id, tree_id);
        Ok(tree_id)
    }

    fn lookup_at(
        &mut self,
        repo: &gix::Repository,
        tree_id: gix::ObjectId,
        depth: usize,
    ) -> Result<TreeLookupHit> {
        let Some(&target_part) = self.parts.get(depth) else {
            return Ok(None);
        };
        if let Some(&cached) = self.tree_entries.get(&(tree_id, depth)) {
            return Ok(cached);
        }
        let tree = repo.find_tree(tree_id).map_err(gix_error)?;
        let mut matched: Option<(gix::object::tree::EntryMode, gix::ObjectId)> = None;
        for entry in tree.iter() {
            let entry = entry.map_err(gix_error)?;
            let name: &[u8] = entry.filename().as_ref();
            if name == target_part {
                matched = Some((entry.mode(), entry.oid().to_owned()));
                break;
            }
        }
        let result = match matched {
            Some((mode, oid)) if depth + 1 == self.parts.len() => Some((mode, oid)),
            Some((mode, child_tree)) if mode.is_tree() => {
                self.lookup_at(repo, child_tree, depth + 1)?
            }
            _ => None,
        };
        self.tree_entries.insert((tree_id, depth), result);
        Ok(result)
    }

    /// 该提交相对第一父对目标路径的改动类型；未改动返回 None。
    fn path_status(&mut self, repo: &gix::Repository, oid: &Oid) -> Result<Option<FileStatus>> {
        let commit_id = gix_oid(oid)?;
        let commit = repo.find_commit(commit_id).map_err(gix_error)?;
        let new_tree = commit.tree_id().map_err(gix_error)?.detach();
        self.commit_trees.entry(commit_id).or_insert(new_tree);

        let parent_tree = match commit.parent_ids().next() {
            Some(parent) => Some(self.commit_tree(repo, parent.detach())?),
            None => None,
        };
        if parent_tree == Some(new_tree) {
            return Ok(None);
        }

        let new_entry = self.lookup_at(repo, new_tree, 0)?;
        let old_entry = match parent_tree {
            Some(tree_id) => self.lookup_at(repo, tree_id, 0)?,
            None => None,
        };
        Ok(match (old_entry, new_entry) {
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
        })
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
