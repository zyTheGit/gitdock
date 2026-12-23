//! 文件冲突解决 command seam（ADR-0048）：受限 DTO + 仓库 ID，不暴露任意路径/命令执行。

use std::sync::Arc;

use git_core::{
    ConflictFileDto, ConflictSaveRequestDto, ConflictSessionDto, RepoId, Result, WriteOutcomeDto,
};
use refresh::RefreshReason;
use tauri::State;

use super::{blocking, Shared};
use crate::app::logging;
use crate::app::platform;

/// 冲突会话（中断操作 + 未合并文件摘要列表）；generation 取自目标仓库会话。
#[tauri::command]
pub async fn list_conflicts(
    state: State<'_, Shared>,
    repo_id: Option<RepoId>,
) -> Result<ConflictSessionDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        state.with_entry(repo_id, |entry| {
            let mut dto = entry.session.read.list_conflicts()?;
            dto.generation = entry.session.read.current_generation()?;
            Ok(dto)
        })
    })
    .await
}

/// 单冲突文件三方内容（stage 1/2/3 + 工作区）与乐观锁版本令牌。
#[tauri::command]
pub async fn read_conflict_file(
    state: State<'_, Shared>,
    path: String,
    repo_id: Option<RepoId>,
) -> Result<ConflictFileDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        state.with_entry(repo_id, |entry| {
            entry.session.read.read_conflict_file(&path)
        })
    })
    .await
}

/// 保存冲突合并结果到工作区（内部经 git-write Gate 与写锁，不自动 stage / continue）。
#[tauri::command]
pub async fn save_conflict_resolution(
    state: State<'_, Shared>,
    request: ConflictSaveRequestDto,
    repo_id: Option<RepoId>,
) -> Result<WriteOutcomeDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        let entry = state.entry_or_active(repo_id)?;
        let outcome = state.with_entry(Some(entry.id), |entry| {
            entry.session.write.save_conflict_resolution(&request)
        })?;
        if let Ok(repo) = entry.session.read.state() {
            state.record_generation_for(entry.id, Some(RefreshReason::Write), repo.generation);
        }
        logging::info(&format!(
            "冲突结果保存 path={} status={:?}",
            request.path, outcome.status
        ));
        Ok(outcome)
    })
    .await
}

/// 用系统默认应用打开当前仓库内的冲突文件（路径限仓库内已存在文件，拒绝 `..`/绝对路径）。
#[tauri::command]
pub async fn open_conflict_file(
    state: State<'_, Shared>,
    path: String,
    repo_id: Option<RepoId>,
) -> Result<()> {
    let root = state.with_entry(repo_id, |entry| Ok(entry.session.read.path().to_path_buf()))?;
    blocking(move || {
        let target = platform::resolve_in_repo(&root, &path)?;
        platform::open_file(&target)
    })
    .await
}
