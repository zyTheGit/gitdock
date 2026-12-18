import type { IconSpec } from "./types";

/** 品牌标记：设计定稿 I.dock（16×16 等比映射到 24×24 统一规格）。 */
export const dock = {
  viewBox: "0 0 24 24",
  strokeWidth: 1.7,
  children: (
    <>
      <circle cx="12" cy="5.7" r="2.85" />
      <path d="M12 8.55v9.15M6.6 14.4 12 18.15l5.4-3.75" />
    </>
  ),
} satisfies IconSpec;
