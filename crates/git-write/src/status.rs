//! porcelain v2 工作区状态解析与汇总。

use git_core::{
    lossy_text as text, ErrorCode, GateIssueDto, Result, UserVisibleError, WorkspaceStatusDto,
};

use crate::GitWriteModule;

pub(crate) struct StatusSummary {
    pub(crate) staged: u32,
    pub(crate) tracked: u32,
    pub(crate) untracked: u32,
    pub(crate) conflicted: u32,
    pub(crate) conflicted_files: Vec<String>,
}

/// 工作区改动的分项计数文案（Gate warning / issue 共用）。
pub(crate) fn dirty_parts(status: &StatusSummary) -> String {
    let mut parts = Vec::new();
    if status.tracked > 0 {
        parts.push(format!("{} 个已修改文件", status.tracked));
    }
    if status.staged > 0 {
        parts.push(format!("{} 个已暂存文件", status.staged));
    }
    if status.untracked > 0 {
        parts.push(format!("{} 个未跟踪文件", status.untracked));
    }
    parts.join("、")
}

/// 「工作区不干净」拒绝项；cherry-pick / revert 等要求干净工作区的操作用。
pub(crate) fn dirty_issue(status: &StatusSummary) -> GateIssueDto {
    let parts = dirty_parts(status);
    GateIssueDto::new(
        "gate_worktree_dirty",
        format!("工作区不干净（{parts}），请先提交或在终端处理"),
    )
    .with_arg("parts", parts)
}

pub(crate) struct StatusEntry {
    pub(crate) path: String,
    pub(crate) old_path: Option<String>,
    pub(crate) index_code: char,
    pub(crate) worktree_code: char,
    pub(crate) untracked: bool,
    pub(crate) conflicted: bool,
}

pub(crate) struct StatusDetail {
    pub(crate) summary: StatusSummary,
    pub(crate) entries: Vec<StatusEntry>,
}

/// 工作区状态查询参数：用户触发的刷新与后台指纹轮询共用同一份输出格式。
const STATUS_ARGS: [&str; 5] = [
    "status",
    "--porcelain=v2",
    "-z",
    "--untracked-files=normal",
    "--branch",
];

fn status_stdout(output: std::process::Output) -> Result<Vec<u8>> {
    if !output.status.success() {
        return Err(
            UserVisibleError::new(ErrorCode::GitCommandFailed, "无法读取工作区状态")
                .with_detail(text(&output.stderr)),
        );
    }
    Ok(output.stdout)
}

impl GitWriteModule {
    pub fn workspace_status(&self) -> Result<WorkspaceStatusDto> {
        let head = self.head_kind()?;
        let bare = self.is_bare()?;
        let status = if bare {
            StatusSummary {
                staged: 0,
                tracked: 0,
                untracked: 0,
                conflicted: 0,
                conflicted_files: Vec::new(),
            }
        } else {
            self.status_summary()?
        };
        Ok(WorkspaceStatusDto {
            dirty: status.staged > 0
                || status.tracked > 0
                || status.untracked > 0
                || status.conflicted > 0,
            staged: status.staged,
            tracked: status.tracked,
            untracked: status.untracked,
            conflicted: status.conflicted,
            is_bare: bare,
            detached: head.detached,
        })
    }

    /// 工作区指纹：只读 porcelain v2 原始输出，供文件监听线程判断工作区是否变化。
    /// 每秒级轮询走静默入口，不进入命令日志。
    pub fn workspace_fingerprint(&self) -> Result<Vec<u8>> {
        let output = self.run_readonly_quiet(&STATUS_ARGS)?;
        status_stdout(output)
    }

    pub(crate) fn status_output(&self) -> Result<Vec<u8>> {
        let output = self.run_readonly(&STATUS_ARGS)?;
        status_stdout(output)
    }

    pub(crate) fn status_detail(&self) -> Result<StatusDetail> {
        Ok(parse_status_detail(&self.status_output()?))
    }

    pub(crate) fn status_summary(&self) -> Result<StatusSummary> {
        Ok(self.status_detail()?.summary)
    }
}

fn parse_status_detail(bytes: &[u8]) -> StatusDetail {
    let mut summary = StatusSummary {
        staged: 0,
        tracked: 0,
        untracked: 0,
        conflicted: 0,
        conflicted_files: Vec::new(),
    };
    let mut entries = Vec::new();
    let tokens: Vec<String> = bytes
        .split(|byte| *byte == 0)
        .filter(|token| !token.is_empty())
        .map(|token| String::from_utf8_lossy(token).into_owned())
        .collect();
    let mut index = 0;
    while index < tokens.len() {
        let token = &tokens[index];
        index += 1;
        if token.starts_with('#') || token.starts_with('!') {
            continue;
        }
        if let Some(path) = token.strip_prefix("? ") {
            summary.untracked += 1;
            entries.push(StatusEntry {
                path: path.to_owned(),
                old_path: None,
                index_code: '?',
                worktree_code: '?',
                untracked: true,
                conflicted: false,
            });
        } else if token.starts_with("1 ") {
            let fields: Vec<&str> = token.splitn(9, ' ').collect();
            if fields.len() == 9 {
                let (x, y) = xy_codes(fields[1]);
                if x != '.' {
                    summary.staged += 1;
                }
                if y != '.' {
                    summary.tracked += 1;
                }
                entries.push(StatusEntry {
                    path: fields[8].to_owned(),
                    old_path: None,
                    index_code: x,
                    worktree_code: y,
                    untracked: false,
                    conflicted: false,
                });
            }
        } else if token.starts_with("2 ") {
            let fields: Vec<&str> = token.splitn(10, ' ').collect();
            if fields.len() == 10 {
                let (x, y) = xy_codes(fields[1]);
                if x != '.' {
                    summary.staged += 1;
                }
                if y != '.' {
                    summary.tracked += 1;
                }
                // -z 模式下重命名条目的原路径是下一个 NUL 分隔字段。
                let old_path = tokens.get(index).cloned();
                index += 1;
                entries.push(StatusEntry {
                    path: fields[9].to_owned(),
                    old_path,
                    index_code: x,
                    worktree_code: y,
                    untracked: false,
                    conflicted: false,
                });
            } else {
                index += 1;
            }
        } else if token.starts_with("u ") {
            let fields: Vec<&str> = token.splitn(11, ' ').collect();
            summary.conflicted += 1;
            let path = fields
                .get(10)
                .map(|path| (*path).to_owned())
                .unwrap_or_default();
            if !path.is_empty() {
                summary.conflicted_files.push(path.clone());
            }
            if fields.len() == 11 {
                entries.push(StatusEntry {
                    path,
                    old_path: None,
                    index_code: 'U',
                    worktree_code: 'U',
                    untracked: false,
                    conflicted: true,
                });
            }
        }
    }
    StatusDetail { summary, entries }
}

fn xy_codes(xy: &str) -> (char, char) {
    let mut chars = xy.chars();
    (chars.next().unwrap_or('.'), chars.next().unwrap_or('.'))
}
