//! 远程操作的 Gate 校验（ADR 0010 §2.3、ADR 0022 分支远程删除、ADR 0028 同步增强）。

use std::collections::BTreeMap;

use git_core::{
    ErrorCode, GateIssueDto, PullMode, Result, UserVisibleError, WriteKind, WriteRequest,
};

use crate::command::HeadInfo;
use crate::remote::{select_remote, RemoteChoice};
use crate::status::StatusSummary;
use crate::GitWriteModule;

/// 远程类 Gate 校验结果。
pub(crate) struct RemoteGateResult {
    pub(crate) issues: Vec<GateIssueDto>,
    pub(crate) summary: String,
    pub(crate) summary_key: &'static str,
    pub(crate) summary_args: Option<BTreeMap<String, String>>,
}

/// fetch / pull / push 的 Gate 校验；bare 与中断态由通用前置拒绝。
/// 多 remote（ADR-0041）：请求可显式携带 remote；fetch / push 直接使用它，
/// pull 仍跟随当前分支上游，显式 remote 必须与上游的远程前缀一致。
pub(crate) fn validate_remote(
    module: &GitWriteModule,
    request: &WriteRequest,
    head: &HeadInfo,
    status: &StatusSummary,
) -> Result<RemoteGateResult> {
    let mut issues = Vec::new();
    let available = module.remote_names()?;
    let branch_ready = !head.detached && head.branch.is_some() && !head.unborn;
    let upstream = if branch_ready {
        module.upstream()?
    } else {
        None
    };

    // fetch / fetch_prune 只要求存在 remote，不要求当前分支有上游。
    let fetch_like = matches!(request.kind, WriteKind::Fetch | WriteKind::FetchPrune);
    if fetch_like && available.is_empty() {
        issues.push(issue("gate_remote_missing", "仓库没有配置远程"));
    }

    // 显式 remote 校验：fetch / fetch_prune / push 直接使用它；pull 只校验与上游一致。
    let mut explicit_remote: Option<String> = None;
    if !available.is_empty()
        && matches!(
            request.kind,
            WriteKind::Fetch | WriteKind::FetchPrune | WriteKind::Push | WriteKind::Pull
        )
    {
        if let Some(requested) = request
            .remote
            .as_deref()
            .map(str::trim)
            .filter(|name| !name.is_empty())
        {
            match select_remote(Some(requested), &available) {
                RemoteChoice::Selected(remote) => explicit_remote = Some(remote),
                RemoteChoice::Unknown(_) => issues.push(
                    issue(
                        "gate_remote_unknown",
                        format!(
                            "远程 {requested} 未配置；已配置的远程：{}",
                            available.join("、")
                        ),
                    )
                    .with_arg("remote", requested)
                    .with_arg("options", available.join("、")),
                ),
                _ => {}
            }
        }
    }

    if !fetch_like {
        if head.unborn {
            issues.push(issue("gate_remote_unborn", "当前分支尚无提交"));
        } else if head.detached || head.branch.is_none() {
            issues.push(issue(
                "gate_remote_detached",
                "detached HEAD 不支持 pull / push，请先切换本地分支",
            ));
        } else if upstream.is_none() {
            let mut no_upstream = issue(
                "gate_remote_no_upstream",
                "当前分支没有上游分支，请先在终端设置 upstream",
            );
            if request.kind == WriteKind::Push {
                if available.len() > 1 {
                    no_upstream = no_upstream.with_arg("options", available.join("、"));
                } else {
                    let choice = select_remote(None, &available);
                    if let RemoteChoice::Selected(remote) = choice {
                        no_upstream = no_upstream.with_arg("remote", remote);
                    }
                }
            }
            issues.push(no_upstream);
        }
    }

    // pull 不接收显式 remote 重定向：命令行始终使用当前分支上游，这里拒绝不一致的提示。
    if request.kind == WriteKind::Pull {
        if let (Some(remote), Some(upstream)) = (explicit_remote.as_deref(), upstream.as_deref()) {
            let prefix = format!("{remote}/");
            if !upstream.starts_with(&prefix) {
                issues.push(
                    issue(
                        "gate_remote_pull_mismatch",
                        format!(
                            "pull 使用当前分支上游 {upstream} 的远程，与所选远程 {remote} 不一致"
                        ),
                    )
                    .with_arg("remote", remote)
                    .with_arg("upstream", upstream),
                );
            }
        }
    }

    let pull_mode = request.pull_mode.unwrap_or(PullMode::FfOnly);
    if request.kind == WriteKind::Pull
        && (status.staged > 0 || status.tracked > 0 || status.untracked > 0)
    {
        issues.push(issue(
            "gate_remote_dirty_pull",
            match pull_mode {
                PullMode::FfOnly => "工作区不干净；pull --ff-only 前请先提交或 stash",
                PullMode::Merge => "工作区不干净；pull（merge）前请先提交或 stash",
                PullMode::Rebase => "工作区不干净；pull --rebase 前请先提交或 stash",
            },
        ));
    }

    let push_target = explicit_remote
        .as_deref()
        .and_then(|remote| {
            head.branch
                .as_deref()
                .map(|branch| format!("{remote}/{branch}"))
        })
        .or_else(|| upstream.clone());

    let (summary, summary_key, summary_args) = match request.kind {
        WriteKind::Fetch if explicit_remote.is_some() => (
            format!(
                "将 fetch 远程 {} 的更新",
                explicit_remote.as_deref().unwrap_or_default()
            ),
            "errors.gateSummaryFetchRemote",
            args_map(&[("remote", explicit_remote.as_deref().unwrap_or_default())]),
        ),
        WriteKind::Fetch => (
            "将 fetch 远程更新".to_owned(),
            "errors.gateSummaryFetch",
            None,
        ),
        WriteKind::FetchPrune => (
            "将 fetch 远程更新，并清理远端已删除分支的本地远程跟踪引用（--prune）".to_owned(),
            "errors.gateSummaryFetchPrune",
            None,
        ),
        WriteKind::Pull => (
            format!(
                "将 pull{}（{}）{}",
                upstream
                    .as_deref()
                    .map(|u| format!("（{u}）"))
                    .unwrap_or_default(),
                match pull_mode {
                    PullMode::FfOnly => "ff-only",
                    PullMode::Merge => "merge",
                    PullMode::Rebase => "rebase",
                },
                if pull_mode == PullMode::Rebase {
                    "；可用 git rebase --abort 恢复"
                } else {
                    ""
                }
            ),
            "errors.gateSummaryPull",
            upstream
                .as_deref()
                .and_then(|upstream| args_map(&[("upstream", upstream)])),
        ),
        WriteKind::Push => (
            format!(
                "将 push 当前分支{}",
                push_target
                    .as_deref()
                    .map(|u| format!("（{u}）"))
                    .unwrap_or_default()
            ),
            "errors.gateSummaryPush",
            push_target
                .as_deref()
                .and_then(|upstream| args_map(&[("upstream", upstream)])),
        ),
        other => unreachable!("非远程操作进入 remote::gate: {other:?}"),
    };

    Ok(RemoteGateResult {
        issues,
        summary,
        summary_key,
        summary_args,
    })
}

fn issue(code: &str, message: impl Into<String>) -> GateIssueDto {
    GateIssueDto::new(code, message)
}

/// 删除远程分支的 Gate 校验（ADR 0022 / 0041）：remote 可解析且本地缓存里有对应远程跟踪引用。
pub(crate) fn validate_delete_branch_remote(
    module: &GitWriteModule,
    request: &WriteRequest,
) -> Result<RemoteGateResult> {
    let mut issues = Vec::new();
    let branch = request.branch.as_deref().ok_or_else(|| {
        UserVisibleError::new(ErrorCode::InvalidArgument, "缺少分支名")
            .with_key("errors.commandMissingBranch")
    })?;
    if branch.is_empty() || branch.starts_with('-') || branch.chars().any(char::is_control) {
        issues.push(issue("gate_invalid_branch_name", "分支名不合法").with_arg("branch", branch));
    }

    let remote = resolve_remote_issue(module, request.remote.as_deref(), &mut issues);
    // 用本地缓存的远程跟踪引用判断存在性；缓存过期时由执行阶段的 Git 报错兜底。
    if let Some(remote) = remote.as_deref() {
        if !module.remote_ref_exists(&format!("refs/remotes/{remote}/{branch}"))? {
            issues.push(
                issue(
                    "gate_remote_ref_missing",
                    format!(
                        "远程没有 {remote}/{branch}（本地缓存未命中）；如远端确有该分支，请先 fetch 再试"
                    ),
                )
                .with_arg("remote", remote)
                .with_arg("branch", branch),
            );
        }
    }

    let summary = match remote.as_deref() {
        Some(remote) => format!("将删除远程分支 {remote}/{branch}；不可逆"),
        None => format!("将删除远程分支 {branch}；不可逆"),
    };
    Ok(RemoteGateResult {
        issues,
        summary,
        summary_key: "errors.gateSummaryBranchRemoteDelete",
        summary_args: args_map(&[
            ("branch", branch),
            ("remote", remote.as_deref().unwrap_or_default()),
        ]),
    })
}

/// 删除远程标签的 Gate 校验（ADR 0022「标签远程删除」增补）。
///
/// 只要求存在 remote：标签在第一步 `delete_tag` 中已被删除，此时不能再要求本地
/// 标签存在；远端同名标签是否存在由执行阶段的 `remote ref does not exist` 兜底。
pub(crate) fn validate_delete_tag_remote(
    module: &GitWriteModule,
    request: &WriteRequest,
) -> Result<RemoteGateResult> {
    let mut issues = Vec::new();
    let tag = request.branch.as_deref().ok_or_else(|| {
        UserVisibleError::new(ErrorCode::InvalidArgument, "缺少标签名")
            .with_key("errors.commandMissingTag")
    })?;

    if tag.is_empty() || tag.starts_with('-') || tag.chars().any(char::is_control) {
        issues.push(issue("gate_invalid_tag_name", "标签名不合法").with_arg("tag", tag));
    }
    let remote = resolve_remote_issue(module, request.remote.as_deref(), &mut issues);

    let summary = match remote.as_deref() {
        Some(remote) => format!("将删除远程 {remote} 上的标签 {tag}；不可逆"),
        None => format!("将删除远程标签 {tag}；不可逆"),
    };
    Ok(RemoteGateResult {
        issues,
        summary,
        summary_key: "errors.gateSummaryTagRemoteDelete",
        summary_args: args_map(&[
            ("tag", tag),
            ("remote", remote.as_deref().unwrap_or_default()),
        ]),
    })
}

/// 显式 lease 安全强推（ADR-0043）：分支存在 + remote 可解析 + 本地远程跟踪引用存在
/// + 请求的期望 OID 与实时跟踪引用一致；缺失或过期一律拒绝，绝不盲推。
pub(crate) fn validate_push_force_with_lease(
    module: &GitWriteModule,
    request: &WriteRequest,
    head: &HeadInfo,
) -> Result<RemoteGateResult> {
    let mut issues = Vec::new();
    let branch = request
        .branch
        .clone()
        .or_else(|| head.branch.clone())
        .unwrap_or_default();

    if head.unborn {
        issues.push(issue("gate_remote_unborn", "当前分支尚无提交"));
    } else if head.detached || head.branch.is_none() {
        issues.push(issue(
            "gate_remote_detached",
            "detached HEAD 不支持安全强推，请先切换本地分支",
        ));
    }
    if !crate::remote::is_safe_name(&branch) {
        issues.push(
            issue("gate_invalid_branch_name", "分支名不合法").with_arg("branch", branch.as_str()),
        );
    } else if !module.local_branch_exists(&branch)? {
        issues.push(
            issue("gate_branch_missing", format!("本地分支 {branch} 不存在"))
                .with_arg("branch", branch.as_str()),
        );
    }

    let remote = resolve_remote_issue(module, request.remote.as_deref(), &mut issues);
    let mut expected_oid = String::new();
    let mut short_oid = String::new();
    if let (Some(remote), true) = (remote.as_deref(), crate::remote::is_safe_name(&branch)) {
        match module.remote_tracking_oid(remote, &branch)? {
            None => issues.push(
                issue(
                    "gate_force_tracking_missing",
                    format!("本地没有 {remote}/{branch} 的远程跟踪引用；请先 fetch 再安全强推"),
                )
                .with_arg("remote", remote)
                .with_arg("branch", branch.as_str()),
            ),
            Some(live) => {
                short_oid = live.get(..8).unwrap_or(&live).to_owned();
                match request.expected_oid.as_ref() {
                    None => issues.push(
                        issue(
                            "gate_force_expected_required",
                            "安全强推必须携带期望 OID；请刷新仓库状态后重试",
                        )
                        .with_arg("remote", remote)
                        .with_arg("branch", branch.as_str())
                        .with_arg("expected_oid", live.as_str())
                        .with_arg("short_oid", short_oid.as_str()),
                    ),
                    Some(expected) if expected.as_str() != live => issues.push(
                        issue(
                            "gate_force_expected_mismatch",
                            format!(
                                "期望提交与本地远程跟踪引用不一致（期望 {}，当前 {}）；请刷新后重试",
                                expected.short(8),
                                short_oid
                            ),
                        )
                        .with_arg("expected", expected.short(8))
                        .with_arg("actual", short_oid.as_str()),
                    ),
                    Some(expected) => expected_oid = expected.to_string(),
                }
            }
        }
    }

    let upstream = remote
        .as_deref()
        .map(|remote| format!("{remote}/{branch}"))
        .unwrap_or_default();
    Ok(RemoteGateResult {
        issues,
        summary: match remote.as_deref() {
            Some(remote) => format!(
                "将安全强推（force-with-lease）{branch} 到 {remote}/{branch}；仅当远端仍指向 {short_oid} 时才会成功"
            ),
            None => format!("将安全强推 {branch}（未确定远程）"),
        },
        summary_key: "errors.gateSummaryPushForceWithLease",
        summary_args: args_map(&[
            ("branch", branch.as_str()),
            ("remote", remote.as_deref().unwrap_or_default()),
            ("upstream", upstream.as_str()),
            ("expected_oid", expected_oid.as_str()),
            ("short_oid", short_oid.as_str()),
        ]),
    })
}

/// 首次推送并建立上游（ADR-0028）：当前分支检查 + 尚无上游 + remote 可解析。
pub(crate) fn validate_push_set_upstream(
    module: &GitWriteModule,
    request: &WriteRequest,
    head: &HeadInfo,
) -> Result<RemoteGateResult> {
    let branch = request.branch.as_deref().ok_or_else(|| {
        UserVisibleError::new(ErrorCode::InvalidArgument, "缺少分支名")
            .with_key("errors.commandMissingBranch")
    })?;
    let mut issues = Vec::new();

    if head.unborn {
        issues.push(issue("gate_remote_unborn", "当前分支尚无提交"));
    } else if head.detached || head.branch.is_none() {
        issues.push(issue(
            "gate_remote_detached",
            "detached HEAD 不支持设置上游，请先切换本地分支",
        ));
    } else if head.branch.as_deref() != Some(branch) {
        issues.push(
            issue(
                "gate_push_branch_not_current",
                format!("只能为当前检出的分支建立上游；当前分支不是 {branch}"),
            )
            .with_arg("branch", branch)
            .with_arg("current", head.branch.as_deref().unwrap_or_default()),
        );
    } else if let Some(upstream) = module.upstream()? {
        issues.push(
            issue(
                "gate_push_upstream_exists",
                format!("分支 {branch} 已有上游 {upstream}，请直接使用 Push"),
            )
            .with_arg("branch", branch)
            .with_arg("upstream", upstream),
        );
    }
    if !module.local_branch_exists(branch)? {
        issues.push(
            issue("gate_branch_missing", format!("本地分支 {branch} 不存在"))
                .with_arg("branch", branch),
        );
    }

    let remote = resolve_remote_issue(module, request.remote.as_deref(), &mut issues);
    Ok(RemoteGateResult {
        issues,
        summary: match &remote {
            Some(remote) => format!(
                "将为本地分支 {branch} 建立上游并首次推送到 {remote}/{branch}（git push -u）"
            ),
            None => format!("将为本地分支 {branch} 建立上游并首次推送"),
        },
        summary_key: "errors.gateSummaryPushSetUpstream",
        summary_args: args_map(&[
            ("branch", branch),
            ("remote", remote.as_deref().unwrap_or_default()),
        ]),
    })
}

/// 推送本地标签（ADR-0028）：标签存在 + remote 可解析；不提供 `--force` / `--delete`。
pub(crate) fn validate_push_tag(
    module: &GitWriteModule,
    request: &WriteRequest,
) -> Result<RemoteGateResult> {
    let tag = request.branch.as_deref().ok_or_else(|| {
        UserVisibleError::new(ErrorCode::InvalidArgument, "缺少标签名")
            .with_key("errors.commandMissingTag")
    })?;
    let mut issues = Vec::new();

    if crate::tag::gate::invalid_tag_name(module, tag)? {
        issues.push(
            issue(
                "gate_invalid_tag_name",
                "标签名不合法：不能为空、不能以 \"-\" 开头，也不能包含空格或控制字符",
            )
            .with_arg("tag", tag),
        );
    } else if !module.tag_exists(tag)? {
        issues
            .push(issue("gate_tag_missing", format!("本地标签 {tag} 不存在")).with_arg("tag", tag));
    }

    let remote = resolve_remote_issue(module, request.remote.as_deref(), &mut issues);
    Ok(RemoteGateResult {
        issues,
        summary: match &remote {
            Some(remote) => format!("将推送本地标签 {tag} 到远程 {remote}（refs/tags/{tag}）"),
            None => format!("将推送本地标签 {tag} 到远程"),
        },
        summary_key: "errors.gateSummaryTagPush",
        summary_args: args_map(&[
            ("tag", tag),
            ("remote", remote.as_deref().unwrap_or_default()),
        ]),
    })
}

/// 按 ADR-0028 的策略选择 remote；无法唯一确定时把可选列表写进 issue args。
fn resolve_remote_issue(
    module: &GitWriteModule,
    requested: Option<&str>,
    issues: &mut Vec<GateIssueDto>,
) -> Option<String> {
    let available = module.remote_names().unwrap_or_default();
    let options = available.join("、");
    match select_remote(requested, &available) {
        RemoteChoice::Selected(remote) => Some(remote),
        RemoteChoice::Missing => {
            issues.push(issue("gate_remote_missing", "仓库没有配置远程"));
            None
        }
        RemoteChoice::Unknown(remote) => {
            issues.push(
                issue(
                    "gate_remote_unknown",
                    format!("远程 {remote} 未配置；已配置的远程：{options}"),
                )
                .with_arg("remote", remote)
                .with_arg("options", options),
            );
            None
        }
        RemoteChoice::Ambiguous(names) => {
            issues.push(
                issue(
                    "gate_remote_ambiguous",
                    format!("仓库配置了多个远程且没有 origin，请显式指定：{options}"),
                )
                .with_arg("options", names.join("、")),
            );
            None
        }
    }
}

fn args_map(pairs: &[(&str, &str)]) -> Option<BTreeMap<String, String>> {
    Some(
        pairs
            .iter()
            .map(|(key, value)| ((*key).to_owned(), (*value).to_owned()))
            .collect(),
    )
}
