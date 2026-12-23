//! 冲突文件内容解码、二进制探测、冲突类别判定与工作区只读读取。

use std::path::Path;

use git_core::{ConflictContentDto, ConflictKind};

use super::ConflictStages;

const MODE_TYPE_MASK: u32 = 0o170000;
const MODE_REGULAR: u32 = 0o100000;
const LARGE_BLOB_BYTES: usize = 1024 * 1024;
const PROBE_BYTES: usize = 8192;

fn is_utf16_bom(data: &[u8]) -> bool {
    data.starts_with(&[0xFF, 0xFE]) || data.starts_with(&[0xFE, 0xFF])
}

/// 完整 blob 二进制判断：UTF-16 BOM 优先视为文本，其余含 NUL 或非 UTF-8 判为二进制。
fn is_binary_bytes(data: &[u8]) -> bool {
    if is_utf16_bom(data) {
        return false;
    }
    data.contains(&0) || std::str::from_utf8(data).is_err()
}

/// 列表二进制探测：大 blob 只探测前 8 KiB，小 blob 探测完整内容；截断处半字符不算二进制。
fn stage_is_binary(data: &[u8]) -> bool {
    if data.len() < LARGE_BLOB_BYTES {
        return is_binary_bytes(data);
    }
    let probe = &data[..PROBE_BYTES];
    if is_utf16_bom(probe) {
        return false;
    }
    if probe.contains(&0) {
        return true;
    }
    std::str::from_utf8(probe).is_err_and(|err| err.error_len().is_some())
}

/// 普通文件 `0o100644` 与可执行 `0o100755` 归为同一普通文件类型。
fn mode_type(mode: u32) -> u32 {
    let base = mode & MODE_TYPE_MASK;
    if base == MODE_REGULAR {
        MODE_REGULAR
    } else {
        base
    }
}

/// 按 `conflict.rs` 模块注释所列优先级判定冲突类型。
pub(super) fn classify_kind(
    stages: &ConflictStages,
    base: Option<&[u8]>,
    ours: Option<&[u8]>,
    theirs: Option<&[u8]>,
) -> ConflictKind {
    if stages.entries().any(|(_, e)| e.is_gitlink()) {
        return ConflictKind::Other;
    }
    let binary = [base, ours, theirs]
        .into_iter()
        .flatten()
        .any(stage_is_binary);
    if binary {
        return ConflictKind::Binary;
    }
    if stages.base.is_none() && stages.ours.is_some() && stages.theirs.is_some() {
        return ConflictKind::AddAdd;
    }
    if stages.base.is_some() && (stages.ours.is_some() != stages.theirs.is_some()) {
        return ConflictKind::DeleteModify;
    }
    let mut types: Vec<u32> = stages.entries().map(|(_, e)| mode_type(e.mode)).collect();
    types.sort_unstable();
    types.dedup();
    if types.len() > 1 {
        return ConflictKind::TypeChange;
    }
    if stages.all_three() && types.first() == Some(&MODE_REGULAR) {
        return ConflictKind::Text;
    }
    ConflictKind::Other
}

/// 检测换行风格：同时含 CRLF 与裸 LF 为 mixed，仅 CRLF 为 crlf，其余（含无换行）为 lf。
pub(super) fn detect_line_ending(text: &str) -> &'static str {
    let bytes = text.as_bytes();
    let mut crlf = false;
    let mut bare_lf = false;
    for (index, byte) in bytes.iter().enumerate() {
        if *byte == b'\n' {
            if index > 0 && bytes[index - 1] == b'\r' {
                crlf = true;
            } else {
                bare_lf = true;
            }
        }
    }
    match (crlf, bare_lf) {
        (true, true) => "mixed",
        (true, false) => "crlf",
        _ => "lf",
    }
}

fn decode_utf16(units_bytes: &[u8], little_endian: bool) -> String {
    let (pairs, _) = units_bytes.as_chunks::<2>();
    let units: Vec<u16> = pairs
        .iter()
        .map(|pair| {
            if little_endian {
                u16::from_le_bytes([pair[0], pair[1]])
            } else {
                u16::from_be_bytes([pair[0], pair[1]])
            }
        })
        .collect();
    String::from_utf16(&units).unwrap_or_else(|_| String::from_utf16_lossy(&units))
}

/// 阶段字节或工作区字节 → `ConflictContentDto`；二进制不回传乱码文本。
pub(super) fn to_content(data: &[u8]) -> ConflictContentDto {
    let size_bytes = data.len() as u64;
    if data.is_empty() {
        return ConflictContentDto {
            text: String::new(),
            encoding: "utf-8".to_owned(),
            line_ending: "lf".to_owned(),
            size_bytes: 0,
            lossless_utf8: true,
        };
    }
    if data.starts_with(&[0xFF, 0xFE]) || data.starts_with(&[0xFE, 0xFF]) {
        let little = data[0] == 0xFF;
        let text = decode_utf16(&data[2..], little);
        let line_ending = detect_line_ending(&text);
        return ConflictContentDto {
            text,
            encoding: if little { "utf-16le" } else { "utf-16be" }.to_owned(),
            line_ending: line_ending.to_owned(),
            size_bytes,
            lossless_utf8: false,
        };
    }
    if data.contains(&0) {
        return binary_content(size_bytes);
    }
    let body = data.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(data);
    match std::str::from_utf8(body) {
        Ok(text) => {
            let line_ending = detect_line_ending(text);
            ConflictContentDto {
                text: text.to_owned(),
                encoding: "utf-8".to_owned(),
                line_ending: line_ending.to_owned(),
                size_bytes,
                lossless_utf8: line_ending != "mixed",
            }
        }
        Err(_) => binary_content(size_bytes),
    }
}

fn binary_content(size_bytes: u64) -> ConflictContentDto {
    ConflictContentDto {
        text: String::new(),
        encoding: "binary".to_owned(),
        line_ending: "lf".to_owned(),
        size_bytes,
        lossless_utf8: false,
    }
}

/// 只读工作区文件：拒绝越出仓库根（含符号链接指向仓库外）的路径，文件不存在返回 None。
pub(super) fn read_worktree_bytes(worktree_root: &Path, rel_path: &str) -> Option<Vec<u8>> {
    let canonical_root = std::fs::canonicalize(worktree_root).ok()?;
    let full_path = worktree_root.join(rel_path);
    let canonical_target = std::fs::canonicalize(&full_path).ok()?;
    if !canonical_target.starts_with(&canonical_root) {
        return None;
    }
    if !std::fs::metadata(&canonical_target).ok()?.is_file() {
        return None;
    }
    std::fs::read(&canonical_target).ok()
}
