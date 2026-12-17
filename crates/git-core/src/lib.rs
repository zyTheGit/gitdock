//! 领域模型、DTO 与跨模块契约。
//!
//! 本 crate 不了解 gix 或仓库文件布局，只定义稳定的数据形状、不变量、
//! 各层共用的子进程启动与统一执行 seam（`process`）、中断态探测内核（`interruption`）
//! 与 diff 降级阈值/文案（`diff_limit`）。

pub mod cursor;
pub mod diff_limit;
pub mod dto;
pub mod error;
pub mod image;
pub mod interruption;
pub mod language;
pub mod oid;
pub mod process;

pub use cursor::{decode_cursor, encode_cursor, encode_cursor_with_path, CursorData};
pub use diff_limit::{
    apply_patch_limit, binary_note, encoding_fallback_note, too_large_note, truncated_note,
    MAX_DIFF_BYTES, MAX_PATCH_LINES,
};
pub use dto::*;
pub use error::{ErrorCode, Result, UserVisibleError};
pub use image::{image_data_uri, image_kind, image_media_type};
pub use interruption::{
    detect_kinds, interruption_dto, is_marker, kind_names, sequencer_action, terminal_hint, MARKERS,
};
pub use language::language_for;
pub use oid::{ObjectFormat, Oid, OidError};
pub use process::recorder::{
    run_git_output, run_git_output_quiet, run_git_with_stdin, set_recorder, CommandLogEntry,
    CommandRecorder,
};
pub use process::{git_command, hide_console, lossy_text};
