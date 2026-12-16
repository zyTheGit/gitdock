//! 终端工作区 Spike：ConPTY 会话与子进程只由 Rust 侧创建和回收。
//!
//! 约束：前端只能选择 lazygit/shell 并报告 PTY 尺寸；工作目录永远取当前仓库
//! 会话，不接受前端传入的路径或命令。日志只记录模式、仓库与退出码，不记录输出。

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use git_core::{ErrorCode, Result, UserVisibleError};
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use refresh::RefreshReason;
use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, Emitter};

use super::config::SettingsDto;
use super::logging;
use super::platform::{enriched_terminal_path, executable_search_dirs, expand_user_path};
use super::state::{AppState, RepoId};
use super::watch::{RepositoryChangedDto, EVENT_REPOSITORY_CHANGED};

/// 终端输出与退出事件；数据用 base64 传输，避免 UTF-8 半个字符被截断。
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum TerminalEvent {
    Data { data: String },
    Exit { code: i32 },
}

#[derive(Debug, Clone, Serialize)]
pub struct TerminalCapabilitiesDto {
    pub lazygit_path: Option<String>,
    /// Git for Windows 自带 bash.exe 的探测结果；None = 未安装（前端禁用该选项）。
    /// 非 Windows 平台恒为 None。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub git_bash_path: Option<String>,
}

struct Session {
    /// 所属仓库标签：关闭标签时按此回收对应 PTY（ADR-0032）。
    repo_id: RepoId,
    writer: Mutex<Box<dyn Write + Send>>,
    master: Mutex<Box<dyn MasterPty + Send>>,
    child: Arc<Mutex<Box<dyn Child + Send + Sync>>>,
}

/// PTY 会话到仓库标签的映射。单独成结构以便不启动 PTY 即可单元测试记账。
#[derive(Default)]
struct RepoIndex {
    by_terminal: HashMap<u64, RepoId>,
}

impl RepoIndex {
    fn insert(&mut self, terminal_id: u64, repo_id: RepoId) {
        self.by_terminal.insert(terminal_id, repo_id);
    }

    fn remove(&mut self, terminal_id: u64) -> Option<RepoId> {
        self.by_terminal.remove(&terminal_id)
    }

    /// 取出某仓库的全部 PTY id 并清除记账。
    fn take_repo(&mut self, repo_id: RepoId) -> Vec<u64> {
        let ids: Vec<u64> = self
            .by_terminal
            .iter()
            .filter(|(_, owner)| **owner == repo_id)
            .map(|(terminal_id, _)| *terminal_id)
            .collect();
        for id in &ids {
            self.by_terminal.remove(id);
        }
        ids
    }

    fn clear(&mut self) {
        self.by_terminal.clear();
    }
}

/// 单窗口内允许多个终端会话并存（例如 LazyGit 与 Shell 各一个，跨仓库也并存）。
#[derive(Default)]
pub struct TerminalRegistry {
    sessions: Mutex<HashMap<u64, Session>>,
    index: Mutex<RepoIndex>,
    next_id: AtomicU64,
}

impl TerminalRegistry {
    pub fn new() -> Self {
        Self::default()
    }

    /// 结束全部会话：关闭窗口或应用退出时调用，避免留下孤儿进程。
    /// 切换活动标签不再回收任何 PTY。
    pub fn close_all(&self) {
        let drained: Vec<(u64, Session)> = self
            .sessions
            .lock()
            .map(|mut sessions| sessions.drain().collect())
            .unwrap_or_default();
        if let Ok(mut index) = self.index.lock() {
            index.clear();
        }
        for (id, session) in drained {
            kill(&session);
            logging::info(&format!("已结束终端会话 {id}"));
        }
    }

    /// 关闭某个仓库标签的终端；其他仓库的会话不受影响。
    pub fn close_for_repo(&self, repo_id: RepoId) {
        let ids = self
            .index
            .lock()
            .map(|mut index| index.take_repo(repo_id))
            .unwrap_or_default();
        let removed: Vec<(u64, Session)> = self
            .sessions
            .lock()
            .map(|mut sessions| {
                ids.into_iter()
                    .filter_map(|id| sessions.remove(&id).map(|session| (id, session)))
                    .collect()
            })
            .unwrap_or_default();
        for (id, session) in removed {
            kill(&session);
            logging::info(&format!("已结束仓库 {repo_id} 的终端会话 {id}"));
        }
    }

    fn insert(&self, session: Session) -> u64 {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed) + 1;
        let repo_id = session.repo_id;
        if let Ok(mut sessions) = self.sessions.lock() {
            sessions.insert(id, session);
        }
        if let Ok(mut index) = self.index.lock() {
            index.insert(id, repo_id);
        }
        id
    }

    fn with_writer(
        &self,
        id: u64,
        f: impl FnOnce(&mut Box<dyn Write + Send>) -> std::io::Result<()>,
    ) {
        let Ok(sessions) = self.sessions.lock() else {
            return;
        };
        let Some(session) = sessions.get(&id) else {
            return;
        };
        let Ok(mut writer) = session.writer.lock() else {
            return;
        };
        let _ = f(&mut writer);
    }

    fn resize(&self, id: u64, cols: u16, rows: u16) -> Result<()> {
        let Ok(sessions) = self.sessions.lock() else {
            return Ok(());
        };
        let Some(session) = sessions.get(&id) else {
            return Ok(());
        };
        let Ok(master) = session.master.lock() else {
            return Ok(());
        };
        master
            .resize(size(cols, rows))
            .map_err(|e| internal("调整终端尺寸失败", e).with_key("errors.terminalResizeFailed"))
    }

    pub fn close(&self, id: u64) {
        let session = self
            .sessions
            .lock()
            .ok()
            .and_then(|mut sessions| sessions.remove(&id));
        if let Ok(mut index) = self.index.lock() {
            index.remove(id);
        }
        if let Some(session) = session {
            kill(&session);
        }
    }
}

fn kill(session: &Session) {
    if let Ok(mut child) = session.child.lock() {
        let _ = child.kill();
    }
}

fn resolve_lazygit_in_dirs(dirs: &[PathBuf], names: &[&str]) -> Option<PathBuf> {
    for dir in dirs {
        for name in names {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

pub fn resolve_lazygit(settings: &SettingsDto) -> Option<PathBuf> {
    if let Some(raw) = settings
        .lazygit_path
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        if !raw.contains('/') && !raw.contains('\\') && raw != "~" {
            return resolve_lazygit_in_dirs(&executable_search_dirs("lazygit"), &[raw]);
        }
        let path = expand_user_path(raw);
        return path.is_file().then_some(path);
    }
    resolve_lazygit_in_dirs(
        &executable_search_dirs("lazygit"),
        &["lazygit.exe", "lazygit"],
    )
}

pub fn capabilities(state: &AppState) -> Result<TerminalCapabilitiesDto> {
    let settings = state.settings()?;
    Ok(TerminalCapabilitiesDto {
        lazygit_path: resolve_lazygit(&settings).map(|path| path.to_string_lossy().into_owned()),
        git_bash_path: detect_git_bash().map(|path| path.to_string_lossy().into_owned()),
    })
}

/// Git Bash 探测：委托 platform 层（Windows 实现；其余平台编译期回落 None）。
#[cfg(windows)]
fn detect_git_bash() -> Option<std::path::PathBuf> {
    super::platform::detect_git_bash()
}

/// Git Bash 探测：非 Windows 无此概念，capabilities 恒报 None。
#[cfg(not(windows))]
fn detect_git_bash() -> Option<std::path::PathBuf> {
    None
}

/// 启动终端。工作目录固定为活动仓库，模式只接受 `lazygit` / `shell`。
pub fn open(
    state: &Arc<AppState>,
    app: &AppHandle,
    mode: &str,
    cols: u16,
    rows: u16,
    channel: Channel<TerminalEvent>,
) -> Result<u64> {
    // 打开瞬间捕获仓库 id 与路径；后续 spawn 不再持有注册表的 Arc 条目。
    let (repo_id, repo) = {
        let entry = state.active_entry()?;
        (entry.id, entry.session.read.path().to_path_buf())
    };
    let settings = state.settings()?;

    let mut lazygit_dir: Option<PathBuf> = None;
    let (program, args) = match mode {
        "lazygit" => {
            let path = resolve_lazygit(&settings).ok_or_else(|| {
                UserVisibleError::new(
                    ErrorCode::ExternalToolFailed,
                    "未找到 LazyGit，可在设置中填写可执行文件路径",
                )
                .with_key("errors.terminalLazygitNotFound")
            })?;
            lazygit_dir = path.parent().map(std::path::Path::to_path_buf);
            (path.to_string_lossy().into_owned(), Vec::<String>::new())
        }
        "shell" => {
            // 平台差异（PowerShell 的 System32 绝对路径与 UTF-8 参数、Unix
            // 登录 Shell 选择、Windows 的 Git Bash 启动器）收敛在 platform 层，
            // 这里只按设置选启动器并消费解析结果。快照式读取：已运行会话
            // 不受设置变更影响，下次启动生效。
            let profile = super::platform::ShellProfile::from_stored(&settings.shell_profile);
            let shell = super::platform::resolve_shell(profile)?;
            (shell.path.to_string_lossy().into_owned(), shell.args)
        }
        other => {
            return Err(UserVisibleError::new(
                ErrorCode::InvalidArgument,
                format!("不支持的终端模式：{other}"),
            )
            .with_key("errors.terminalModeUnsupported")
            .with_arg("mode", other))
        }
    };

    let pair = native_pty_system()
        .openpty(size(cols, rows))
        .map_err(|e| internal("创建伪终端失败", e).with_key("errors.terminalPtyCreateFailed"))?;
    let mut command = CommandBuilder::new(program);
    command.cwd(&repo);
    for arg in args {
        command.arg(arg);
    }
    if mode == "lazygit" {
        if let Some(path) = enriched_terminal_path(lazygit_dir.as_deref()) {
            command.env("PATH", path);
        }
    }
    command.env("TERM", "xterm-256color");
    command.env("COLORTERM", "truecolor");
    command.env_remove("ELECTRON_RUN_AS_NODE");

    let child = pair
        .slave
        .spawn_command(command)
        .map_err(|e| start_error(mode, e))?;
    drop(pair.slave);
    let mut reader = pair
        .master
        .try_clone_reader()
        .map_err(|e| internal("读取终端输出失败", e).with_key("errors.terminalReadFailed"))?;
    let writer = pair
        .master
        .take_writer()
        .map_err(|e| internal("打开终端输入失败", e).with_key("errors.terminalInputOpenFailed"))?;
    let master = pair.master;

    let child = Arc::new(Mutex::new(child));
    let id = state.terminals.insert(Session {
        repo_id,
        writer: Mutex::new(writer),
        master: Mutex::new(master),
        child: Arc::clone(&child),
    });
    logging::info(&format!(
        "启动终端 {id}（{mode}，仓库 {repo_id}，{}）",
        repo.display()
    ));

    let app = app.clone();
    let repo_label = repo.to_string_lossy().into_owned();
    let reader_channel = channel.clone();
    std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        loop {
            match reader.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    if reader_channel
                        .send(TerminalEvent::Data {
                            data: BASE64.encode(&buf[..n]),
                        })
                        .is_err()
                    {
                        break;
                    }
                }
                Err(_) => break,
            }
        }
    });

    // ConPTY 在子进程退出后不保证立即给 reader 返回 EOF，退出码必须独立轮询。
    let waiter_state = Arc::downgrade(state);
    let waiter_child = Arc::clone(&child);
    std::thread::spawn(move || {
        let code = loop {
            match waiter_child.lock() {
                Ok(mut child) => match child.try_wait() {
                    Ok(Some(status)) => break status.exit_code() as i32,
                    Ok(None) => {}
                    Err(_) => break -1,
                },
                Err(_) => break -1,
            }
            std::thread::sleep(std::time::Duration::from_millis(80));
        };
        let _ = channel.send(TerminalEvent::Exit { code });
        logging::info(&format!("终端 {id} 已退出（代码 {code}）"));

        let Some(state) = waiter_state.upgrade() else {
            return;
        };
        // 进程已结束；移除会话会释放 PTY 并解除 reader 阻塞。
        state.terminals.close(id);
        // 终端可能改动了所属仓库；即使监听关闭、标签不在前台，也让前端做一次刷新。
        if let Ok(generation) = state.with_entry(Some(repo_id), |entry| {
            entry.session.read.current_generation()
        }) {
            state.record_generation_for(repo_id, Some(RefreshReason::Watch), generation);
            let _ = app.emit(
                EVENT_REPOSITORY_CHANGED,
                RepositoryChangedDto {
                    repo_id,
                    path: repo_label,
                    generation,
                    workspace_only: false,
                },
            );
        }
    });

    Ok(id)
}

pub fn write(state: &AppState, id: u64, data: &str) -> Result<()> {
    let bytes = BASE64.decode(data).map_err(|e| {
        UserVisibleError::new(ErrorCode::InvalidArgument, "终端输入格式无效")
            .with_key("errors.terminalInputInvalid")
            .with_detail(e.to_string())
    })?;
    state.terminals.with_writer(id, |writer| {
        writer.write_all(&bytes)?;
        writer.flush()
    });
    Ok(())
}

pub fn resize(state: &AppState, id: u64, cols: u16, rows: u16) -> Result<()> {
    state.terminals.resize(id, cols, rows)
}

pub fn close(state: &AppState, id: u64) {
    state.terminals.close(id);
}

fn size(cols: u16, rows: u16) -> PtySize {
    PtySize {
        rows: rows.clamp(1, 500),
        cols: cols.clamp(1, 1000),
        pixel_width: 0,
        pixel_height: 0,
    }
}

fn start_error(mode: &str, err: impl std::fmt::Display) -> UserVisibleError {
    let (message, key) = if mode == "lazygit" {
        (
            "启动 LazyGit 失败，请检查安装与路径配置",
            "errors.terminalStartLazygitFailed",
        )
    } else {
        ("启动 Shell 失败", "errors.terminalStartShellFailed")
    };
    UserVisibleError::new(ErrorCode::ExternalToolFailed, message)
        .with_key(key)
        .with_detail(err.to_string())
}

fn internal(message: &str, err: impl std::fmt::Display) -> UserVisibleError {
    UserVisibleError::new(ErrorCode::Internal, message).with_detail(err.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn configured_missing_path_is_rejected_without_path_fallback() {
        let settings = SettingsDto {
            lazygit_path: Some("C:/definitely/missing/lazygit.exe".to_owned()),
            ..Default::default()
        };
        assert!(resolve_lazygit(&settings).is_none());
    }

    #[test]
    fn configured_existing_file_is_used() {
        let dir = tempfile::tempdir().expect("创建临时目录失败");
        let exe = dir.path().join("lazygit.exe");
        std::fs::write(&exe, b"fake").expect("写入假可执行文件失败");
        let settings = SettingsDto {
            lazygit_path: Some(exe.to_string_lossy().into_owned()),
            ..Default::default()
        };
        assert_eq!(resolve_lazygit(&settings), Some(exe));
    }

    #[test]
    fn blank_path_falls_back_to_path_lookup() {
        let settings = SettingsDto {
            lazygit_path: Some("   ".to_owned()),
            ..Default::default()
        };
        // 只要求不把空白当作路径；本机是否安装 LazyGit 不影响该断言。
        let resolved = resolve_lazygit(&settings);
        assert!(resolved.is_none() || resolved.as_deref() != Some(std::path::Path::new("   ")));
    }

    #[test]
    fn resolve_lazygit_in_dirs_finds_unix_binary_in_fallback_dir() {
        let first = tempfile::tempdir().expect("创建首个临时目录失败");
        let second = tempfile::tempdir().expect("创建回退临时目录失败");
        let expected = second.path().join("lazygit");
        std::fs::write(&expected, b"fake").expect("写入假 lazygit 失败");

        let resolved = resolve_lazygit_in_dirs(
            &[first.path().to_path_buf(), second.path().to_path_buf()],
            &["lazygit.exe", "lazygit"],
        );
        assert_eq!(resolved, Some(expected));
    }

    #[test]
    fn resolve_lazygit_in_dirs_matches_custom_bare_command_name() {
        let dir = tempfile::tempdir().expect("创建临时目录失败");
        let expected = dir.path().join("lazygit-custom");
        std::fs::write(&expected, b"fake").expect("写入假 lazygit 失败");

        let resolved = resolve_lazygit_in_dirs(&[dir.path().to_path_buf()], &["lazygit-custom"]);
        assert_eq!(resolved, Some(expected));
    }

    #[test]

    fn path_lookup_skips_relative_entries_and_dot() {
        let absolute = if cfg!(windows) {
            r"C:\Tools"
        } else {
            "/usr/tools"
        };
        let raw = std::env::join_paths([".", "relative", absolute]).expect("构造 PATH 值");
        let dirs = super::super::platform::absolute_path_entries(&raw);
        assert_eq!(dirs, vec![PathBuf::from(absolute)]);
    }

    #[test]
    fn repo_index_groups_sessions_by_repo_and_forgets_them() {
        let mut index = RepoIndex::default();
        index.insert(1, 10);
        index.insert(2, 20);
        index.insert(3, 10);

        let mut taken = index.take_repo(10);
        taken.sort();
        assert_eq!(taken, vec![1, 3]);
        // 已回收的记账不会重复取出，其他仓库不受影响。
        assert!(index.take_repo(10).is_empty());
        assert_eq!(index.remove(2), Some(20));
        assert_eq!(index.remove(2), None);

        index.insert(4, 30);
        index.clear();
        assert_eq!(index.remove(4), None);
    }
}
