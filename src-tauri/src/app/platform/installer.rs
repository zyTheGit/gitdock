//! 更新安装包的三平台启动/定位衔接（ADR-0005 / ADR-0040）。

use std::path::Path;

use git_core::{ErrorCode, Result, UserVisibleError};
use serde::Serialize;

/// 平台执行安装衔接后的反馈语义，前端据此决定提示文案与后续状态。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
#[allow(dead_code)]
pub enum InstallerLaunchMode {
    /// Windows：以被动更新模式拉起 NSIS 安装程序原地覆盖并自动重启，应用随后退出释放可执行文件锁。
    LaunchedExit,
    /// macOS：已调用 `open` 挂载并打开 DMG 镜像窗口。
    Opened,
    /// Linux：已在文件管理器中定位 `.deb` 包，由用户按提示命令安装。
    Revealed,
}

/// Tauri 内置 NSIS 脚本（`installer.nsi`）支持的更新参数：
/// - `/P`：被动模式，跳过欢迎/目录/重装选择/完成等全部向导页，仅显示进度条并在完成后自动关闭；
/// - `/UPDATE`：更新模式，`PageLeaveReinstall` 直接跳过卸载旧版本，保留快捷方式与应用数据；
/// - `/R`：覆盖安装完成后自动以当前用户身份重新启动新版 GitDock。
#[cfg(windows)]
const WINDOWS_UPDATE_ARGS: &[&str] = &["/P", "/UPDATE", "/R"];

/// 按当前平台启动或定位已校验的安装包。
pub(crate) fn launch_installer(path: &Path) -> Result<InstallerLaunchMode> {
    if !path.is_file() {
        return Err(
            UserVisibleError::new(ErrorCode::Io, "未找到已下载的更新安装包")
                .with_key("errors.updateFileMissing"),
        );
    }
    platform_launch(path)
}

#[cfg(windows)]
fn platform_launch(path: &Path) -> Result<InstallerLaunchMode> {
    std::process::Command::new(path)
        .args(WINDOWS_UPDATE_ARGS)
        .spawn()
        .map_err(|e| {
            UserVisibleError::new(ErrorCode::ExternalToolFailed, "启动更新安装程序失败")
                .with_key("errors.updateInstallLaunchFailed")
                .with_detail(e.to_string())
        })?;
    Ok(InstallerLaunchMode::LaunchedExit)
}

#[cfg(target_os = "macos")]
fn platform_launch(path: &Path) -> Result<InstallerLaunchMode> {
    std::process::Command::new("open")
        .arg(path)
        .spawn()
        .map_err(|e| {
            UserVisibleError::new(ErrorCode::ExternalToolFailed, "打开更新镜像失败")
                .with_key("errors.updateInstallLaunchFailed")
                .with_detail(e.to_string())
        })?;
    Ok(InstallerLaunchMode::Opened)
}

#[cfg(all(unix, not(target_os = "macos")))]
fn platform_launch(path: &Path) -> Result<InstallerLaunchMode> {
    super::reveal(path)?;
    Ok(InstallerLaunchMode::Revealed)
}

#[cfg(all(test, windows))]
mod tests {
    use super::WINDOWS_UPDATE_ARGS;

    #[test]
    fn windows_update_uses_passive_inplace_relaunch_flags() {
        assert_eq!(WINDOWS_UPDATE_ARGS, ["/P", "/UPDATE", "/R"]);
    }
}
