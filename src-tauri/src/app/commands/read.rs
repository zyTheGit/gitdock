//! 读域 command：图页、提交详情、比较、搜索与外部 diff 工具。

use std::sync::Arc;

use git_core::{
    CommitBranchContextDto, CommitDetailDto, CommitTemplateDto, CompareResultDto, ErrorCode,
    FileBlameDto, FileDiffDto, FileHistoryPageDto, GraphPageDto, GraphScope, Oid, ReflogEntryDto,
    RemoteDto, RepoId, Result, SearchPageDto, SearchRequest, StashDetailDto, StashEntryDto,
    UserVisibleError, WorktreeDto,
};
use git_read::{DEFAULT_PAGE_LIMIT, DEFAULT_REFLOG_LIMIT};
use tauri::State;

use super::{blocking, Shared};

#[tauri::command]
pub async fn read_graph_page(
    state: State<'_, Shared>,
    scope: GraphScope,
    cursor: Option<String>,
    limit: Option<usize>,
    first_parent: Option<bool>,
    repo_id: Option<RepoId>,
) -> Result<GraphPageDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        state.with_entry(repo_id, |entry| {
            entry.session.read.read_graph_page_with_options(
                &scope,
                cursor.as_deref(),
                limit.unwrap_or(DEFAULT_PAGE_LIMIT),
                first_parent.unwrap_or(false),
            )
        })
    })
    .await
}

#[tauri::command]
pub async fn read_graph_page_around(
    state: State<'_, Shared>,
    scope: GraphScope,
    oid: String,
    limit: Option<usize>,
    first_parent: Option<bool>,
    repo_id: Option<RepoId>,
) -> Result<GraphPageDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        let oid = parse_oid(&oid)?;
        state.with_entry(repo_id, |entry| {
            entry.session.read.read_graph_page_around_with_options(
                &scope,
                &oid,
                limit.unwrap_or(DEFAULT_PAGE_LIMIT),
                first_parent.unwrap_or(false),
            )
        })
    })
    .await
}

#[tauri::command]
pub async fn read_commit(
    state: State<'_, Shared>,
    oid: String,
    repo_id: Option<RepoId>,
) -> Result<CommitDetailDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        let oid = parse_oid(&oid)?;
        state.with_entry(repo_id, |entry| entry.session.read.read_commit(&oid))
    })
    .await
}

#[tauri::command]
pub async fn read_head_message(
    state: State<'_, Shared>,
    repo_id: Option<RepoId>,
) -> Result<Option<String>> {
    let state = Arc::clone(&state);
    blocking(move || state.with_entry(repo_id, |entry| entry.session.read.read_head_message()))
        .await
}

#[tauri::command]
pub async fn branches_containing(
    state: State<'_, Shared>,
    oid: String,
    repo_id: Option<RepoId>,
) -> Result<Vec<String>> {
    let state = Arc::clone(&state);
    blocking(move || {
        let oid = parse_oid(&oid)?;
        state.with_entry(repo_id, |entry| {
            entry.session.read.branches_containing(&oid)
        })
    })
    .await
}

#[tauri::command]
pub async fn commit_branch_context(
    state: State<'_, Shared>,
    oid: String,
    limit: Option<u32>,
    repo_id: Option<RepoId>,
) -> Result<CommitBranchContextDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        let oid = parse_oid(&oid)?;
        let limit = limit.unwrap_or(3).clamp(0, 20) as usize;
        state.with_entry(repo_id, |entry| {
            entry.session.read.commit_branch_context(&oid, limit)
        })
    })
    .await
}

#[tauri::command]
pub async fn read_stashes(
    state: State<'_, Shared>,
    repo_id: Option<RepoId>,
) -> Result<Vec<StashEntryDto>> {
    let state = Arc::clone(&state);
    blocking(move || state.with_entry(repo_id, |entry| entry.session.read.read_stashes())).await
}

/// Worktree 列表（ADR-0034）：`git worktree list --porcelain` 的子进程查询落在
/// git-write 的只读 seam 上，不经过 Gate、不持写锁。
#[tauri::command]
pub async fn read_worktrees(
    state: State<'_, Shared>,
    repo_id: Option<RepoId>,
) -> Result<Vec<WorktreeDto>> {
    let state = Arc::clone(&state);
    blocking(move || state.with_entry(repo_id, |entry| entry.session.write.list_worktrees())).await
}

/// 提交模板（ADR-0034）：未配置、文件缺失/不可读或超过 64 KiB 时返回 None。
/// 已配置 remote 列表（ADR-0041）：`git remote -v` 的只读查询，
/// 不经过 Gate、不持写锁；失败或无配置时返回空列表。
#[tauri::command]
pub async fn read_remotes(
    state: State<'_, Shared>,
    repo_id: Option<RepoId>,
) -> Result<Vec<RemoteDto>> {
    let state = Arc::clone(&state);
    blocking(move || state.with_entry(repo_id, |entry| entry.session.write.list_remotes())).await
}

#[tauri::command]
pub async fn read_commit_template(
    state: State<'_, Shared>,
    repo_id: Option<RepoId>,
) -> Result<Option<CommitTemplateDto>> {
    let state = Arc::clone(&state);
    blocking(move || state.with_entry(repo_id, |entry| entry.session.write.read_commit_template()))
        .await
}

/// 单条 stash 的文件预览（ADR-0030）：只读合并 tracked 改动与 `-u` 未跟踪文件。
#[tauri::command]
pub async fn read_stash_detail(
    state: State<'_, Shared>,
    oid: String,
    repo_id: Option<RepoId>,
) -> Result<StashDetailDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        let oid = parse_oid(&oid)?;
        state.with_entry(repo_id, |entry| entry.session.read.read_stash_detail(&oid))
    })
    .await
}

#[tauri::command]
pub async fn read_stash_file_diff(
    state: State<'_, Shared>,
    oid: String,
    path: String,
    ignore_whitespace: Option<bool>,
    repo_id: Option<RepoId>,
) -> Result<FileDiffDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        let oid = parse_oid(&oid)?;
        let ignore_whitespace = ignore_whitespace.unwrap_or(false);
        state.with_entry(repo_id, |entry| {
            entry
                .session
                .read
                .read_stash_file_diff(&oid, &path, ignore_whitespace)
        })
    })
    .await
}

/// `HEAD` reflog（ADR-0029）：只读恢复视图，最新在前；`limit` 缺省 200 条。
#[tauri::command]
pub async fn read_reflog(
    state: State<'_, Shared>,
    limit: Option<usize>,
    repo_id: Option<RepoId>,
) -> Result<Vec<ReflogEntryDto>> {
    let state = Arc::clone(&state);
    blocking(move || {
        state.with_entry(repo_id, |entry| {
            entry
                .session
                .read
                .read_reflog(limit.unwrap_or(DEFAULT_REFLOG_LIMIT))
        })
    })
    .await
}

#[tauri::command]
pub async fn read_file_diff(
    state: State<'_, Shared>,
    oid: String,
    path: String,
    ignore_whitespace: Option<bool>,
    repo_id: Option<RepoId>,
) -> Result<FileDiffDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        let oid = parse_oid(&oid)?;
        let ignore_whitespace = ignore_whitespace.unwrap_or(false);
        state.with_entry(repo_id, |entry| {
            entry
                .session
                .read
                .read_file_diff(&oid, &path, ignore_whitespace)
        })
    })
    .await
}

/// 单文件提交历史（ADR-0031）：`oid_or_scope` 支持 head / all / 分支名 / 完整 OID。
#[tauri::command]
pub async fn read_file_history(
    state: State<'_, Shared>,
    path: String,
    oid_or_scope: Option<String>,
    cursor: Option<String>,
    limit: Option<usize>,
    repo_id: Option<RepoId>,
) -> Result<FileHistoryPageDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        state.with_entry(repo_id, |entry| {
            entry.session.read.read_file_history(
                &path,
                oid_or_scope.as_deref(),
                cursor.as_deref(),
                limit.unwrap_or(DEFAULT_PAGE_LIMIT),
            )
        })
    })
    .await
}

/// 行级追溯（Blame，ADR-0031）：二进制/超大文件返回降级标记而非错误。
#[tauri::command]
pub async fn read_file_blame(
    state: State<'_, Shared>,
    oid: String,
    path: String,
    repo_id: Option<RepoId>,
) -> Result<FileBlameDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        let oid = parse_oid(&oid)?;
        state.with_entry(repo_id, |entry| {
            entry.session.read.read_file_blame(&oid, &path)
        })
    })
    .await
}

/// 对比（ADR-0030）：`base` / `compareOid` 均为「提交 OID 或 `worktree`」，
/// 槽位语义由 git-read 解释，app 层只转发字符串。
#[tauri::command]
pub async fn compare_commits(
    state: State<'_, Shared>,
    base: String,
    compare_oid: String,
    path_filter: Option<String>,
    two_dot: bool,
    repo_id: Option<RepoId>,
) -> Result<CompareResultDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        state.with_entry(repo_id, |entry| {
            entry
                .session
                .read
                .compare_sides(&base, &compare_oid, path_filter.as_deref(), two_dot)
        })
    })
    .await
}

#[tauri::command]
pub async fn compare_file_diff(
    state: State<'_, Shared>,
    base: String,
    compare_oid: String,
    path: String,
    two_dot: bool,
    ignore_whitespace: Option<bool>,
    repo_id: Option<RepoId>,
) -> Result<FileDiffDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        let ignore_whitespace = ignore_whitespace.unwrap_or(false);
        state.with_entry(repo_id, |entry| {
            entry.session.read.compare_sides_file_diff(
                &base,
                &compare_oid,
                &path,
                two_dot,
                ignore_whitespace,
            )
        })
    })
    .await
}

#[tauri::command]
pub async fn search(
    state: State<'_, Shared>,
    request: SearchRequest,
    cursor: Option<String>,
    repo_id: Option<RepoId>,
) -> Result<SearchPageDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        state.with_entry(repo_id, |entry| {
            entry.session.read.search(&request, cursor.as_deref())
        })
    })
    .await
}

const MAX_EXTERNAL_BYTES: usize = 50 * 1024 * 1024;

/// 用已保存的外部工具比较单个文件；临时文件写入独立目录，进程以参数数组启动。
#[tauri::command]
pub async fn launch_external_diff(
    state: State<'_, Shared>,
    tool_index: usize,
    left: Option<String>,
    right: String,
    path: String,
    three_dot: bool,
    repo_id: Option<RepoId>,
) -> Result<()> {
    let state = Arc::clone(&state);
    blocking(move || {
        let tool = state
            .settings()?
            .external_tools
            .get(tool_index)
            .cloned()
            .ok_or_else(|| {
                UserVisibleError::new(ErrorCode::InvalidArgument, "外部工具不存在，请重新配置")
                    .with_key("errors.externalToolNotFound")
            })?;
        let left = left.map(|value| parse_oid(&value)).transpose()?;
        let right = parse_oid(&right)?;
        let sides = state.with_entry(repo_id, |entry| {
            entry
                .session
                .read
                .file_sides(left.as_ref(), &right, &path, three_dot)
        })?;
        if sides.old.len() > MAX_EXTERNAL_BYTES || sides.new.len() > MAX_EXTERNAL_BYTES {
            return Err(UserVisibleError::new(
                ErrorCode::ExternalToolFailed,
                "文件超过 50MB，未交给外部工具",
            )
            .with_key("errors.externalFileTooLarge"));
        }
        let dir = crate::app::external::prepare_dir(&state.paths.external_tmp_dir, &path)?;
        let name = crate::app::external::safe_file_name(&path);
        let local = dir.join(format!("local-{name}"));
        let remote = dir.join(format!("remote-{name}"));
        let write = |target: &std::path::Path, bytes: &[u8]| {
            std::fs::write(target, bytes).map_err(|e| {
                UserVisibleError::new(ErrorCode::Io, "写入外部 diff 临时文件失败")
                    .with_key("errors.externalTempFileWriteFailed")
                    .with_detail(e.to_string())
            })
        };
        write(&local, &sides.old)?;
        write(&remote, &sides.new)?;
        crate::app::external::launch(&tool, &local, &remote)
    })
    .await
}

/// 目录级对比（ADR-0025）：导出两侧提交的完整树到临时容器并启动外部工具。
#[tauri::command]
pub async fn launch_external_dir_diff(
    state: State<'_, Shared>,
    tool_index: usize,
    base: String,
    compare_oid: String,
    repo_id: Option<RepoId>,
) -> Result<()> {
    let state = Arc::clone(&state);
    blocking(move || {
        let tool = state
            .settings()?
            .external_tools
            .get(tool_index)
            .cloned()
            .ok_or_else(|| {
                UserVisibleError::new(ErrorCode::InvalidArgument, "外部工具不存在，请重新配置")
                    .with_key("errors.externalToolNotFound")
            })?;
        let base = parse_oid(&base)?;
        let compare = parse_oid(&compare_oid)?;
        // 导出可能耗时数秒，不占用会话读锁：按目标仓库路径新开只读模块。
        let path =
            state.with_entry(repo_id, |entry| Ok(entry.session.read.path().to_path_buf()))?;
        let read = git_read::GitReadModule::open(&path, None)?;
        crate::app::dir_diff::run(&read, &tool, &base, &compare, &state.paths.external_tmp_dir)
    })
    .await
}

#[tauri::command]
pub async fn cancel_search(
    state: State<'_, Shared>,
    search_id: String,
    repo_id: Option<RepoId>,
) -> Result<()> {
    let state = Arc::clone(&state);
    blocking(move || {
        state.with_entry(repo_id, |entry| {
            entry.session.read.cancel_search(&search_id);
            Ok(())
        })
    })
    .await
}

fn parse_oid(value: &str) -> Result<Oid> {
    Oid::new(value).map_err(|e| {
        UserVisibleError::new(ErrorCode::InvalidArgument, "OID 格式无效")
            .with_key("errors.oidFormatInvalid")
            .with_detail(e.to_string())
    })
}
