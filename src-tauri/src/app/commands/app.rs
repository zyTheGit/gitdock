//! 应用域 command：版本信息、反馈入口、更新检查与主窗口就绪。

use std::sync::Arc;

use git_core::{ErrorCode, Result, UserVisibleError};
use git_read::{detect_git_version, MINIMUM_GIT_VERSION};
use serde::Serialize;
use tauri::{Manager, State};

use super::{blocking, Shared};
use crate::app::platform;
use crate::app::update::{self, UpdateCheckDto, UpdateDownloadResultDto, UpdateInstallDto};

#[derive(Debug, Serialize)]
pub struct AppInfoDto {
    pub app_version: String,
    pub git_version: Option<String>,
    pub git_version_supported: bool,
    pub minimum_git_version: String,
    pub config_dir: String,
    pub log_path: String,
    pub platform: String,
}

#[tauri::command]
pub async fn app_info(state: State<'_, Shared>) -> Result<AppInfoDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        let (git_version, git_version_supported) = detect_git_version();
        Ok(AppInfoDto {
            app_version: env!("CARGO_PKG_VERSION").to_owned(),
            git_version,
            git_version_supported,
            minimum_git_version: MINIMUM_GIT_VERSION.to_owned(),
            config_dir: state.paths.config_dir.display().to_string(),
            log_path: state.paths.log_path.display().to_string(),
            platform: format!("{}-{}", std::env::consts::OS, std::env::consts::ARCH),
        })
    })
    .await
}

const FEEDBACK_ISSUE_URL: &str = "https://github.com/zyTheGit/gitdock/issues/new";
const MAX_FEEDBACK_TITLE_CHARS: usize = 120;
const MAX_FEEDBACK_BODY_CHARS: usize = 8000;

/// 反馈入口只接受标题与正文，目标地址固定；由后端拼 query，前端不能指定 URL 或协议。
fn feedback_issue_url(title: &str, body: &str) -> Result<String> {
    let title = title.trim();
    if title.is_empty() {
        return Err(
            UserVisibleError::new(ErrorCode::InvalidArgument, "反馈标题不能为空")
                .with_key("errors.feedbackTitleRequired"),
        );
    }
    if title.chars().count() > MAX_FEEDBACK_TITLE_CHARS
        || body.chars().count() > MAX_FEEDBACK_BODY_CHARS
    {
        return Err(UserVisibleError::new(
            ErrorCode::InvalidArgument,
            "反馈内容过长，请精简后再提交",
        )
        .with_key("errors.feedbackTooLong"));
    }
    let mut url = tauri::Url::parse(FEEDBACK_ISSUE_URL).map_err(|e| {
        UserVisibleError::internal(format!("反馈地址无效：{e}"))
            .with_key("errors.feedbackUrlInvalid")
            .with_arg("error", e.to_string())
    })?;
    url.query_pairs_mut()
        .append_pair("title", title)
        .append_pair("body", body);
    Ok(url.to_string())
}

#[tauri::command]
pub fn open_feedback_issue(title: String, body: String) -> Result<()> {
    let url = feedback_issue_url(&title, &body)?;
    crate::app::external::open_url(&url)
}

/// 检查远端是否有新版本。只读比较并记录当前平台可下载资产；前端拿到的仍是固定在本仓库 Release 页内的 URL。
#[tauri::command]
pub async fn check_for_update(state: State<'_, Shared>) -> Result<UpdateCheckDto> {
    let state = Arc::clone(&state);
    blocking(move || state.updates.check_and_record(env!("CARGO_PKG_VERSION"))).await
}

/// 在应用缓存目录内流式下载已匹配的平台安装包并校验 SHA-256。
#[tauri::command]
pub async fn download_update(
    state: State<'_, Shared>,
    app: tauri::AppHandle,
) -> Result<UpdateDownloadResultDto> {
    let state = Arc::clone(&state);
    blocking(move || {
        state.updates.start_download(
            &app,
            &state.paths.update_cache_dir,
            env!("CARGO_PKG_VERSION"),
        )
    })
    .await
}

/// 取消正在进行中的应用内更新下载。
#[tauri::command]
pub fn cancel_update_download(state: State<'_, Shared>) -> Result<()> {
    state.updates.cancel();
    Ok(())
}

/// 按当前平台启动或定位已校验的更新安装包（Windows 以被动更新并自动重启模式拉起安装程序后优雅退出释放 exe 锁）。
#[tauri::command]
pub async fn install_downloaded_update(
    state: State<'_, Shared>,
    app: tauri::AppHandle,
) -> Result<UpdateInstallDto> {
    let state_bg = Arc::clone(&state);
    let result = blocking(move || {
        let artifact = state_bg.updates.downloaded_file()?;
        let mode = platform::launch_installer(&artifact.file_path)?;
        Ok(UpdateInstallDto {
            mode,
            file_path: artifact.file_path.display().to_string(),
            file_name: artifact.file_name,
        })
    })
    .await?;
    if result.mode == platform::InstallerLaunchMode::LaunchedExit {
        state.terminals.close_all();
        // `app.exit(0)` 会跳过 `CloseRequested`，退出前先落盘当前窗口尺寸与最大化状态以便更新重启后恢复。
        if let Some(window) = app.get_webview_window("main") {
            if let (Ok(size), Ok(scale)) = (window.inner_size(), window.scale_factor()) {
                let logical = size.to_logical::<u32>(scale);
                let maximized = window.is_maximized().unwrap_or(false);
                state.save_window_geometry(logical.width, logical.height, maximized);
            }
        }
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(300));
            app.exit(0);
        });
    }
    Ok(result)
}

/// 在系统文件管理器中定位已下载的更新安装包。
#[tauri::command]
pub async fn reveal_downloaded_update(state: State<'_, Shared>) -> Result<()> {
    let state = Arc::clone(&state);
    blocking(move || {
        let artifact = state.updates.downloaded_file()?;
        platform::reveal(&artifact.file_path)
    })
    .await
}

/// 用系统浏览器打开发布页。地址虽由界面回传，仍在 Rust 侧按前缀校验，
/// 界面无法把“打开”指向任意 URL 或协议。
#[tauri::command]
pub fn open_release_page(url: String) -> Result<()> {
    update::ensure_release_page(&url)?;
    crate::app::external::open_url(&url)
}

/// 在系统文件管理器中定位当前仓库内的文件。
/// 路径只接受当前会话仓库内的相对路径，解析与越界校验在平台适配层完成。
#[tauri::command]
pub async fn reveal_in_file_manager(state: State<'_, Shared>, path: String) -> Result<()> {
    let root = state.with_session(|session| Ok(session.read.path().to_path_buf()))?;
    blocking(move || {
        let target = platform::resolve_in_repo(&root, &path)?;
        platform::reveal(&target)
    })
    .await
}

/// 前端完成首帧后再显示主窗口：窗口在配置里保持隐藏，避免启动时先按默认尺寸
/// 出现、再跳成保存的尺寸，以及 WebView2 未绘制前的白底闪帧。
#[tauri::command]
pub fn ui_ready(window: tauri::WebviewWindow) -> Result<()> {
    window.show().map_err(|err| {
        UserVisibleError::new(ErrorCode::Internal, "显示主窗口失败")
            .with_key("errors.windowShowFailed")
            .with_detail(err.to_string())
    })?;
    let _ = window.set_focus();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn feedback_url_uses_fixed_repository_and_encodes_content() {
        let url = feedback_issue_url("标题 & bug", "第一行\n第二行 https://x.test?a=1").unwrap();
        assert!(url.starts_with("https://github.com/zyTheGit/gitdock/issues/new?"));
        assert!(url.contains("title=%E6%A0%87%E9%A2%98+%26+bug"));
        assert!(url.contains("body="));
        // 换行与正文里的问号、冒号都必须留在 query 内，不能改变 URL 结构。
        assert!(!url.contains('\n'));
        assert!(url.contains("%0A"));
        assert!(url.contains("%3A%2F%2F"));
    }

    #[test]
    fn feedback_url_rejects_empty_title_and_oversized_content() {
        assert_eq!(
            feedback_issue_url("   ", "body").unwrap_err().code,
            ErrorCode::InvalidArgument
        );
        let long = "字".repeat(MAX_FEEDBACK_BODY_CHARS + 1);
        assert_eq!(
            feedback_issue_url("title", &long).unwrap_err().code,
            ErrorCode::InvalidArgument
        );
    }
}
