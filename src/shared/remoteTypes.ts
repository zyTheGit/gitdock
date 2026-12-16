// 远程配置 DTO 镜像（ADR-0041）：与 Rust `RemoteDto` 字段一一对应。
// 从 types.ts re-export，调用方仍从 shared/types 导入。

/** 一个已配置的 remote；`fetch_url` / `push_url` 缺失表示该项未单独配置。 */
export interface RemoteDto {
  name: string;
  fetch_url?: string;
  push_url?: string;
}
