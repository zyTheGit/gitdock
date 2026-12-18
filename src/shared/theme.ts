import { useEffect, useState, useSyncExternalStore } from "react";

export type ResolvedTheme = "light" | "dark";
export type ThemePreference = "system" | "light" | "dark";
export type UiScheme = "a" | "b" | "c";

const THEME_KEY = "gitdock.theme";
const SCHEME_KEY = "gitdock.uiScheme";
const SCHEMES: readonly UiScheme[] = ["a", "b", "c"];

function darkQuery(): MediaQueryList | null {
  return typeof window === "undefined" || typeof window.matchMedia !== "function"
    ? null
    : window.matchMedia("(prefers-color-scheme: dark)");
}

function readStorage(key: string): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (typeof localStorage === "undefined") return;
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // 存储不可用时仅保留 DOM 上的即时生效，不影响界面切换。
  }
}

function rootElement(): HTMLElement | null {
  return typeof document === "undefined" ? null : document.documentElement;
}

function normalizeScheme(value: string | null | undefined): UiScheme {
  return value === "a" || value === "b" || value === "c" ? value : "a";
}

/** 当前主题偏好：system（跟随系统）/ light / dark。 */
export function getThemePreference(): ThemePreference {
  const saved = readStorage(THEME_KEY);
  return saved === "light" || saved === "dark" ? saved : "system";
}

/** 设置主题偏好：system 时移除本地存储与 data-theme，light/dark 时同步两者。 */
export function setThemePreference(pref: ThemePreference): void {
  const root = rootElement();
  if (pref === "system") {
    writeStorage(THEME_KEY, null);
    if (root) delete root.dataset.theme;
    return;
  }
  writeStorage(THEME_KEY, pref);
  if (root) root.dataset.theme = pref;
}

/** 当前界面风格（A/B/C）；非法或缺失回落 A。 */
export function getUiScheme(): UiScheme {
  return normalizeScheme(readStorage(SCHEME_KEY));
}

/** 设置界面风格：同步 localStorage 与根节点 data-ui-scheme，非法值回落 A。 */
export function setUiScheme(scheme: UiScheme): void {
  const next = SCHEMES.includes(scheme) ? scheme : "a";
  writeStorage(SCHEME_KEY, next);
  const root = rootElement();
  if (root) root.dataset.uiScheme = next;
}

function currentScheme(): UiScheme {
  const root = rootElement();
  const attr = root?.dataset.uiScheme;
  if (attr === "a" || attr === "b" || attr === "c") return attr;
  return getUiScheme();
}

function uiSchemeSnapshot(): UiScheme {
  return currentScheme();
}

function subscribeUiScheme(onChange: () => void): () => void {
  const root = rootElement();
  if (!root || typeof MutationObserver === "undefined") return () => undefined;
  const observer = new MutationObserver(onChange);
  observer.observe(root, { attributes: true, attributeFilter: ["data-ui-scheme"] });
  return () => observer.disconnect();
}

/** 订阅界面风格变化（供设置页/组件读取当前 A/B/C）。 */
export function useUiScheme(): UiScheme {
  return useSyncExternalStore(subscribeUiScheme, uiSchemeSnapshot, uiSchemeSnapshot);
}

/** 解析当前实际生效的主题：data-theme 覆盖优先，否则跟随系统；无 matchMedia 时 B→light、A/C→dark。 */
export function resolveTheme(): ResolvedTheme {
  const override = rootElement()?.dataset.theme;
  if (override === "light" || override === "dark") {
    return override;
  }
  const query = darkQuery();
  if (query) {
    return query.matches ? "dark" : "light";
  }
  return currentScheme() === "b" ? "light" : "dark";
}

/** 订阅主题变化：data-theme 覆盖、data-ui-scheme 切换与系统外观变化都会触发重渲染。 */
export function useResolvedTheme(): ResolvedTheme {
  const [theme, setTheme] = useState<ResolvedTheme>(resolveTheme);

  useEffect(() => {
    const update = () => setTheme(resolveTheme());
    const query = darkQuery();
    query?.addEventListener("change", update);
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-ui-scheme"],
    });
    update();
    return () => {
      query?.removeEventListener("change", update);
      observer.disconnect();
    };
  }, []);

  return theme;
}
