/** 文件冲突解决三方合并契约（ADR-0048），字段与 git-core serde snake_case 对齐。 */
import type { InterruptionKind } from "./types";

export type ConflictKind =
  | "text"
  | "binary"
  | "add_add"
  | "delete_modify"
  | "rename"
  | "type_change"
  | "other";

export interface ConflictContentDto {
  text: string;
  /** utf-8 | utf-16le | utf-16be | binary */
  encoding: string;
  /** lf | crlf | mixed */
  line_ending: string;
  size_bytes: number;
  /** false 表示无法保证 UTF-8/LF 无损往返，保存前必须二次确认。 */
  lossless_utf8: boolean;
}

export interface ConflictFileSummaryDto {
  path: string;
  kind: ConflictKind;
  stage_base: boolean;
  stage_ours: boolean;
  stage_theirs: boolean;
  size_bytes: number;
}

export interface ConflictSessionDto {
  generation: number;
  kinds: InterruptionKind[];
  ours_ref?: string | null;
  theirs_ref?: string | null;
  files: ConflictFileSummaryDto[];
}

export interface ConflictFileDto {
  path: string;
  kind: ConflictKind;
  base?: ConflictContentDto | null;
  ours?: ConflictContentDto | null;
  theirs?: ConflictContentDto | null;
  worktree?: ConflictContentDto | null;
  version_token: string;
}

/** save_conflict_resolution 请求：只写工作区，不自动 stage（ADR-0048）。 */
export interface ConflictSaveRequestDto {
  path: string;
  content: string;
  version_token: string;
}
