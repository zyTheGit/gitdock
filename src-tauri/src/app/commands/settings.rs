//! 设置域 command：应用设置读写、最近仓库与 Git 配置。

use std::path::PathBuf;
use std::sync::Arc;

use git_core::{RepoId, Result};
use git_write::config::{ConfigCopyDto, ConfigEntryDto, ConfigScope, GitConfigDto};
use tauri::State;

use super::{blocking, Shared};
use crate::app::config::SettingsDto;
use crate::app::state::AppState;

#[tauri::command]
pub async fn load_settings(state: State<'_, Shared>) -> Result<SettingsDto> {
    let state = Arc::clone(&state);
    blocking(move || state.settings()).await
}

#[tauri::command]
pub async fn save_settings(
    app: tauri::AppHandle,
    state: State<'_, Shared>,
    settings: SettingsDto,
) -> Result<SettingsDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        let saved = state.save_settings(settings)?;
        // 监听开关随设置即时生效：对全部已打开仓库重建监听，无仓库时为空操作。
        state.restart_watchers(&app);
        Ok(saved)
    })
    .await
}

#[tauri::command]
pub async fn remember_repository(state: State<'_, Shared>, path: String) -> Result<SettingsDto> {
    let state = Arc::clone(&state);
    blocking(move || state.remember_repository(&PathBuf::from(path))).await
}

/// 语言覆盖即时生效并持久化；`None` 表示跟随系统语言。仅此命令修改 language 字段。
#[tauri::command]
pub async fn set_language(
    app: tauri::AppHandle,
    state: State<'_, Shared>,
    language: Option<String>,
) -> Result<SettingsDto> {
    let state = Arc::clone(&state);
    let saved = blocking(move || state.set_language(language)).await?;
    // 菜单文案随语言即时重建（ADR-0012，仅 macOS）；失败只记录，不影响语言切换本身。
    if let Err(error) = crate::app::menu::install(&app, saved.language.as_deref()) {
        crate::app::logging::warn(&format!("菜单重建失败：{error}"));
    }
    Ok(saved)
}

/// Shell 启动器即时生效并持久化；仅此命令修改 shell_profile 字段。
#[tauri::command]
pub async fn set_shell_profile(state: State<'_, Shared>, profile: String) -> Result<SettingsDto> {
    let state = Arc::clone(&state);
    blocking(move || state.set_shell_profile(profile)).await
}

/// 仅从最近仓库列表移除展示项，不删除磁盘上的仓库。
#[tauri::command]
pub async fn forget_recent_repository(
    state: State<'_, Shared>,
    path: String,
) -> Result<SettingsDto> {
    let state = Arc::clone(&state);
    blocking(move || state.forget_repository(&path)).await
}

/// 读取 Git 配置：一次返回用户级与当前仓库级两层的取值和生效来源。未打开仓库时仓库级为空。
#[tauri::command]
pub async fn read_git_config(
    state: State<'_, Shared>,
    repo_id: Option<RepoId>,
) -> Result<GitConfigDto> {
    let repo = current_repo(&state, repo_id);
    blocking(move || git_write::config::read_git_config(repo.as_deref())).await
}

/// 把条目写入指定作用域（`user` 或 `repo`）：键名与取值由 git-write 的白名单把关，空值表示删除该项。
/// 有仓库会话时经 `GitWriteModule` 保存——项目级写 `.git/config` 与其他写操作互斥；
/// 返回重新读取后的配置，界面回显的是真实落盘结果。
#[tauri::command]
pub async fn save_git_config(
    state: State<'_, Shared>,
    scope: ConfigScope,
    entries: Vec<ConfigEntryDto>,
    repo_id: Option<RepoId>,
) -> Result<GitConfigDto> {
    let repo = current_repo(&state, repo_id);
    let state = Arc::clone(&state);
    blocking(move || match repo {
        Some(repo) => state.with_entry(repo_id, |entry| {
            entry
                .session
                .write
                .save_git_config(scope, Some(&repo), &entries)
        }),
        // 未打开仓库：只可能保存用户级（项目级由 git-write 以 NotARepository 拒绝）。
        None => git_write::config::save_git_config_without_repo(scope, &entries),
    })
    .await
}

/// 把当前仓库显式写过的项目级配置复制到目标仓库；目标不是 Git 仓库时拒绝。
#[tauri::command]
pub async fn copy_git_config_to_repo(
    state: State<'_, Shared>,
    target_path: String,
    repo_id: Option<RepoId>,
) -> Result<ConfigCopyDto> {
    let repo = current_repo(&state, repo_id).ok_or_else(|| {
        git_core::UserVisibleError::new(
            git_core::ErrorCode::NotARepository,
            "未打开仓库，无法读写项目级配置",
        )
        .with_key("errors.configRepoRequired")
    })?;
    let state = Arc::clone(&state);
    blocking(move || {
        state.with_entry(repo_id, |entry| {
            entry
                .session
                .write
                .copy_git_config_to_repo(&repo, &PathBuf::from(target_path))
        })
    })
    .await
}

/// 配置读写用仓库路径：没有会话时返回 None，让 Git 配置面板在未打开仓库时仍可用。
fn current_repo(state: &AppState, repo_id: Option<RepoId>) -> Option<PathBuf> {
    state
        .with_entry(repo_id, |entry| Ok(entry.session.read.path().to_path_buf()))
        .ok()
}
