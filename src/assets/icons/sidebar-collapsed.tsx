import type { IconSpec } from "./types";

/**
 * 左侧引用栏（收起态）：左栏留空，右栏箭头朝右表示点击可展开。
 */
export const sidebarCollapsed = {
  viewBox: "0 0 24 24",
  strokeWidth: 1.7,
  children: (
    <>
      <rect x="3.75" y="4.75" width="16.5" height="14.5" rx="2.25" />
      <path d="M9.25 4.75v14.5" />
      <path d="M13.8 9.5 16.3 12l-2.5 2.5" />
    </>
  ),
} satisfies IconSpec;
