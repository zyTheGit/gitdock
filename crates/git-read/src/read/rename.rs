//! 单文件历史与 Blame 的重命名来源识别（ADR-0042）。
//!
//! 只做**精确**判定：父提交里被删除的路径与新路径条目共享同一 blob OID 时视为重命名。
//! 不跑内容相似度近似，因此「重命名同时改内容」不会被跟随，调用方按新增/删除安全降级。
//! 父树扫描受 [`RenameBudget`] 限制：预算耗尽后本页不再尝试识别，避免大仓库退化。

use git_core::{Oid, Result};

use super::gix_error;
use crate::diff::lookup_path;
use crate::util::{find_tree, lossy, oid_from_gix};

/// 单次请求允许扫描的重命名候选树条目预算。
pub(crate) struct RenameBudget {
    remaining: usize,
}

impl RenameBudget {
    pub(crate) fn new(limit: usize) -> Self {
        Self { remaining: limit }
    }

    /// 扣减预算；不足时返回 false 并清零，调用方应停止识别。
    fn try_spend(&mut self, entries: usize) -> bool {
        if self.remaining < entries {
            self.remaining = 0;
            false
        } else {
            self.remaining -= entries;
            true
        }
    }
}

/// 在 `parent_tree` 中找「被 `current_tree` 删除且 blob 等于 `blob`」的旧路径。
///
/// 返回相对仓库根、`/` 分隔的路径；按树条目顺序取第一个满足条件的候选，
/// 结果稳定且通常只需扫描到目标附近即可命中。
pub(crate) fn detect_rename_source(
    repo: &gix::Repository,
    parent_tree: &Oid,
    current_tree: &Oid,
    blob: &Oid,
    budget: &mut RenameBudget,
) -> Result<Option<String>> {
    find_deleted(repo, parent_tree, "", current_tree, blob, budget)
}

fn find_deleted(
    repo: &gix::Repository,
    tree_oid: &Oid,
    prefix: &str,
    current_tree: &Oid,
    blob: &Oid,
    budget: &mut RenameBudget,
) -> Result<Option<String>> {
    let tree = find_tree(repo, tree_oid)?;
    for entry in tree.iter() {
        let entry = entry.map_err(gix_error)?;
        if !budget.try_spend(1) {
            return Ok(None);
        }
        let name = lossy(entry.filename().as_ref());
        let path = format!("{prefix}{name}");
        let mode = entry.mode();
        if mode.is_tree() {
            let child_prefix = format!("{path}/");
            let child_tree = oid_from_gix(entry.oid());
            if let Some(found) =
                find_deleted(repo, &child_tree, &child_prefix, current_tree, blob, budget)?
            {
                return Ok(Some(found));
            }
        } else if !mode.is_commit()
            && oid_from_gix(entry.oid()) == *blob
            && lookup_path(repo, current_tree, &path)?.is_none()
        {
            return Ok(Some(path));
        }
    }
    Ok(None)
}
