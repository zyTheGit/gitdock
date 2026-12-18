import type { ITheme } from "@xterm/xterm";
import type { ResolvedTheme } from "../../shared/theme";

/** 读取 CSS 自定义属性；缺省时读当前文档根节点（可注入以便测试）。 */
export type TokenReader = (name: string, fallback: string) => string;

/** 深色 ANSI 基色：黑/白与亮黑/亮白沿用 xterm 默认值，与深色背景匹配。 */
const DARK_ANSI: ITheme = {
  black: "#000000",
  red: "#cd3131",
  green: "#0dbc79",
  yellow: "#e5e510",
  blue: "#2472c8",
  magenta: "#bc3fbc",
  cyan: "#11a8cd",
  white: "#e5e5e5",
  brightBlack: "#666666",
  brightRed: "#f14c4c",
  brightGreen: "#23d18b",
  brightYellow: "#f5f543",
  brightBlue: "#3b8eea",
  brightMagenta: "#d670d6",
  brightCyan: "#29b8db",
  brightWhite: "#e5e5e5",
};

/** 浅色 ANSI 基色：亮色系在白底上不可读，改用深色系（参考 VS Code 浅色终端）。 */
const LIGHT_ANSI: ITheme = {
  black: "#000000",
  red: "#cd3131",
  green: "#107c10",
  yellow: "#949800",
  blue: "#0451a5",
  magenta: "#bc05bc",
  cyan: "#0598bc",
  white: "#555555",
  brightBlack: "#666666",
  brightRed: "#cd3131",
  brightGreen: "#14ce14",
  brightYellow: "#b5ba00",
  brightBlue: "#0451a5",
  brightMagenta: "#bc05bc",
  brightCyan: "#0598bc",
  brightWhite: "#a5a5a5",
};

const DARK_BACKGROUND = "#111318";
const LIGHT_BACKGROUND = "#ffffff";
const DARK_FOREGROUND = "#e6e9ef";
const LIGHT_FOREGROUND = "#1d2129";

/**
 * 方案感知的 ANSI 调色板：红/绿/黄取语义令牌（--del/--add/--warn），
 * 蓝/品红/青取泳道令牌（--lane-1/4/6），随 A/B/C 风格与深浅主题同步变化；
 * 黑/白、亮黑/亮白保留深/浅基色。令牌缺失时回退到基色，保证离屏/首帧可用。
 */
export function buildAnsiPalette(theme: ResolvedTheme, read: TokenReader): ITheme {
  const base = theme === "dark" ? DARK_ANSI : LIGHT_ANSI;
  const pick = (name: string, fallback: string | undefined) => read(name, fallback ?? "");
  return {
    ...base,
    red: pick("--del", base.red),
    brightRed: pick("--del", base.brightRed),
    green: pick("--add", base.green),
    brightGreen: pick("--add", base.brightGreen),
    yellow: pick("--warn", base.yellow),
    brightYellow: pick("--warn", base.brightYellow),
    blue: pick("--lane-1", base.blue),
    brightBlue: pick("--lane-1", base.brightBlue),
    magenta: pick("--lane-4", base.magenta),
    brightMagenta: pick("--lane-4", base.brightMagenta),
    cyan: pick("--lane-6", base.cyan),
    brightCyan: pick("--lane-6", base.brightCyan),
  };
}

function token(name: string, fallback: string): string {
  const value = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value === "" ? fallback : value;
}

/**
 * 由当前主题与方案令牌构建 xterm 配色：背景/前景/选区与底部面板保持同一套 CSS 令牌，
 * ANSI 调色板由 buildAnsiPalette 按方案令牌取值。主题或方案切换后重新构建并写回
 * term.options.theme 即可实时生效。
 */
export function buildTerminalTheme(theme: ResolvedTheme, read: TokenReader = token): ITheme {
  const dark = theme === "dark";
  const background = read("--terminal-bg", dark ? DARK_BACKGROUND : LIGHT_BACKGROUND);
  const foreground = read("--text", dark ? DARK_FOREGROUND : LIGHT_FOREGROUND);
  return {
    background,
    foreground,
    cursor: foreground,
    cursorAccent: background,
    selectionBackground: read("--diff-selection-bg", dark ? "#35507a" : "#cfe0ff"),
    selectionForeground: read("--diff-selection-text", dark ? "#ffffff" : LIGHT_FOREGROUND),
    ...buildAnsiPalette(theme, read),
  };
}
