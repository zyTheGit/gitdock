import type { ResolvedTheme, UiScheme } from "../../shared/theme";

/** Shiki 高亮主题标识：方案 × 解析后的深浅，共 6 组，按 A/B/C 风格单独校色。 */
export type SyntaxTheme =
  | "a-light"
  | "a-dark"
  | "b-light"
  | "b-dark"
  | "c-light"
  | "c-dark";

/** 每个 SyntaxTheme 对应的 Shiki 内置主题名。 */
export const SYNTAX_THEME_NAMES: Record<SyntaxTheme, string> = {
  "a-light": "github-light",
  "a-dark": "github-dark",
  "b-light": "catppuccin-latte",
  "b-dark": "nord",
  "c-light": "vitesse-light",
  "c-dark": "vitesse-black",
};

/**
 * 由界面风格与解析后的主题得出 Shiki 主题标识。
 * A 沿用 GitHub 配色；B 晨纸浅色用暖调 Catppuccin Latte、深色用蓝灰 Nord；
 * C 指挥舱用 Vitesse 黑白高对比配色，与荧光黄绿强调色搭配。
 */
export function syntaxThemeFor(scheme: UiScheme, theme: ResolvedTheme): SyntaxTheme {
  return `${scheme}-${theme}`;
}
