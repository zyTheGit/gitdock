//! 冲突三方合并结果保存到工作区（ADR-0048 §2.3）。
//!
//! 独立方法 `GitWriteModule::save_conflict_resolution`：写锁互斥 + Gate（路径 / 实时冲突
//! 状态 / 32 MiB 上限 / `version_token` 乐观锁）+ 同目录临时文件原子替换。
//! 绝不自动 `git add`、绝不自动 continue / abort。

use std::collections::BTreeMap;
use std::io::Write;
use std::path::Path;

use git_core::{
    compute_conflict_version_token, ConflictSaveRequestDto, Result, WriteOutcomeDto, WriteStatus,
};

use crate::conflict::gate::path_issue;
use crate::GitWriteModule;

/// 保存结果文本的后端硬上限：32 MiB（ADR-0048 §2.3）。
pub(crate) const MAX_SAVE_BYTES: usize = 32 * 1024 * 1024;

enum WorktreeSnapshot {
    Present(Vec<u8>),
    Absent,
    UnsafeOrUnreadable,
}

impl GitWriteModule {
    /// 保存冲突合并结果到工作区（不自动 stage；成功后索引仍处于冲突状态）。
    pub fn save_conflict_resolution(
        &self,
        request: &ConflictSaveRequestDto,
    ) -> Result<WriteOutcomeDto> {
        let Some(_guard) = self.write_lock.try_lock() else {
            return Ok(rejected(
                "errors.conflictSaveBusy",
                "已有写操作正在进行，请稍后再保存",
                &request.path,
            ));
        };

        // Gate 2：非 bare + 路径形态安全 + 实时仍处于冲突清单。
        let path = request.path.as_str();
        if self.is_bare()? || path_issue(path).is_some() {
            return Ok(rejected(
                "errors.conflictSavePathInvalid",
                "路径非法或目标仓库为 bare 仓库，拒绝保存冲突结果",
                path,
            ));
        }
        let detail = self.status_detail()?;
        if !detail.summary.conflicted_files.iter().any(|p| p == path) {
            return Ok(rejected(
                "errors.conflictSavePathInvalid",
                format!("{path} 当前不是冲突文件，请刷新后重试"),
                path,
            ));
        }

        // Gate 3：内容字节大小硬上限。
        if request.content.len() > MAX_SAVE_BYTES {
            return Ok(rejected(
                "errors.conflictSaveTooLarge",
                "结果文本超出大小上限（32 MiB），拒绝保存",
                path,
            ));
        }

        // Gate 4：重算乐观锁 token（未合并索引 stage 1/2/3 + 工作区当前字节）。
        if request.version_token.is_empty() {
            return Ok(rejected_version(path));
        }
        let stages_output = self.run_readonly(&["ls-files", "--stage", "-z", "--", path])?;
        if !stages_output.status.success() {
            return Ok(rejected_version(path));
        }
        let stages = parse_ls_files_stages(&stages_output.stdout, path);
        let canonical_root =
            std::fs::canonicalize(&self.root).unwrap_or_else(|_| self.root.clone());
        let target = canonical_root.join(path);
        let worktree = match read_worktree_snapshot(&target, &canonical_root) {
            WorktreeSnapshot::Present(bytes) => Some(bytes),
            WorktreeSnapshot::Absent => None,
            WorktreeSnapshot::UnsafeOrUnreadable => return Ok(rejected_version(path)),
        };
        let current_token = compute_conflict_version_token(&stages, worktree.as_deref());
        if current_token != request.version_token {
            return Ok(rejected_version(path));
        }

        // Gate 5：同目录临时文件写入 + fsync + 原子 rename 覆盖目标。
        let Some(parent) = target.parent() else {
            return Ok(rejected_write_failed(path));
        };
        if std::fs::create_dir_all(parent).is_err() {
            return Ok(rejected_write_failed(path));
        }
        let Ok(canonical_parent) = std::fs::canonicalize(parent) else {
            return Ok(rejected_write_failed(path));
        };
        if !canonical_parent.starts_with(&canonical_root) {
            return Ok(rejected_write_failed(path));
        }
        let file_name = target
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("conflict");
        let tmp_path = canonical_parent.join(temp_file_name(file_name));
        // rename 目标限定在已验证的 canonical_parent 下：即使目标原是符号链接也只替换链接本身。
        let final_target = canonical_parent.join(file_name);

        if write_tmp_file(&tmp_path, request.content.as_bytes()).is_err() {
            let _ = std::fs::remove_file(&tmp_path);
            return Ok(rejected_write_failed(path));
        }
        if std::fs::rename(&tmp_path, &final_target).is_err() {
            let _ = std::fs::remove_file(&tmp_path);
            return Ok(rejected_write_failed(path));
        }

        let conflict_files = self
            .status_detail()
            .map(|detail| detail.summary.conflicted_files)
            .unwrap_or_default();
        Ok(WriteOutcomeDto {
            status: WriteStatus::Succeeded,
            key: Some("errors.saveConflictResolutionDone".into()),
            args: path_args(path),
            message: format!("已保存到工作区（尚未标记已解决）：{path}"),
            exit_code: Some(0),
            stderr: None,
            conflict_files,
            interruption: self.inspect_interruption().ok(),
            generation: None,
            head_oid: self.head_oid().ok(),
        })
    }
}

/// 解析 `git ls-files --stage -z -- <path>` 输出为 `(stage, oid_hex, mode)`。
/// 仅保留 stage 1/2/3（stage 0 表示已合入，交由冲突清单 Gate 拦截）；跳过非本路径与畸形记录。
pub(crate) fn parse_ls_files_stages(stdout: &[u8], expected_path: &str) -> Vec<(u8, String, u32)> {
    let mut stages = Vec::new();
    for record in stdout.split(|byte| *byte == 0).filter(|r| !r.is_empty()) {
        let Some(tab) = record.iter().position(|byte| *byte == b'\t') else {
            continue;
        };
        let path_bytes = &record[tab + 1..];
        if path_bytes != expected_path.as_bytes() {
            continue;
        }
        let Ok(header) = std::str::from_utf8(&record[..tab]) else {
            continue;
        };
        let mut parts = header.split_whitespace();
        let (Some(mode_str), Some(oid), Some(stage_str)) =
            (parts.next(), parts.next(), parts.next())
        else {
            continue;
        };
        if parts.next().is_some() {
            continue;
        }
        if oid.len() < 40 || !oid.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            continue;
        }
        let Ok(stage) = stage_str.parse::<u8>() else {
            continue;
        };
        if !(1..=3).contains(&stage) {
            continue;
        }
        let Ok(mode) = u32::from_str_radix(mode_str, 8) else {
            continue;
        };
        stages.push((stage, oid.to_owned(), mode));
    }
    stages
}

/// 同目录临时文件名：`.{file_name}.gitdock-merge-{pid}.tmp`（ADR-0048 §2.3）。
pub(crate) fn temp_file_name(file_name: &str) -> String {
    let name = if file_name.is_empty() {
        "conflict"
    } else {
        file_name
    };
    format!(".{name}.gitdock-merge-{}.tmp", std::process::id())
}

fn write_tmp_file(tmp_path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let mut file = std::fs::File::create(tmp_path)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    Ok(())
}

fn read_worktree_snapshot(target: &Path, canonical_root: &Path) -> WorktreeSnapshot {
    match std::fs::symlink_metadata(target) {
        Ok(meta) if meta.is_dir() => return WorktreeSnapshot::UnsafeOrUnreadable,
        Ok(_) => {}
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
            return WorktreeSnapshot::Absent;
        }
        Err(_) => return WorktreeSnapshot::UnsafeOrUnreadable,
    }
    let Ok(canonical) = std::fs::canonicalize(target) else {
        return WorktreeSnapshot::UnsafeOrUnreadable;
    };
    if !canonical.starts_with(canonical_root) {
        return WorktreeSnapshot::UnsafeOrUnreadable;
    }
    match std::fs::read(&canonical) {
        Ok(bytes) => WorktreeSnapshot::Present(bytes),
        Err(_) => WorktreeSnapshot::UnsafeOrUnreadable,
    }
}

fn rejected(key: &str, message: impl Into<String>, path: &str) -> WriteOutcomeDto {
    WriteOutcomeDto {
        status: WriteStatus::Rejected,
        message: message.into(),
        key: Some(key.to_owned()),
        args: path_args(path),
        exit_code: None,
        stderr: None,
        conflict_files: Vec::new(),
        interruption: None,
        generation: None,
        head_oid: None,
    }
}

fn rejected_version(path: &str) -> WriteOutcomeDto {
    rejected(
        "errors.conflictSaveVersionMismatch",
        "文件已被外部修改或冲突状态已变化，已停止覆盖，请重新载入",
        path,
    )
}

fn rejected_write_failed(path: &str) -> WriteOutcomeDto {
    rejected(
        "errors.conflictSaveWriteFailed",
        format!("写入工作区文件失败，原文件未被部分覆盖：{path}"),
        path,
    )
}

fn path_args(path: &str) -> Option<BTreeMap<String, String>> {
    Some(BTreeMap::from([("path".to_owned(), path.to_owned())]))
}
