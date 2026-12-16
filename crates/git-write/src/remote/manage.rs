//! 远程配置管理（ADR-0041）：只读列表 + 新增 / 重命名 / 改 URL / 删除。
//!
//! 列表是只读查询（不经过 Gate、不持写锁）；写操作只走白名单，名称与 URL 由
//! Gate 与执行入口双重校验，命令一律以参数数组启动，绝不拼接 shell 字符串。

use std::collections::BTreeMap;

use git_core::{
    lossy_text as text, run_git_output, ErrorCode, GateReportDto, RemoteDto, Result,
    UserVisibleError, WriteKind, WriteOutcomeDto, WriteRequest, WriteStatus,
};

use crate::GitWriteModule;

impl GitWriteModule {
    /// 列出已配置的 remote（`git remote -v`）；按名称稳定排序。
    /// 命令失败或无配置时返回空列表，界面保持可用。
    pub fn list_remotes(&self) -> Result<Vec<RemoteDto>> {
        let output = self.run_readonly(&["remote", "-v"])?;
        if !output.status.success() {
            return Ok(Vec::new());
        }
        Ok(parse_remote_list(&text(&output.stdout)))
    }
}

/// 解析 `git remote -v`：每行 `<name>\t<url> (fetch|push)`，按名称排序去重，
/// 取首个 fetch / push URL；无法识别的行跳过，绝不让整份列表失败。
pub(crate) fn parse_remote_list(raw: &str) -> Vec<RemoteDto> {
    let mut entries: BTreeMap<String, (Option<String>, Option<String>)> = BTreeMap::new();
    for line in raw.lines() {
        let line = line.trim_end_matches('\r');
        let Some((name, rest)) = line.split_once('\t') else {
            continue;
        };
        let name = name.trim();
        if name.is_empty() {
            continue;
        }
        let (url, push) = if let Some(url) = rest.strip_suffix(" (fetch)") {
            (url, false)
        } else if let Some(url) = rest.strip_suffix(" (push)") {
            (url, true)
        } else {
            continue;
        };
        let entry = entries.entry(name.to_owned()).or_default();
        let slot = if push { &mut entry.1 } else { &mut entry.0 };
        if slot.is_none() {
            *slot = Some(url.to_owned());
        }
    }
    entries
        .into_iter()
        .map(|(name, (fetch_url, push_url))| RemoteDto {
            name,
            fetch_url,
            push_url,
        })
        .collect()
}

/// remote 名：非空、无首尾空白、不以 `-` 开头、不含空白与控制字符。
pub(crate) fn is_valid_remote_name(name: &str) -> bool {
    !name.is_empty()
        && name.trim() == name
        && !name.starts_with('-')
        && !name.chars().any(|ch| ch.is_whitespace() || ch.is_control())
}

/// remote URL：非空、无首尾空白、不以 `-` 开头、不含控制字符。
/// 内部空格允许（本地路径可能含空格），选项注入形态由 `--` 之外的参数位置兜底。
pub(crate) fn is_valid_remote_url(url: &str) -> bool {
    !url.is_empty()
        && url.trim() == url
        && !url.starts_with('-')
        && !url.chars().any(char::is_control)
}

/// 按白名单构造参数数组；add / set_url 的 push URL 会产生第二条命令。
pub(crate) fn commands_for(request: &WriteRequest) -> Result<Vec<Vec<String>>> {
    match request.kind {
        WriteKind::AddRemote => {
            let name = require_name(request.remote.as_deref())?;
            let url = require_url(request.url.as_deref())?;
            let mut commands = vec![vec![
                "remote".to_owned(),
                "add".to_owned(),
                name.to_owned(),
                url.to_owned(),
            ]];
            if let Some(push_url) = request.push_url.as_deref() {
                let push_url = require_url(Some(push_url))?;
                commands.push(vec![
                    "remote".to_owned(),
                    "set-url".to_owned(),
                    "--push".to_owned(),
                    name.to_owned(),
                    push_url.to_owned(),
                ]);
            }
            Ok(commands)
        }
        WriteKind::RemoveRemote => {
            let name = require_name(request.remote.as_deref())?;
            Ok(vec![vec![
                "remote".to_owned(),
                "remove".to_owned(),
                name.to_owned(),
            ]])
        }
        WriteKind::RenameRemote => {
            let old = require_name(request.remote.as_deref())?;
            let new = require_name(request.new_name.as_deref())?;
            if old == new {
                return Err(
                    UserVisibleError::new(ErrorCode::InvalidArgument, "新旧远程名相同")
                        .with_key("errors.gateRemoteRenameSame"),
                );
            }
            Ok(vec![vec![
                "remote".to_owned(),
                "rename".to_owned(),
                old.to_owned(),
                new.to_owned(),
            ]])
        }
        WriteKind::SetRemoteUrl => {
            let name = require_name(request.remote.as_deref())?;
            let mut commands = Vec::new();
            if let Some(url) = request.url.as_deref() {
                let url = require_url(Some(url))?;
                commands.push(vec![
                    "remote".to_owned(),
                    "set-url".to_owned(),
                    name.to_owned(),
                    url.to_owned(),
                ]);
            }
            if let Some(push_url) = request.push_url.as_deref() {
                let push_url = require_url(Some(push_url))?;
                commands.push(vec![
                    "remote".to_owned(),
                    "set-url".to_owned(),
                    "--push".to_owned(),
                    name.to_owned(),
                    push_url.to_owned(),
                ]);
            }
            if commands.is_empty() {
                return Err(
                    UserVisibleError::new(ErrorCode::InvalidArgument, "缺少远程 URL")
                        .with_key("errors.gateRemoteUrlRequired"),
                );
            }
            Ok(commands)
        }
        other => unreachable!("非远程配置操作进入 remote::manage: {other:?}"),
    }
}

/// 执行远程配置修改；多命令按顺序执行，任一失败即停止并如实报告部分完成。
pub(crate) fn execute(
    module: &GitWriteModule,
    request: &WriteRequest,
    gate: &GateReportDto,
) -> Result<WriteOutcomeDto> {
    let commands = commands_for(request)?;
    for (completed, command) in commands.iter().enumerate() {
        let args = command.iter().map(String::as_str).collect::<Vec<_>>();
        let output = run_git_output(Some(module.root()), &args, &[("GIT_TERMINAL_PROMPT", "0")])
            .map_err(|error| {
                UserVisibleError::new(ErrorCode::GitMissing, "无法启动 git 命令")
                    .with_key("errors.commandSpawnFailed")
                    .with_detail(error.to_string())
            })?;
        if !output.status.success() {
            let stderr = text(&output.stderr);
            let partial = completed > 0;
            return Ok(WriteOutcomeDto {
                key: Some(
                    if partial {
                        "errors.outcomeRemoteManagePartial"
                    } else {
                        "errors.outcomeRemoteManageRejected"
                    }
                    .into(),
                ),
                args: Some(failure_args(request, &stderr, partial)),
                status: WriteStatus::Failed,
                message: if partial {
                    "远程配置只完成了一部分：fetch / push URL 可能不一致；请检查远程配置后重试"
                        .to_owned()
                } else {
                    "远程配置修改被 Git 拒绝；请检查诊断信息后重试".to_owned()
                },
                exit_code: output.status.code(),
                stderr: Some(stderr),
                conflict_files: Vec::new(),
                interruption: Some(module.inspect_interruption()?),
                generation: None,
                head_oid: module.head_oid().ok(),
            });
        }
    }

    let head_oid = module.head_oid().ok();
    let (message, key, args) = crate::outcome::success_message(request, gate, head_oid.as_ref());
    Ok(WriteOutcomeDto {
        key: Some(key.into()),
        args,
        status: WriteStatus::Succeeded,
        message,
        exit_code: Some(0),
        stderr: None,
        conflict_files: Vec::new(),
        interruption: Some(module.inspect_interruption()?),
        generation: None,
        head_oid,
    })
}

fn failure_args(request: &WriteRequest, stderr: &str, partial: bool) -> BTreeMap<String, String> {
    let mut args = BTreeMap::new();
    args.insert(
        "remote".to_owned(),
        request.remote.as_deref().unwrap_or_default().to_owned(),
    );
    args.insert("partial".to_owned(), partial.to_string());
    if !stderr.trim().is_empty() {
        args.insert("stderr".to_owned(), stderr.trim().to_owned());
    }
    args
}

fn require_name(name: Option<&str>) -> Result<&str> {
    let name = name.unwrap_or_default();
    if !is_valid_remote_name(name) {
        return Err(
            UserVisibleError::new(ErrorCode::InvalidArgument, "远程名不合法")
                .with_key("errors.gateRemoteNameInvalid"),
        );
    }
    Ok(name)
}

fn require_url(url: Option<&str>) -> Result<&str> {
    let url = url.unwrap_or_default();
    if !is_valid_remote_url(url) {
        return Err(
            UserVisibleError::new(ErrorCode::InvalidArgument, "远程 URL 不合法")
                .with_key("errors.gateRemoteUrlInvalid"),
        );
    }
    Ok(url)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_remote_list_sorted_and_deduped() {
        let raw = "origin\thttps://example.com/a.git (fetch)\n\
                   upstream\thttps://example.com/b.git (fetch)\n\
                   origin\thttps://example.com/a.git (push)\n\
                   origin\tssh://example.com/a.git (push)\n\
                   broken line\n";
        let remotes = parse_remote_list(raw);
        assert_eq!(remotes.len(), 2);
        assert_eq!(remotes[0].name, "origin");
        assert_eq!(
            remotes[0].fetch_url.as_deref(),
            Some("https://example.com/a.git")
        );
        assert_eq!(
            remotes[0].push_url.as_deref(),
            Some("https://example.com/a.git")
        );
        assert_eq!(remotes[1].name, "upstream");
        assert!(remotes[1].push_url.is_none());
    }

    #[test]
    fn validates_remote_names_and_urls() {
        assert!(is_valid_remote_name("origin"));
        assert!(is_valid_remote_name("team/upstream"));
        assert!(!is_valid_remote_name(""));
        assert!(!is_valid_remote_name(" origin"));
        assert!(!is_valid_remote_name("-origin"));
        assert!(!is_valid_remote_name("ori gin"));
        assert!(!is_valid_remote_name("ori\ngin"));

        assert!(is_valid_remote_url("https://example.com/repo.git"));
        assert!(is_valid_remote_url("C:\\my repo\\remote.git"));
        assert!(!is_valid_remote_url(""));
        assert!(!is_valid_remote_url(" https://example.com/repo.git"));
        assert!(!is_valid_remote_url("-upload-pack=evil"));
        assert!(!is_valid_remote_url("https://example.com/\nrepo"));
    }
}
