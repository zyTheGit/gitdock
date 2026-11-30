//! macOS 专属路径与 Homebrew 目录探测（只读文件系统与 shell 配置静态解析，不启动进程）。

use std::path::{Path, PathBuf};

#[derive(Default)]
pub(super) struct ShellConfigPaths {
    pub path_dirs: Vec<PathBuf>,
    pub homebrew_prefixes: Vec<PathBuf>,
}

fn push_unique_path(list: &mut Vec<PathBuf>, path: PathBuf) {
    if !list.iter().any(|item| item == &path) {
        list.push(path);
    }
}

#[cfg(target_os = "macos")]
fn push_if_abs_dir(list: &mut Vec<PathBuf>, candidate: PathBuf) {
    if candidate.is_absolute() && candidate.is_dir() {
        push_unique_path(list, candidate);
    }
}

fn strip_wrapping_quotes(raw: &str) -> &str {
    let trimmed = raw.trim();
    if trimmed.len() >= 2
        && ((trimmed.starts_with('"') && trimmed.ends_with('"'))
            || (trimmed.starts_with('\'') && trimmed.ends_with('\'')))
    {
        &trimmed[1..trimmed.len() - 1]
    } else {
        trimmed
    }
}

fn expand_unix_home(raw: &str, home: Option<&str>) -> Option<PathBuf> {
    let cleaned = strip_wrapping_quotes(raw).trim();
    if cleaned.is_empty() || cleaned.contains('`') {
        return None;
    }
    let expanded = if cleaned == "~" || cleaned == "$HOME" || cleaned == "${HOME}" {
        home?.to_owned()
    } else if let Some(rest) = cleaned.strip_prefix("~/") {
        format!("{}/{rest}", home?.trim_end_matches('/'))
    } else if let Some(rest) = cleaned.strip_prefix("$HOME/") {
        format!("{}/{rest}", home?.trim_end_matches('/'))
    } else if let Some(rest) = cleaned.strip_prefix("${HOME}/") {
        format!("{}/{rest}", home?.trim_end_matches('/'))
    } else {
        cleaned.to_owned()
    };
    if !expanded.starts_with('/') || expanded.contains('$') {
        return None;
    }
    Some(PathBuf::from(expanded))
}

fn add_homebrew_prefix(out: &mut ShellConfigPaths, prefix: PathBuf) {
    let bin = prefix.join("bin");
    let sbin = prefix.join("sbin");
    push_unique_path(&mut out.homebrew_prefixes, prefix);
    push_unique_path(&mut out.path_dirs, bin);
    push_unique_path(&mut out.path_dirs, sbin);
}

fn extract_brew_shellenv_prefix(line: &str, home: Option<&str>) -> Option<PathBuf> {
    let normalized = line
        .replace("$(", " ")
        .replace(['"', '\'', ')', ';', '|'], " ");
    let tokens: Vec<&str> = normalized.split_whitespace().collect();
    for pair in tokens.windows(2) {
        if pair[1] == "shellenv" && (pair[0] == "brew" || pair[0].ends_with("/brew")) {
            let brew_path = expand_unix_home(pair[0], home)?;
            let bin_dir = brew_path.parent()?;
            if bin_dir.file_name().and_then(|name| name.to_str()) == Some("bin") {
                return bin_dir.parent().map(Path::to_path_buf);
            }
        }
    }
    None
}

fn push_unix_path_segments(raw: &str, home: Option<&str>, out: &mut Vec<PathBuf>) {
    let unwrapped = strip_wrapping_quotes(raw.trim_end_matches(';'));
    for part in unwrapped.split(':') {
        let token = strip_wrapping_quotes(part.trim_end_matches(';')).trim();
        if token.is_empty()
            || token.starts_with('-')
            || matches!(
                token,
                "$PATH" | "${PATH}" | "$path" | "${path}" | "$fish_user_paths"
            )
        {
            continue;
        }
        if let Some(dir) = expand_unix_home(token, home) {
            push_unique_path(out, dir);
        }
    }
}

fn extract_assigned_value<'a>(trimmed: &'a str, name: &str) -> Option<&'a str> {
    let rest = trimmed
        .strip_prefix("export ")
        .or_else(|| trimmed.strip_prefix("typeset -x "))
        .or_else(|| trimmed.strip_prefix("declare -x "))
        .unwrap_or(trimmed)
        .trim_start();
    rest.strip_prefix(&format!("{name}="))
}

pub(super) fn parse_shell_config_paths(content: &str, home: Option<&str>) -> ShellConfigPaths {
    let mut out = ShellConfigPaths::default();
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }

        if let Some(prefix) = extract_brew_shellenv_prefix(trimmed, home) {
            add_homebrew_prefix(&mut out, prefix);
        }

        if let Some(value) = extract_assigned_value(trimmed, "HOMEBREW_PREFIX") {
            let first = value.split_whitespace().next().unwrap_or(value);
            if let Some(prefix) = expand_unix_home(first, home) {
                add_homebrew_prefix(&mut out, prefix);
            }
            continue;
        }

        if let Some(value) = extract_assigned_value(trimmed, "PATH") {
            push_unix_path_segments(value, home, &mut out.path_dirs);
            continue;
        }

        let space_tokens: Option<Vec<&str>> = if let Some(rest) = trimmed
            .strip_prefix("path+=(")
            .or_else(|| trimmed.strip_prefix("path=("))
        {
            let inner = rest.strip_suffix(')').unwrap_or(rest);
            Some(inner.split_whitespace().collect())
        } else if let Some(rest) = trimmed.strip_prefix("fish_add_path ") {
            Some(rest.split_whitespace().collect())
        } else if let Some(rest) = trimmed.strip_prefix("set ") {
            let tokens: Vec<&str> = rest.split_whitespace().collect();
            if tokens.iter().any(|t| *t == "-q" || *t == "--query") {
                None
            } else if let Some(pos) = tokens.iter().position(|t| *t == "HOMEBREW_PREFIX") {
                if let Some(prefix) = tokens.get(pos + 1).and_then(|v| expand_unix_home(v, home)) {
                    add_homebrew_prefix(&mut out, prefix);
                }
                None
            } else {
                tokens
                    .iter()
                    .position(|t| *t == "PATH")
                    .map(|pos| tokens[pos + 1..].to_vec())
            }
        } else {
            None
        };
        if let Some(tokens) = space_tokens {
            for token in tokens {
                push_unix_path_segments(token, home, &mut out.path_dirs);
            }
        }
    }
    out
}

fn parse_version_key(name: &str) -> Vec<u64> {
    name.split(|c: char| !c.is_ascii_digit())
        .filter(|part| !part.is_empty())
        .filter_map(|part| part.parse::<u64>().ok())
        .collect()
}

/// 收集 Homebrew 前缀下的工具目录：`<prefix>/bin`、`<prefix>/opt/<tool>/bin`、
/// `<prefix>/Cellar/<tool>/<最新版本号>/bin`。
pub(super) fn collect_homebrew_tool_dirs(prefixes: &[PathBuf], tool_name: &str) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    for prefix in prefixes {
        let bin = prefix.join("bin");
        if bin.is_dir() {
            push_unique_path(&mut dirs, bin);
        }
        let opt_bin = prefix.join("opt").join(tool_name).join("bin");
        if opt_bin.is_dir() {
            push_unique_path(&mut dirs, opt_bin);
        }
        let cellar_dir = prefix.join("Cellar").join(tool_name);
        if let Ok(entries) = std::fs::read_dir(&cellar_dir) {
            let mut versions: Vec<(Vec<u64>, String, PathBuf)> = entries
                .flatten()
                .filter_map(|entry| {
                    let version_name = entry.file_name().to_string_lossy().into_owned();
                    let bin_dir = entry.path().join("bin");
                    bin_dir
                        .is_dir()
                        .then(|| (parse_version_key(&version_name), version_name, bin_dir))
                })
                .collect();
            versions.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.cmp(&a.1)));
            for (_, _, bin_dir) in versions {
                push_unique_path(&mut dirs, bin_dir);
            }
        }
    }
    dirs
}

#[cfg(target_os = "macos")]
const MAX_SHELL_RC_BYTES: u64 = 256 * 1024;

#[cfg(target_os = "macos")]
fn read_shell_rc_paths() -> ShellConfigPaths {
    let mut combined = ShellConfigPaths::default();
    let home_os = std::env::var_os("HOME");
    let home_str = home_os
        .as_deref()
        .and_then(|value| value.to_str())
        .map(str::to_owned);
    let mut rc_files: Vec<PathBuf> = Vec::new();
    if let Some(home) = home_os.as_deref().map(PathBuf::from) {
        for rel in [
            ".zprofile",
            ".zshrc",
            ".zshenv",
            ".bash_profile",
            ".bashrc",
            ".profile",
            ".config/fish/config.fish",
        ] {
            push_unique_path(&mut rc_files, home.join(rel));
        }
    }
    if let Some(zdotdir) = std::env::var_os("ZDOTDIR").map(PathBuf::from) {
        if zdotdir.is_absolute() {
            for name in [".zprofile", ".zshrc", ".zshenv"] {
                push_unique_path(&mut rc_files, zdotdir.join(name));
            }
        }
    }
    for file in rc_files {
        let Ok(meta) = std::fs::metadata(&file) else {
            continue;
        };
        if !meta.is_file() || meta.len() > MAX_SHELL_RC_BYTES {
            continue;
        }
        let Ok(content) = std::fs::read_to_string(&file) else {
            continue;
        };
        let parsed = parse_shell_config_paths(&content, home_str.as_deref());
        for prefix in parsed.homebrew_prefixes {
            push_unique_path(&mut combined.homebrew_prefixes, prefix);
        }
        for dir in parsed.path_dirs {
            push_unique_path(&mut combined.path_dirs, dir);
        }
    }
    combined
}

#[cfg(target_os = "macos")]
fn macos_homebrew_prefixes(rc: &ShellConfigPaths) -> Vec<PathBuf> {
    let mut prefixes = Vec::new();
    if let Some(raw) = std::env::var_os("HOMEBREW_PREFIX") {
        push_if_abs_dir(&mut prefixes, PathBuf::from(raw));
    }
    for prefix in &rc.homebrew_prefixes {
        push_if_abs_dir(&mut prefixes, prefix.clone());
    }
    for dir in ["/opt/homebrew", "/usr/local", "/opt/brew"] {
        push_if_abs_dir(&mut prefixes, PathBuf::from(dir));
    }
    if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
        for rel in [
            "homebrew",
            ".homebrew",
            "opt/homebrew",
            ".brew",
            ".linuxbrew",
        ] {
            push_if_abs_dir(&mut prefixes, home.join(rel));
        }
    }
    prefixes
}

#[cfg(target_os = "macos")]
fn read_path_lines(file: &Path, out: &mut Vec<PathBuf>) {
    let Ok(content) = std::fs::read_to_string(file) else {
        return;
    };
    for line in content.lines() {
        let trimmed = line.trim();
        if !trimmed.is_empty() && !trimmed.starts_with('#') {
            push_if_abs_dir(out, PathBuf::from(trimmed));
        }
    }
}

#[cfg(target_os = "macos")]
pub(super) fn common_path_dirs() -> Vec<PathBuf> {
    let rc = read_shell_rc_paths();
    let prefixes = macos_homebrew_prefixes(&rc);
    let mut extras = Vec::new();

    for prefix in &prefixes {
        push_if_abs_dir(&mut extras, prefix.join("bin"));
        push_if_abs_dir(&mut extras, prefix.join("sbin"));
    }
    for dir in [
        "/opt/local/bin",
        "/opt/local/sbin",
        "/sw/bin",
        "/run/current-system/sw/bin",
        "/nix/var/nix/profiles/default/bin",
    ] {
        push_if_abs_dir(&mut extras, PathBuf::from(dir));
    }
    if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
        for rel in [
            ".local/bin",
            ".cargo/bin",
            "go/bin",
            "bin",
            ".nix-profile/bin",
            ".asdf/shims",
            ".local/share/mise/shims",
            ".volta/bin",
            ".pixi/bin",
            ".pkgx/bin",
            ".proto/shims",
        ] {
            push_if_abs_dir(&mut extras, home.join(rel));
        }
    }
    if let Some(gobin) = std::env::var_os("GOBIN") {
        push_if_abs_dir(&mut extras, PathBuf::from(gobin));
    }
    if let Some(gopath) = std::env::var_os("GOPATH") {
        for root in std::env::split_paths(&gopath) {
            push_if_abs_dir(&mut extras, root.join("bin"));
        }
    }
    read_path_lines(Path::new("/etc/paths"), &mut extras);
    if let Ok(entries) = std::fs::read_dir("/etc/paths.d") {
        let mut files: Vec<PathBuf> = entries
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| path.is_file())
            .collect();
        files.sort();
        for file in files {
            read_path_lines(&file, &mut extras);
        }
    }
    for dir in rc.path_dirs {
        push_if_abs_dir(&mut extras, dir);
    }
    extras
}

#[cfg(target_os = "macos")]
pub(super) fn tool_extra_dirs(tool_name: &str) -> Vec<PathBuf> {
    let rc = read_shell_rc_paths();
    let prefixes = macos_homebrew_prefixes(&rc);
    collect_homebrew_tool_dirs(&prefixes, tool_name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_shell_config_paths_extracts_brew_shellenv_and_exports() {
        let rc = r#"
# Homebrew
eval "$(/opt/homebrew/bin/brew shellenv)"
eval "$(~/homebrew/bin/brew shellenv)"
export HOMEBREW_PREFIX="/custom/brew"
export PATH="$HOME/.local/bin:/custom/tools/bin:$PATH"
path+=(/opt/extra/bin)
fish_add_path ~/.cargo/bin
set -gx PATH /fish/bin $PATH
"#;
        let parsed = parse_shell_config_paths(rc, Some("/Users/alice"));
        for prefix in ["/opt/homebrew", "/Users/alice/homebrew", "/custom/brew"] {
            assert!(parsed.homebrew_prefixes.contains(&PathBuf::from(prefix)));
        }
        for dir in [
            "/Users/alice/.local/bin",
            "/custom/tools/bin",
            "/opt/extra/bin",
            "/Users/alice/.cargo/bin",
            "/fish/bin",
        ] {
            assert!(parsed.path_dirs.contains(&PathBuf::from(dir)));
        }
    }

    #[test]
    fn collect_homebrew_tool_dirs_finds_bin_opt_and_latest_cellar_version() {
        let temp = tempfile::TempDir::new().expect("创建临时目录失败");
        let prefix = temp.path().join("homebrew");
        let opt_bin = prefix.join("opt/lazygit/bin");
        let old_cellar = prefix.join("Cellar/lazygit/0.9.0/bin");
        let new_cellar = prefix.join("Cellar/lazygit/0.44.1/bin");
        for dir in [&opt_bin, &old_cellar, &new_cellar] {
            std::fs::create_dir_all(dir).unwrap();
        }

        let dirs = collect_homebrew_tool_dirs(&[prefix], "lazygit");
        assert_eq!(dirs, vec![opt_bin, new_cellar, old_cellar]);
    }
}
