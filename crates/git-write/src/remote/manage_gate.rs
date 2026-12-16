//! 远程配置管理的 Gate 校验（ADR-0041）：新增 / 删除 / 重命名 / 修改地址。
//!
//! 名称与 URL 使用 [`crate::remote::manage`] 的同一套校验；
//! Gate 只报告问题与确认摘要，真正执行仍经白名单命令构造。

use git_core::{GateIssueDto, Result, WriteKind, WriteRequest};

use crate::remote::gate::RemoteGateResult;
use crate::remote::manage::{is_valid_remote_name, is_valid_remote_url};
use crate::GitWriteModule;

fn issue(code: &str, message: impl Into<String>) -> GateIssueDto {
    GateIssueDto::new(code, message)
}

fn args_map(pairs: &[(&str, &str)]) -> Option<std::collections::BTreeMap<String, String>> {
    Some(
        pairs
            .iter()
            .map(|(key, value)| ((*key).to_owned(), (*value).to_owned()))
            .collect(),
    )
}

fn unknown_remote(name: &str, names: &[String]) -> GateIssueDto {
    let options = names.join("、");
    issue(
        "gate_remote_unknown",
        format!("远程 {name} 未配置；已配置的远程：{options}"),
    )
    .with_arg("remote", name)
    .with_arg("options", options)
}

/// 远程配置写操作的 Gate 校验。
pub(crate) fn validate_remote_config(
    module: &GitWriteModule,
    request: &WriteRequest,
) -> Result<RemoteGateResult> {
    let existing = module.list_remotes()?;
    let names: Vec<String> = existing.iter().map(|remote| remote.name.clone()).collect();
    let mut issues = Vec::new();

    match request.kind {
        WriteKind::AddRemote => {
            let name = request.remote.as_deref().unwrap_or("");
            if !is_valid_remote_name(name) {
                issues.push(issue("gate_remote_name_invalid", "远程名不合法"));
            } else if names.iter().any(|item| item == name) {
                issues.push(
                    issue("gate_remote_exists", format!("远程 {name} 已存在"))
                        .with_arg("remote", name),
                );
            }
            let url = request.url.as_deref().unwrap_or("");
            if !is_valid_remote_url(url) {
                issues.push(issue("gate_remote_url_invalid", "远程 URL 不合法"));
            }
            if let Some(push_url) = request.push_url.as_deref() {
                if !is_valid_remote_url(push_url) {
                    issues.push(issue("gate_remote_url_invalid", "远程 URL 不合法"));
                }
            }
            let push_display = request
                .push_url
                .as_deref()
                .filter(|value| is_valid_remote_url(value))
                .unwrap_or(url);
            Ok(RemoteGateResult {
                issues,
                summary: format!("将新增远程 {name}（fetch：{url}；push：{push_display}）"),
                summary_key: "errors.gateSummaryRemoteAdd",
                summary_args: args_map(&[("remote", name), ("fetch", url), ("push", push_display)]),
            })
        }
        WriteKind::RemoveRemote => {
            let name = request.remote.as_deref().unwrap_or("");
            if !is_valid_remote_name(name) {
                issues.push(issue("gate_remote_name_invalid", "远程名不合法"));
            } else if !names.iter().any(|item| item == name) {
                issues.push(unknown_remote(name, &names));
            }
            Ok(RemoteGateResult {
                issues,
                summary: format!("将删除远程 {name} 及其远程跟踪引用"),
                summary_key: "errors.gateSummaryRemoteRemove",
                summary_args: args_map(&[("remote", name)]),
            })
        }
        WriteKind::RenameRemote => {
            let old = request.remote.as_deref().unwrap_or("");
            let new = request.new_name.as_deref().unwrap_or("");
            if !is_valid_remote_name(old) {
                issues.push(issue("gate_remote_name_invalid", "远程名不合法"));
            } else if !names.iter().any(|item| item == old) {
                issues.push(unknown_remote(old, &names));
            }
            if !is_valid_remote_name(new) {
                issues.push(issue("gate_remote_name_invalid", "远程名不合法"));
            } else if new == old {
                issues.push(
                    issue("gate_remote_rename_same", "新旧远程名相同").with_arg("remote", old),
                );
            } else if names.iter().any(|item| item == new) {
                issues.push(
                    issue("gate_remote_exists", format!("远程 {new} 已存在"))
                        .with_arg("remote", new),
                );
            }
            Ok(RemoteGateResult {
                issues,
                summary: format!("将把远程 {old} 重命名为 {new}（相关跟踪引用同步改名）"),
                summary_key: "errors.gateSummaryRemoteRename",
                summary_args: args_map(&[("remote", old), ("new_name", new)]),
            })
        }
        WriteKind::SetRemoteUrl => {
            let name = request.remote.as_deref().unwrap_or("");
            if !is_valid_remote_name(name) {
                issues.push(issue("gate_remote_name_invalid", "远程名不合法"));
            } else if !names.iter().any(|item| item == name) {
                issues.push(unknown_remote(name, &names));
            }
            let url = request.url.as_deref();
            let push_url = request.push_url.as_deref();
            if url.is_none() && push_url.is_none() {
                issues.push(issue(
                    "gate_remote_url_required",
                    "修改远程地址需要至少提供 fetch 或 push URL",
                ));
            }
            if let Some(value) = url {
                if !is_valid_remote_url(value) {
                    issues.push(issue("gate_remote_url_invalid", "远程 URL 不合法"));
                }
            }
            if let Some(value) = push_url {
                if !is_valid_remote_url(value) {
                    issues.push(issue("gate_remote_url_invalid", "远程 URL 不合法"));
                }
            }
            let current = existing.iter().find(|item| item.name == name);
            let fetch_display = url
                .filter(|value| is_valid_remote_url(value))
                .or_else(|| current.and_then(|item| item.fetch_url.as_deref()))
                .unwrap_or("");
            let push_display = push_url
                .filter(|value| is_valid_remote_url(value))
                .or_else(|| current.and_then(|item| item.push_url.as_deref()))
                .unwrap_or(fetch_display);
            Ok(RemoteGateResult {
                issues,
                summary: format!(
                    "将更新远程 {name} 的地址（fetch：{fetch_display}；push：{push_display}）"
                ),
                summary_key: "errors.gateSummaryRemoteSetUrl",
                summary_args: args_map(&[
                    ("remote", name),
                    ("fetch", fetch_display),
                    ("push", push_display),
                ]),
            })
        }
        other => unreachable!("非远程配置操作进入 remote::manage_gate: {other:?}"),
    }
}
