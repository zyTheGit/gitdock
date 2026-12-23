//! 文件冲突解决三方合并契约（ADR-0048）。
//!
//! 输入来自未合并索引 stage 1（base）/ stage 2（ours）/ stage 3（theirs），
//! 不由前端解析冲突标记。字段命名沿用项目 snake_case serde 默认约定。

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use super::repo::InterruptionKind;

/// 冲突文件的分类；只有 `Text` 进入内嵌三方合并器，其余进入文件级冲突说明页。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ConflictKind {
    Text,
    Binary,
    AddAdd,
    DeleteModify,
    Rename,
    TypeChange,
    Other,
}

/// 单侧/工作区文本内容；非 UTF-8 或混合换行时 `lossless_utf8 = false`，保存前前端需二次确认。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ConflictContentDto {
    pub text: String,
    /// `utf-8` | `utf-16le` | `utf-16be` | `binary`
    pub encoding: String,
    /// `lf` | `crlf` | `mixed`
    pub line_ending: String,
    pub size_bytes: u64,
    pub lossless_utf8: bool,
}

/// 冲突列表中的单文件摘要（不含大文本，适合全量列表返回）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ConflictFileSummaryDto {
    pub path: String,
    pub kind: ConflictKind,
    pub stage_base: bool,
    pub stage_ours: bool,
    pub stage_theirs: bool,
    pub size_bytes: u64,
}

/// 当前中断操作与冲突文件列表；`ours_ref` / `theirs_ref` 为分支名或短 OID（可为空）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ConflictSessionDto {
    pub generation: u64,
    pub kinds: Vec<InterruptionKind>,
    pub ours_ref: Option<String>,
    pub theirs_ref: Option<String>,
    pub files: Vec<ConflictFileSummaryDto>,
}

/// 单文件三方内容；缺失阶段为 `None`（不伪造空文件）。`version_token` 用于保存前乐观并发校验。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ConflictFileDto {
    pub path: String,
    pub kind: ConflictKind,
    pub base: Option<ConflictContentDto>,
    pub ours: Option<ConflictContentDto>,
    pub theirs: Option<ConflictContentDto>,
    pub worktree: Option<ConflictContentDto>,
    pub version_token: String,
}

/// `save_conflict_resolution` 请求：写入单个冲突文件的工作区结果（不自动 stage，ADR-0048）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ConflictSaveRequestDto {
    pub path: String,
    pub content: String,
    pub version_token: String,
}

/// 计算保存乐观锁 `version_token` 的唯一实现（git-read 生成、git-write 复核，纯函数）。
///
/// 输入为未合并索引各阶段 `(stage, oid_hex, mode)` 与工作区文件字节（文件不存在传 `None`）；
/// 任一阶段变化或工作区被外部改写都会产生不同 token。
pub fn compute_conflict_version_token(
    stages: &[(u8, String, u32)],
    worktree_bytes: Option<&[u8]>,
) -> String {
    let mut ordered: Vec<(u8, &str, u32)> = stages
        .iter()
        .map(|(stage, oid, mode)| (*stage, oid.as_str(), *mode))
        .collect();
    ordered.sort_by_key(|(stage, _, _)| *stage);
    let mut hasher = Sha256::new();
    for (stage, oid, mode) in &ordered {
        hasher.update(format!("s{stage}:{mode:o}:{oid}\n").as_bytes());
    }
    match worktree_bytes {
        Some(bytes) => {
            let digest = Sha256::digest(bytes);
            hasher.update(format!("w:{}:", hex_lower(&digest)).as_bytes());
            hasher.update((bytes.len() as u64).to_le_bytes());
        }
        None => {
            hasher.update(b"w:absent\n");
        }
    }
    hex_lower(&hasher.finalize())
}

fn hex_lower(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push_str(&format!("{byte:02x}"));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_token_stable_and_sensitive() {
        let stages = vec![(2, "aaa".into(), 0o100644), (1, "bbb".into(), 0o100644)];
        let reversed = vec![(1, "bbb".into(), 0o100644), (2, "aaa".into(), 0o100644)];
        let t1 = compute_conflict_version_token(&stages, Some(b"hello\n"));
        assert_eq!(
            t1,
            compute_conflict_version_token(&reversed, Some(b"hello\n"))
        );
        assert_eq!(t1.len(), 64);
        assert_ne!(
            t1,
            compute_conflict_version_token(&stages, Some(b"hello!\n"))
        );
        assert_ne!(t1, compute_conflict_version_token(&stages, None));
        assert_ne!(
            t1,
            compute_conflict_version_token(&[(2, "aac".into(), 0o100644)], Some(b"hello\n"))
        );
    }
}
