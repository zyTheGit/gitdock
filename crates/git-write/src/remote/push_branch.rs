//! 指定本地分支推送（ADR-0046）：推送任意本地分支但不切换当前分支。
//!
//! 有配置上游时按上游的 remote / merge 目标推送；无上游时按 ADR-0028 的
//! `select_remote` 解析 remote 并以 `git push -u` 首次推送、建立上游。

use std::collections::BTreeMap;

use git_core::{ErrorCode, GateIssueDto, Result, UserVisibleError, WriteRequest};

use crate::remote::gate::RemoteGateResult;
use crate::remote::{is_safe_name, select_remote, RemoteChoice};
use crate::GitWriteModule;

struct PushPlan {
    issues: Vec<GateIssueDto>,
    remote: Option<String>,
    dest: String,
}

fn issue(code: &str, message: impl Into<String>) -> GateIssueDto {
    GateIssueDto::new(code, message)
}

fn args_map(pairs: &[(&str, &str)]) -> Option<BTreeMap<String, String>> {
    Some(
        pairs
            .iter()
            .map(|(key, value)| ((*key).to_owned(), (*value).to_owned()))
            .collect(),
    )
}

fn plan_push(module: &GitWriteModule, request: &WriteRequest) -> Result<PushPlan> {
    let mut issues = Vec::new();
    let branch = request.branch.as_deref().unwrap_or("");
    let safe = is_safe_name(branch);
    if !safe {
        issues.push(issue("gate_invalid_branch_name", "分支名不合法").with_arg("branch", branch));
    }
    let exists = if safe {
        module.local_branch_exists(branch)?
    } else {
        false
    };
    if safe && !exists {
        issues.push(
            issue("gate_branch_missing", format!("本地分支 {branch} 不存在"))
                .with_arg("branch", branch),
        );
    }
    let available = module.remote_names()?;
    let upstream = if exists {
        module.branch_upstream(branch)?
    } else {
        None
    };

    let requested = request
        .remote
        .as_deref()
        .map(str::trim)
        .filter(|name| !name.is_empty());
    let mut explicit: Option<String> = None;
    if let Some(requested) = requested {
        match select_remote(Some(requested), &available) {
            RemoteChoice::Selected(remote) => explicit = Some(remote),
            RemoteChoice::Unknown(name) => issues.push(
                issue(
                    "gate_remote_unknown",
                    format!("远程 {name} 未配置；已配置的远程：{}", available.join("、")),
                )
                .with_arg("remote", name)
                .with_arg("options", available.join("、")),
            ),
            _ => {}
        }
    }

    let mut remote: Option<String> = None;
    let mut dest = branch.to_owned();
    if let Some((up_remote, up_dest)) = upstream {
        match explicit {
            // 已有上游只按上游目标推送：换远程会把 `-u` 写回的上游改掉（ADR-0046）。
            Some(explicit) if explicit != up_remote => issues.push(
                issue(
                    "gate_push_branch_remote_mismatch",
                    format!(
                        "分支 {branch} 的上游是 {up_remote}/{up_dest}，不能改推到远程 {explicit}"
                    ),
                )
                .with_arg("branch", branch)
                .with_arg("remote", explicit)
                .with_arg("upstream", format!("{up_remote}/{up_dest}")),
            ),
            Some(explicit) => {
                remote = Some(explicit);
                dest = up_dest;
            }
            None if available.iter().any(|name| name == &up_remote) => {
                remote = Some(up_remote);
                dest = up_dest;
            }
            None => {
                issues.push(
                    issue(
                        "gate_remote_unknown",
                        format!(
                            "上游远程 {up_remote} 未配置；已配置的远程：{}",
                            available.join("、")
                        ),
                    )
                    .with_arg("remote", up_remote.as_str())
                    .with_arg("options", available.join("、")),
                );
            }
        }
    } else if let Some(explicit) = explicit {
        remote = Some(explicit);
    } else if requested.is_none() {
        match select_remote(None, &available) {
            RemoteChoice::Selected(name) => remote = Some(name),
            RemoteChoice::Missing => {
                issues.push(issue("gate_remote_missing", "仓库没有配置远程"));
            }
            RemoteChoice::Ambiguous(options) => issues.push(
                issue(
                    "gate_remote_ambiguous",
                    format!(
                        "仓库配置了多个远程（{}），请选择推送目标",
                        options.join("、")
                    ),
                )
                .with_arg("options", options.join("、")),
            ),
            RemoteChoice::Unknown(_) => {}
        }
    }

    Ok(PushPlan {
        issues,
        remote,
        dest,
    })
}

/// 指定本地分支推送的 Gate 校验：分支存在 + remote 可解析；不要求当前分支/HEAD 状态。
pub(crate) fn validate_push_branch(
    module: &GitWriteModule,
    request: &WriteRequest,
) -> Result<RemoteGateResult> {
    let plan = plan_push(module, request)?;
    let branch = request.branch.as_deref().unwrap_or("");
    let remote = plan.remote.as_deref().unwrap_or("");
    let summary = if remote.is_empty() {
        format!("将推送本地分支 {branch} 到远程（不切换当前分支）")
    } else {
        format!(
            "将推送本地分支 {branch} 到 {remote}/{}（不切换当前分支）",
            plan.dest
        )
    };
    Ok(RemoteGateResult {
        issues: plan.issues,
        summary,
        summary_key: "errors.gateSummaryPushBranch",
        summary_args: args_map(&[
            ("branch", branch),
            ("remote", remote),
            ("dest", plan.dest.as_str()),
        ]),
    })
}

/// 执行阶段重新解析推送目标（兜底复核，不信任调用方传入的 remote/dest）。
pub(crate) fn command_target(
    module: &GitWriteModule,
    request: &WriteRequest,
) -> Result<(String, String)> {
    let branch = request.branch.as_deref().unwrap_or("");
    if !is_safe_name(branch) || !module.local_branch_exists(branch)? {
        return Err(
            UserVisibleError::new(ErrorCode::InvalidArgument, "分支名不合法")
                .with_key("errors.gateInvalidBranchName"),
        );
    }
    let plan = plan_push(module, request)?;
    if let Some(issue) = plan.issues.first() {
        return Err(
            UserVisibleError::new(ErrorCode::InvalidArgument, issue.message.clone())
                .with_key("errors.commandRemoteUnresolved"),
        );
    }
    let remote = plan.remote.ok_or_else(|| {
        UserVisibleError::new(ErrorCode::InvalidArgument, "无法确定推送目标远程")
            .with_key("errors.commandRemoteUnresolved")
    })?;
    Ok((remote, plan.dest))
}
