//! 分支类操作的 Gate 校验（ADR 0008 §2）。
//!
//! bare 与中断态由 gate.rs 的 `validate` 前置统一拒绝；这里只校验分支名、
//! 目标存在性与当前/其他 worktree 占用等 refs 层规则。

use std::collections::BTreeMap;

use git_core::{
    ErrorCode, GateIssueDto, Result, UserVisibleError, WarningDto, WriteKind, WriteRequest,
};

use crate::command::HeadInfo;
use crate::remote;
use crate::status::{dirty_parts, StatusDetail, StatusEntry};
use crate::GitWriteModule;

/// Gate 报告中受影响文件清单的上限；超出部分由 `affected_total` 说明。
const MAX_AFFECTED_PATHS: usize = 50;

/// 分支类 Gate 校验结果：`issues` / `warnings` / 受影响文件并入 Gate 报告，
/// summary 三元组用于确认框。
pub(crate) struct RefGateResult {
    pub(crate) issues: Vec<GateIssueDto>,
    pub(crate) warnings: Vec<WarningDto>,
    pub(crate) affected_paths: Vec<String>,
    pub(crate) affected_total: usize,
    pub(crate) summary: String,
    pub(crate) summary_key: &'static str,
    pub(crate) summary_args: Option<BTreeMap<String, String>>,
}

impl RefGateResult {
    fn plain(
        issues: Vec<GateIssueDto>,
        summary: String,
        summary_key: &'static str,
        summary_args: Option<BTreeMap<String, String>>,
    ) -> Self {
        Self {
            issues,
            warnings: Vec::new(),
            affected_paths: Vec::new(),
            affected_total: 0,
            summary,
            summary_key,
            summary_args,
        }
    }
}

/// dirty / staged / untracked 的切换类 warning 与受影响文件清单（ADR-0002）。
///
/// `switch_branch` 与 `checkout_remote_branch` 共用：只在与目标分支改动路径
/// 相交时给出 warning 与受影响清单，不相交时静默放行（不自动 stash / reset / clean）。
pub(crate) struct DirtySwitchContext {
    pub(crate) warnings: Vec<WarningDto>,
    pub(crate) affected_paths: Vec<String>,
    pub(crate) affected_total: usize,
}

impl DirtySwitchContext {
    fn empty() -> Self {
        Self {
            warnings: Vec::new(),
            affected_paths: Vec::new(),
            affected_total: 0,
        }
    }
}

pub(crate) fn dirty_switch_context(
    module: &GitWriteModule,
    detail: &StatusDetail,
    target_ref: &str,
) -> DirtySwitchContext {
    let status = &detail.summary;
    if status.staged == 0 && status.tracked == 0 && status.untracked == 0 {
        return DirtySwitchContext::empty();
    }
    let dirty_files: Vec<&StatusEntry> = detail
        .entries
        .iter()
        .filter(|entry| !entry.conflicted)
        .collect();
    if dirty_files.is_empty() {
        return DirtySwitchContext::empty();
    }
    // 目标分支改动路径取不到时保守地回到全量 dirty 提醒，避免掩盖覆盖风险。
    let changed = match target_changed_paths(module, target_ref) {
        Some(paths) => paths,
        None => return dirty_context(detail, &dirty_files),
    };
    let overlapping: Vec<&StatusEntry> = dirty_files
        .into_iter()
        .filter(|entry| switch_path_overlaps(entry, &changed))
        .collect();
    if overlapping.is_empty() {
        return DirtySwitchContext::empty();
    }
    dirty_context(detail, &overlapping)
}

fn dirty_context(detail: &StatusDetail, files: &[&StatusEntry]) -> DirtySwitchContext {
    let affected_total = files.len();
    let affected_paths = files
        .iter()
        .take(MAX_AFFECTED_PATHS)
        .map(|entry| entry.path.clone())
        .collect();
    let parts = dirty_parts(&detail.summary);
    DirtySwitchContext {
        warnings: vec![WarningDto::new(
            "worktree_dirty",
            format!(
                "目标分支与工作区 {affected_total} 个未提交文件重叠（{parts}）；不会自动 stash，改动会保留"
            ),
        )
        .with_arg("total", affected_total.to_string())
        .with_arg("parts", parts)],
        affected_paths,
        affected_total,
    }
}

/// `git diff --name-only -z --no-renames HEAD <target_ref> --`；失败返回 None。
fn target_changed_paths(module: &GitWriteModule, target_ref: &str) -> Option<Vec<String>> {
    let output = module
        .run_readonly(&[
            "diff",
            "--name-only",
            "-z",
            "--no-renames",
            "HEAD",
            target_ref,
            "--",
        ])
        .ok()?;
    if !output.status.success() {
        return None;
    }
    Some(
        output
            .stdout
            .split(|byte| *byte == 0)
            .filter(|path| !path.is_empty())
            .map(|path| String::from_utf8_lossy(path).into_owned())
            .collect(),
    )
}

fn switch_path_overlaps(entry: &StatusEntry, changed: &[String]) -> bool {
    if changed
        .iter()
        .any(|path| path == &entry.path || entry.old_path.as_deref() == Some(path.as_str()))
    {
        return true;
    }
    if !entry.untracked {
        return false;
    }
    let dir_prefix = format!("{}/", entry.path.trim_end_matches('/'));
    changed.iter().any(|path| path.starts_with(&dir_prefix))
}

/// 分支创建、删除、重命名与远程分支检出的 Gate 校验。
pub(crate) fn validate_branch_change(
    module: &GitWriteModule,
    request: &WriteRequest,
    head: &HeadInfo,
    detail: &StatusDetail,
) -> Result<RefGateResult> {
    let branch = request.branch.as_deref().ok_or_else(|| {
        UserVisibleError::new(ErrorCode::InvalidArgument, "缺少分支名")
            .with_key("errors.commandMissingBranch")
    })?;
    match request.kind {
        WriteKind::CreateBranch | WriteKind::CreateBranchCheckout => validate_create(
            module,
            branch,
            request.oid.as_ref(),
            head,
            detail,
            request.kind == WriteKind::CreateBranchCheckout,
        ),
        WriteKind::DeleteBranch => {
            validate_delete(module, branch, head, request.force.unwrap_or(false))
        }
        WriteKind::RenameBranch => {
            validate_rename(module, branch, request.new_name.as_deref(), head)
        }
        WriteKind::CheckoutRemoteBranch => {
            validate_checkout_remote(module, branch, request.new_name.as_deref(), head, detail)
        }
        other => unreachable!("非分支操作进入 branch::gate: {other:?}"),
    }
}

fn validate_create(
    module: &GitWriteModule,
    branch: &str,
    oid: Option<&git_core::Oid>,
    head: &HeadInfo,
    detail: &StatusDetail,
    checkout: bool,
) -> Result<RefGateResult> {
    let mut issues = Vec::new();
    let mut warnings = Vec::new();
    let mut affected_paths = Vec::new();
    let mut affected_total = 0;

    if invalid_ref_name(module, "refs/heads", branch)? {
        issues.push(issue(
            "gate_invalid_branch_name",
            "分支名不合法：不能为空、不能以 \"-\" 开头，也不能包含空格或控制字符",
        ));
    }
    if module.local_branch_exists(branch)? {
        issues.push(
            issue("gate_branch_exists", format!("本地分支 {branch} 已存在"))
                .with_arg("branch", branch),
        );
    }

    let start = oid.map(|value| value.as_str());
    match start {
        Some(oid) => {
            if !module.commit_exists(oid)? {
                issues.push(
                    issue("gate_branch_start_invalid", "起点提交不存在或不是提交对象")
                        .with_arg("oid", oid),
                );
            }
        }
        None => {
            if head.unborn {
                issues.push(issue(
                    "gate_unborn_head_branch",
                    "当前分支尚无提交，无法作为新分支的起点",
                ));
            }
        }
    }

    // 创建并切换到新分支（ADR-0046）：复用切换类工作区保护（冲突索引拒绝、dirty 重叠 warning）。
    if checkout {
        if detail.summary.conflicted > 0 {
            issues.push(
                issue(
                    "gate_conflicted_index_switch",
                    format!(
                        "索引中还有 {} 个未解决冲突文件，请先在终端解决后再切换分支",
                        detail.summary.conflicted
                    ),
                )
                .with_arg("n", detail.summary.conflicted.to_string()),
            );
        }
        let target_ref = start.unwrap_or("HEAD");
        let dirty = dirty_switch_context(module, detail, target_ref);
        warnings = dirty.warnings;
        affected_paths = dirty.affected_paths;
        affected_total = dirty.affected_total;
    }

    let (summary, summary_key, summary_args) = if checkout {
        let start_label = start.map(short_oid).unwrap_or("HEAD");
        (
            match start {
                Some(oid) => format!(
                    "将创建并切换到本地分支 {branch}（起点提交 {}）",
                    short_oid(oid)
                ),
                None => format!("将基于当前 HEAD 创建并切换到本地分支 {branch}"),
            },
            "errors.gateSummaryBranchCreateCheckout",
            args_map(&[("branch", branch), ("oid", start_label)]),
        )
    } else {
        match start {
            Some(oid) => (
                format!("将创建本地分支 {branch}，起点提交 {}", short_oid(oid)),
                "errors.gateSummaryBranchCreate",
                args_map(&[("branch", branch), ("oid", short_oid(oid))]),
            ),
            None => (
                format!("将基于当前 HEAD 创建本地分支 {branch}"),
                "errors.gateSummaryBranchCreate",
                args_map(&[("branch", branch)]),
            ),
        }
    };
    Ok(RefGateResult {
        issues,
        warnings,
        affected_paths,
        affected_total,
        summary,
        summary_key,
        summary_args,
    })
}

fn validate_delete(
    module: &GitWriteModule,
    branch: &str,
    head: &HeadInfo,
    force: bool,
) -> Result<RefGateResult> {
    let mut issues = Vec::new();

    if !module.local_branch_exists(branch)? {
        issues.push(
            issue("gate_branch_missing", format!("本地分支 {branch} 不存在"))
                .with_arg("branch", branch),
        );
    } else {
        if head.branch.as_deref() == Some(branch) {
            issues.push(
                issue(
                    "gate_branch_current",
                    format!("不能删除当前分支 {branch}，请先切换到其他分支"),
                )
                .with_arg("branch", branch),
            );
        }
        if let Some(path) = module.worktree_owner(branch, head.branch.as_deref())? {
            issues.push(
                issue(
                    "gate_branch_checked_out",
                    format!("分支 {branch} 已被其他 worktree 占用：{path}"),
                )
                .with_arg("branch", branch)
                .with_arg("path", path),
            );
        }
    }

    if force {
        let mut result = RefGateResult::plain(
            issues,
            format!("将强制删除本地分支 {branch}，未合并的提交会丢失"),
            "errors.gateSummaryBranchForceDelete",
            args_map(&[("branch", branch)]),
        );
        result.warnings = vec![WarningDto::new(
            "branch_force_delete",
            format!("强制删除本地分支 {branch}，未合并提交不可恢复"),
        )
        .with_arg("branch", branch)];
        return Ok(result);
    }
    Ok(RefGateResult::plain(
        issues,
        format!("将删除本地分支 {branch}；仅已合并分支可删除"),
        "errors.gateSummaryBranchDelete",
        args_map(&[("branch", branch)]),
    ))
}

fn validate_rename(
    module: &GitWriteModule,
    branch: &str,
    new_name: Option<&str>,
    head: &HeadInfo,
) -> Result<RefGateResult> {
    let new_name = new_name.unwrap_or("");
    let mut issues = Vec::new();

    if branch == new_name {
        issues.push(issue("gate_branch_rename_same", "新旧分支名相同"));
    }
    if invalid_ref_name(module, "refs/heads", new_name)? {
        issues.push(
            issue(
                "gate_invalid_branch_name",
                "分支名不合法：不能为空、不能以 \"-\" 开头，也不能包含空格或控制字符",
            )
            .with_arg("branch", new_name),
        );
    } else if module.local_branch_exists(new_name)? {
        issues.push(
            issue("gate_branch_exists", format!("本地分支 {new_name} 已存在"))
                .with_arg("branch", new_name),
        );
    }
    if !module.local_branch_exists(branch)? {
        issues.push(
            issue("gate_branch_missing", format!("本地分支 {branch} 不存在"))
                .with_arg("branch", branch),
        );
    } else if let Some(path) = module.worktree_owner(branch, head.branch.as_deref())? {
        issues.push(
            issue(
                "gate_branch_checked_out",
                format!("分支 {branch} 已被其他 worktree 占用：{path}"),
            )
            .with_arg("branch", branch)
            .with_arg("path", path),
        );
    }

    Ok(RefGateResult::plain(
        issues,
        format!("将把本地分支 {branch} 重命名为 {new_name}；如需恢复可改回原名"),
        "errors.gateSummaryBranchRename",
        args_map(&[("branch", branch), ("new_name", new_name)]),
    ))
}

/// 检出远程跟踪分支为本地分支（ADR-0028）：切换类 Gate + 远程引用/本地名规则。
fn validate_checkout_remote(
    module: &GitWriteModule,
    remote_branch: &str,
    new_name: Option<&str>,
    head: &HeadInfo,
    detail: &StatusDetail,
) -> Result<RefGateResult> {
    let mut issues = Vec::new();
    let local = remote::local_branch_name(remote_branch, new_name);

    let remote_ref_ok =
        remote_branch.contains('/') && !invalid_ref_name(module, "refs/remotes", remote_branch)?;
    if !remote_ref_ok {
        issues.push(
            issue(
                "gate_invalid_remote_branch",
                format!("远程分支名不合法：{remote_branch}（应形如 origin/<branch>）"),
            )
            .with_arg("branch", remote_branch),
        );
    } else if !module.remote_ref_exists(&format!("refs/remotes/{remote_branch}"))? {
        issues.push(
            issue(
                "gate_remote_ref_missing",
                format!("本地没有远程跟踪引用 {remote_branch}；如远端确有该分支，请先 fetch 再试"),
            )
            .with_arg("branch", remote_branch),
        );
    }

    if invalid_ref_name(module, "refs/heads", local)? {
        issues.push(
            issue(
                "gate_invalid_branch_name",
                "本地分支名不合法：不能为空、不能以 \"-\" 开头，也不能包含空格或控制字符",
            )
            .with_arg("branch", local),
        );
    } else if module.local_branch_exists(local)? {
        issues.push(
            issue("gate_branch_exists", format!("本地分支 {local} 已存在"))
                .with_arg("branch", local),
        );
    }

    // 切换语义与 ADR-0002 一致：unborn / detached / 冲突索引拒绝，dirty 时 warning 放行。
    if head.unborn {
        issues.push(issue(
            "gate_unborn_head_switch",
            "当前分支尚无提交，无法切换",
        ));
    }
    if head.detached {
        issues.push(issue(
            "gate_detached_head_switch",
            "detached HEAD 状态不支持切换，请先用命令行处理",
        ));
    }
    if detail.summary.conflicted > 0 {
        issues.push(
            issue(
                "gate_conflicted_index_switch",
                format!(
                    "索引中还有 {} 个未解决冲突文件，请先在终端解决后再切换分支",
                    detail.summary.conflicted
                ),
            )
            .with_arg("n", detail.summary.conflicted.to_string()),
        );
    }
    let dirty = dirty_switch_context(module, detail, &format!("refs/remotes/{remote_branch}"));

    let summary = if dirty.affected_total > 0 {
        format!(
            "将检出新分支 {local}（跟踪 {remote_branch}）；{} 个重叠改动保留在工作区",
            dirty.affected_total
        )
    } else {
        format!("将检出新分支 {local}（跟踪 {remote_branch}）")
    };
    Ok(RefGateResult {
        issues,
        warnings: dirty.warnings,
        affected_paths: dirty.affected_paths,
        affected_total: dirty.affected_total,
        summary,
        summary_key: "errors.gateSummaryCheckoutRemote",
        summary_args: args_map(&[("branch", remote_branch), ("local", local)]),
    })
}

/// 用 `git check-ref-format` 校验完整引用名，并显式拒绝选项注入形态。
/// 引用名形态校验（`git check-ref-format`）；worktree 创建复用同一实现（ADR-0034）。
pub(crate) fn invalid_ref_name(module: &GitWriteModule, prefix: &str, name: &str) -> Result<bool> {
    if name.is_empty() || name.trim() != name || name.starts_with('-') {
        return Ok(true);
    }
    if name.chars().any(char::is_control) {
        return Ok(true);
    }
    let candidate = format!("{prefix}/{name}");
    let output = module.run_readonly(&["check-ref-format", &candidate])?;
    Ok(!output.status.success())
}

fn issue(code: &str, message: impl Into<String>) -> GateIssueDto {
    GateIssueDto::new(code, message)
}

fn short_oid(oid: &str) -> &str {
    oid.get(..8).unwrap_or(oid)
}

/// 插值参数表 → BTreeMap；仅用于带参数的 i18n 模板。
fn args_map(pairs: &[(&str, &str)]) -> Option<BTreeMap<String, String>> {
    Some(
        pairs
            .iter()
            .map(|(key, value)| ((*key).to_owned(), (*value).to_owned()))
            .collect(),
    )
}
