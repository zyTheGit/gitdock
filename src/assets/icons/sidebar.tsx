import type { IconSpec } from "./types";

/**
 * 左侧引用栏（展开态）：左栏实心填充，右栏箭头朝左表示点击可收起。
 */
export const sidebar = {
  viewBox: "0 0 24 24",
  strokeWidth: 1.7,
  children: (
    <>
      <rect x="3.75" y="4.75" width="16.5" height="14.5" rx="2.25" />
      <path d="M9.25 4.75v14.5" />
      <path
        d="M6 4.75h3.25v14.5H6A2.25 2.25 0 0 1 3.75 17V7.25A2.25 2.25 0 0 1 6 4.75Z"
        fill="currentColor"
        stroke="none"
      />
      <path d="M16.2 9.5 13.7 12l2.5 2.5" />
    </>
  ),
} satisfies IconSpec;
