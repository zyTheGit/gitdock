---
name: gitdock-release
description: >-
  Use this skill when the user asks to cut a GitDock release ("发版"), bump the
  application version, run full release gates across Windows/macOS/Linux,
  create an annotated tag with structured Chinese release notes, and publish to
  GitHub Releases.
---

# GitDock Release Runbook

Follow this sequence strictly whenever cutting a GitDock release from Windows, macOS, or Linux.

## Steps

1. **Inspect Working Tree and Commit History**
   - Run `git status -s` to check for uncommitted changes.
   - If dirty changes exist, ask the user whether to commit/include them before releasing.
   - Review commits since the previous tag (`git log <last-tag>..HEAD --oneline`) to prepare accurate Chinese release notes.

2. **Confirm Target Version**
   - If the user did not specify an exact semantic version (e.g. `0.3.10` vs `0.4.0`), ask for explicit confirmation before running any version bump.

3. **Sync Handover Baseline (Pre-Bump Commit)**
   - Update `docs/05-交接文档.md` (§0.1 header and status table) with the new target version and change summary. Keep GUI checklist items unchecked.
   - Commit pre-release doc/rule updates before bumping versions so the version-bump commit stays clean (only modifying the 5 files managed by `scripts/version.mjs`).

4. **Bump Version, Audit `#[cfg(...)]`, and Run Full Verification Gate**
   - Run `npm run bump -- <ver>` and verify with `git status -s` that only `Cargo.toml`, `Cargo.lock`, `package.json`, `package-lock.json`, and `src-tauri/tauri.conf.json` changed.
   - **Cross-platform `#[cfg(...)]` pre-check (mandatory on all OSes)**:
     - Inspect `git diff <last-tag>..HEAD -- src-tauri/src/` for any platform-gated modules, `pub use`, helpers, or tests (`#[cfg(windows)]`, `#[cfg(target_os = "macos")]`, `#[cfg(all(unix, not(target_os = "macos")))]`, `#[cfg(all(test, ...))]`).
     - Ensure local compilation does not leave `unused_imports` or `dead_code` on the other two CI platforms under `cargo clippy -D warnings`.
   - Run the full 10-step `npm run check` according to the host OS (all 10 checks must exit `0`):
     - **Windows (PowerShell 5.1 / cmd)**:
       - PowerShell 5.1 lacks `&&`; load VS Build Tools MSVC environment via `cmd /c`:
         ```powershell
         cmd /c '"C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\Common7\Tools\VsDevCmd.bat" -arch=amd64 -host_arch=amd64 && npm run check'
         ```
       - If VS Build Tools is installed in a different edition path (e.g. Community/Enterprise), locate `VsDevCmd.bat` first rather than hardcoding blindly.
     - **macOS (zsh / bash)**:
       - Ensure Xcode Command Line Tools (`xcode-select -p`), Node 24 (`fnm`/`nvm`), and Rust `1.85+` are on `PATH`, then run:
         ```bash
         npm run check
         ```
     - **Linux (Ubuntu 22.04+ / Debian bash)**:
       - Ensure system WebKitGTK / OpenSSL dependencies listed in `.github/actions/install-linux-deps/action.yml` (such as `libwebkit2gtk-4.1-dev`, `libssl-dev`, `librsvg2-dev`, etc.) plus Node 24 and Rust `1.85+` are installed, then run:
         ```bash
         npm run check
         ```

5. **Commit Bump & Create Annotated Tag (Preserve Markdown Headings)**
   - Prepare two UTF-8 (no BOM) + LF scratch files (e.g. `<scratch-dir>/commit-v<ver>.md` and `<scratch-dir>/release-v<ver>.md`):
     - `commit-v<ver>.md`: First line `发布：v<ver>`, blank line, then grouped Chinese sections (`## 新增功能` / `## 性能优化` / `## 体验与界面改进` / `## 问题修复` / `## 工程与稳定性` as applicable).
     - `release-v<ver>.md`: Same grouped sections **without** the `发布：v<ver>` title line (since GitHub Release already uses `GitDock v<ver>` as title, and `.github/workflows/release.yml` prepends the tag body ahead of platform notes).
   - Commit the 5 version files:
     ```bash
     git add Cargo.toml Cargo.lock package.json package-lock.json src-tauri/tauri.conf.json
     git commit -F "<scratch-dir>/commit-v<ver>.md"
     ```
   - Create the annotated tag with `--cleanup=verbatim` so Git does **not** strip `#` / `##` Markdown headings:
     ```bash
     git tag -a --cleanup=verbatim v<ver> -F "<scratch-dir>/release-v<ver>.md"
     ```
   - Verify the tag body still retains its Markdown headings:
     ```bash
     git tag -l v<ver> -n30
     ```

6. **Push & Verify GitHub Actions Release Trigger**
   - Push `main` and `v<ver>` separately (avoid shell-specific `&&` assumptions in PowerShell 5.1):
     ```bash
     git push origin main
     git push origin v<ver>
     ```
   - **Do NOT** run `gh release create` locally before CI finishes building all 3 platform installers; otherwise `releases/latest` exposes a release without assets and breaks in-app update downloads.
   - Confirm `.github/workflows/release.yml` triggered and report both the Actions run URL and target Release URL (`https://github.com/zyTheGit/gitdock/releases/tag/v<ver>`):
     ```bash
     gh run list --workflow=release.yml --limit 3
     ```
   - Once CI finishes, inspect `gh release view v<ver>` if you need to confirm or revise notes via `gh release edit`.

## OS / Shell Differences & Pitfalls

- **Windows Sandbox**: `git` write operations (`add` / `commit` / `tag` / `push`), `gh` CLI (`APPDATA` config access), and `npm run check` (`fixture-gen` local `git clone file://` tests) are blocked inside the Windows sandbox; run those commands unsandboxed (`BypassSandbox: true`).
- **Line Endings**: Preserve existing file line endings when editing repo files (`.github/workflows/release.yml`, `AGENTS.md`, and `docs/*.md` currently use CRLF on Windows). Keep newly created scratch message files and skill/new docs as UTF-8 (no BOM) + LF.
- **macOS / Linux Case Sensitivity & Signing**: Linux/macOS filesystems (Linux always, macOS optionally) are case-sensitive—verify exact casing of file paths and `.png`/`.ts` imports. macOS `.dmg` builds in CI are currently unsigned/unnotarized (`docs/adr/0040` & `release.yml`), while Linux targets `.deb`.
