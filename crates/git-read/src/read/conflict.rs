//! 未合并索引三方冲突只读读取（ADR-0048）。
//!
//! 输入来自索引 stage 1（base）/ 2（ours）/ 3（theirs）blob，而非解析冲突标记。
//! `kind` 判定优先级（从高到低）：
//! 1. 任一阶段 gitlink（mode `0o160000`）→ `Other`（子模块冲突走外部处理）；
//! 2. 任一阶段为二进制（含 NUL 且非 UTF-16 BOM，或非 UTF-8 且无 UTF-16 BOM）→ `Binary`；
//! 3. `base` 缺失且 `ours`、`theirs` 均存在 → `AddAdd`；
//! 4. `base` 存在且 `ours`、`theirs` 恰缺一 → `DeleteModify`；
//! 5. 存在阶段间 mode 类型不一致（普通文件 `0o100xxx` 与 symlink `0o120000` 等混合）→ `TypeChange`；
//! 6. `base`、`ours`、`theirs` 三者均存在的普通文件文本 → `Text`；
//! 7. 其余（symlink 文本冲突、异常单侧形态等）→ `Other`。

mod content;

use std::collections::BTreeMap;
use std::path::{Component, Path};

use content::{classify_kind, read_worktree_bytes, to_content};

use git_core::{
    compute_conflict_version_token, ConflictFileDto, ConflictFileSummaryDto, ConflictSessionDto,
    ErrorCode, InterruptionKind, Result, UserVisibleError,
};

use super::{gix_error, GitReadModule};

/// 单阶段 blob 内联读取硬上限：8 MiB。
pub(super) const MAX_STAGE_BYTES: usize = 8 * 1024 * 1024;

#[derive(Debug, Clone, Copy)]
pub(super) struct StageEntry {
    pub oid: gix::ObjectId,
    pub mode: u32,
}

impl StageEntry {
    pub fn is_gitlink(&self) -> bool {
        self.mode & 0o170000 == 0o160000
    }
}

#[derive(Debug, Default, Clone, Copy)]
pub(super) struct ConflictStages {
    pub base: Option<StageEntry>,
    pub ours: Option<StageEntry>,
    pub theirs: Option<StageEntry>,
}

impl ConflictStages {
    pub fn entries(&self) -> impl Iterator<Item = (u8, StageEntry)> + '_ {
        [(1, self.base), (2, self.ours), (3, self.theirs)]
            .into_iter()
            .filter_map(|(stage, entry)| entry.map(|e| (stage, e)))
    }

    pub fn all_three(&self) -> bool {
        self.base.is_some() && self.ours.is_some() && self.theirs.is_some()
    }
}

impl GitReadModule {
    /// 读取当前未合并冲突列表（按 path 字典序）与中断上下文。
    pub fn list_conflicts(&self) -> Result<ConflictSessionDto> {
        let repo = self.repo()?;
        let (ours_ref, theirs_ref) = session_refs(&repo, self.git_dir());
        let mut kinds = git_core::interruption::detect_kinds(self.git_dir());
        kinds.retain(|kind| *kind != InterruptionKind::IndexLock);

        let mut files = Vec::new();
        if repo.index_path().exists() {
            let index = repo.open_index().map_err(gix_error)?;
            for (path, stages) in collect_conflict_stages(&index) {
                let base_bytes = stage_blob_probe(&repo, stages.base)?;
                let ours_bytes = stage_blob_probe(&repo, stages.ours)?;
                let theirs_bytes = stage_blob_probe(&repo, stages.theirs)?;
                let kind = classify_kind(
                    &stages,
                    base_bytes.as_deref(),
                    ours_bytes.as_deref(),
                    theirs_bytes.as_deref(),
                );
                let stage_size = base_bytes
                    .as_ref()
                    .or(ours_bytes.as_ref())
                    .or(theirs_bytes.as_ref())
                    .map(|b| b.len() as u64)
                    .unwrap_or(0);
                let size_bytes = std::fs::metadata(self.path().join(&path))
                    .ok()
                    .filter(|meta| meta.is_file())
                    .map(|meta| meta.len())
                    .unwrap_or(stage_size);
                files.push(ConflictFileSummaryDto {
                    path,
                    kind,
                    stage_base: stages.base.is_some(),
                    stage_ours: stages.ours.is_some(),
                    stage_theirs: stages.theirs.is_some(),
                    size_bytes,
                });
            }
        }
        Ok(ConflictSessionDto {
            generation: 0,
            kinds,
            ours_ref,
            theirs_ref,
            files,
        })
    }

    /// 读取单个冲突文件的三方与工作区内容；`path` 必须属于当前未合并冲突集合。
    pub fn read_conflict_file(&self, path: &str) -> Result<ConflictFileDto> {
        let repo = self.repo()?;
        let stages_map = if repo.index_path().exists() {
            let index = repo.open_index().map_err(gix_error)?;
            collect_conflict_stages(&index)
        } else {
            BTreeMap::new()
        };
        if !is_safe_rel_path(path) {
            return Err(conflict_path_error(path));
        }
        let stages = stages_map
            .get(path)
            .copied()
            .ok_or_else(|| conflict_path_error(path))?;

        let base_blob = read_stage_blob_checked(&repo, stages.base, path)?;
        let ours_blob = read_stage_blob_checked(&repo, stages.ours, path)?;
        let theirs_blob = read_stage_blob_checked(&repo, stages.theirs, path)?;
        let kind = classify_kind(
            &stages,
            base_blob.as_deref(),
            ours_blob.as_deref(),
            theirs_blob.as_deref(),
        );

        let worktree_bytes = read_worktree_bytes(self.path(), path);
        let stage_tokens: Vec<(u8, String, u32)> = stages
            .entries()
            .map(|(stage, e)| (stage, e.oid.to_string(), e.mode))
            .collect();
        let version_token =
            compute_conflict_version_token(&stage_tokens, worktree_bytes.as_deref());

        Ok(ConflictFileDto {
            path: path.to_owned(),
            kind,
            base: base_blob.map(|b| to_content(&b)),
            ours: ours_blob.map(|b| to_content(&b)),
            theirs: theirs_blob.map(|b| to_content(&b)),
            worktree: worktree_bytes.map(|b| to_content(&b)),
            version_token,
        })
    }
}

fn conflict_path_error(path: &str) -> UserVisibleError {
    UserVisibleError::new(ErrorCode::InvalidArgument, "路径不在当前冲突列表中")
        .with_key("errors.conflictPathNotFound")
        .with_arg("path", path.to_owned())
}

/// 路径安全校验：非空相对路径、无 `\`/`..`/盘符/控制字符，首段非 `.git`。
pub(super) fn is_safe_rel_path(path: &str) -> bool {
    if path.is_empty() || path.contains('\\') || path.contains(':') || path.starts_with('/') {
        return false;
    }
    if path.chars().any(char::is_control) {
        return false;
    }
    let parsed = Path::new(path);
    if parsed.is_absolute()
        || parsed
            .components()
            .any(|component| !matches!(component, Component::Normal(_)))
    {
        return false;
    }
    match path.split('/').next() {
        Some(seg) => !seg.eq_ignore_ascii_case(".git"),
        None => false,
    }
}

fn collect_conflict_stages(index: &gix::index::File) -> BTreeMap<String, ConflictStages> {
    let mut map: BTreeMap<String, ConflictStages> = BTreeMap::new();
    for entry in index.entries() {
        let stage = entry.stage_raw();
        if !(1..=3).contains(&stage) {
            continue;
        }
        let path = String::from_utf8_lossy(entry.path(index).as_ref()).into_owned();
        let item = StageEntry {
            oid: entry.id,
            mode: entry.mode.bits(),
        };
        let stages = map.entry(path).or_default();
        match stage {
            1 => stages.base = Some(item),
            2 => stages.ours = Some(item),
            _ => stages.theirs = Some(item),
        }
    }
    map
}

/// gitlink 无 blob 对象，调用方需先用 `is_gitlink()` 过滤；此处读取完整 blob 字节。
fn read_blob_data(repo: &gix::Repository, entry: StageEntry) -> Result<Vec<u8>> {
    let mut blob = repo.find_blob(entry.oid).map_err(gix_error)?;
    Ok(std::mem::take(&mut blob.data))
}

fn stage_blob_probe(repo: &gix::Repository, entry: Option<StageEntry>) -> Result<Option<Vec<u8>>> {
    match entry {
        Some(e) if !e.is_gitlink() => read_blob_data(repo, e).map(Some),
        _ => Ok(None),
    }
}

fn read_stage_blob_checked(
    repo: &gix::Repository,
    entry: Option<StageEntry>,
    path: &str,
) -> Result<Option<Vec<u8>>> {
    let Some(data) = stage_blob_probe(repo, entry)? else {
        return Ok(None);
    };
    if data.len() > MAX_STAGE_BYTES {
        return Err(
            UserVisibleError::new(ErrorCode::FileNotFound, "冲突文件过大，不支持内嵌读取")
                .with_key("errors.conflictFileTooLarge")
                .with_arg("path", path.to_owned()),
        );
    }
    Ok(Some(data))
}

fn short_branch_name(full_name: &str) -> Option<String> {
    let short = full_name.strip_prefix("refs/heads/").unwrap_or(full_name);
    (!short.is_empty() && short != "HEAD").then(|| short.to_owned())
}

fn oid_file_prefix(git_dir: &Path, rel: &str) -> Option<String> {
    let text = std::fs::read_to_string(git_dir.join(rel)).ok()?;
    let first = text.lines().next()?.trim();
    if first.len() >= 7 && first.chars().all(|c| c.is_ascii_hexdigit()) {
        Some(first.chars().take(7).collect())
    } else {
        None
    }
}

fn session_refs(repo: &gix::Repository, git_dir: &Path) -> (Option<String>, Option<String>) {
    let ours_ref = repo
        .head_name()
        .ok()
        .flatten()
        .map(|name| crate::util::lossy(name.as_bstr()))
        .and_then(|name| short_branch_name(&name))
        .or_else(|| {
            std::fs::read_to_string(git_dir.join("rebase-merge").join("head-name"))
                .ok()
                .map(|text| text.trim().to_owned())
                .and_then(|name| short_branch_name(&name))
        })
        .or_else(|| oid_file_prefix(git_dir, "rebase-merge/onto"));
    let theirs_ref = oid_file_prefix(git_dir, "MERGE_HEAD")
        .or_else(|| oid_file_prefix(git_dir, "CHERRY_PICK_HEAD"))
        .or_else(|| oid_file_prefix(git_dir, "rebase-merge/stopped-sha"));
    (ours_ref, theirs_ref)
}
