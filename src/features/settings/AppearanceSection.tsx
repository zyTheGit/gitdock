import { useState, type KeyboardEvent } from "react";
import { useI18n, type LanguagePreference } from "../../i18n";
import type settingsZh from "../../i18n/locales/zh-CN/settings";
import { Select } from "../../shared/Select";
import {
  getThemePreference,
  setThemePreference,
  setUiScheme,
  useUiScheme,
  type ThemePreference,
  type UiScheme,
} from "../../shared/theme";
import { SettingsCard } from "./SettingsCard";
import { SettingsRow } from "./SettingsRow";

/** settings 域消息 key（带命名空间前缀）：选项表字段用它收窄，t() 才能编译期校验。 */
type SettingsKey = `settings.${keyof typeof settingsZh}`;

const MIN_SCALE = 0.75;
const MAX_SCALE = 2;

const THEME_OPTIONS: { value: ThemePreference; labelKey: SettingsKey; preview: string }[] = [
  { value: "system", labelKey: "settings.themeOptionSystem", preview: "tp-sys" },
  { value: "light", labelKey: "settings.themeOptionLight", preview: "tp-light" },
  { value: "dark", labelKey: "settings.themeOptionDark", preview: "tp-dark" },
];

const UI_SCHEME_OPTIONS: { value: UiScheme; labelKey: SettingsKey; descKey: SettingsKey }[] = [
  { value: "a", labelKey: "settings.uiSchemeA", descKey: "settings.uiSchemeADesc" },
  { value: "b", labelKey: "settings.uiSchemeB", descKey: "settings.uiSchemeBDesc" },
  { value: "c", labelKey: "settings.uiSchemeC", descKey: "settings.uiSchemeCDesc" },
];

const THEME_VALUES = THEME_OPTIONS.map((option) => option.value);
const SCHEME_VALUES = UI_SCHEME_OPTIONS.map((option) => option.value);

/** radiogroup 的方向键切换：按选项顺序循环、选中并把焦点移到新选项。 */
function handleRadioKeys<T extends string>(
  event: KeyboardEvent<HTMLDivElement>,
  values: readonly T[],
  current: T,
  choose: (next: T) => void,
) {
  const step =
    event.key === "ArrowRight" || event.key === "ArrowDown"
      ? 1
      : event.key === "ArrowLeft" || event.key === "ArrowUp"
        ? -1
        : 0;
  if (step === 0) return;
  event.preventDefault();
  const index = values.indexOf(current);
  const next = values[(index + step + values.length) % values.length];
  choose(next);
  const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]');
  Array.from(buttons).find((button) => button.dataset.value === next)?.focus();
}

interface AppearanceSectionProps {
  active: boolean;
  fontScale: number;
  /** 语言切换即时生效（写 settings.json 独立命令），不走设置草稿的「保存」。 */
  language: LanguagePreference;
  onLanguageChange: (preference: LanguagePreference) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
}

export function AppearanceSection({
  active,
  fontScale,
  language,
  onLanguageChange,
  onZoomIn,
  onZoomOut,
  onResetZoom,
}: AppearanceSectionProps) {
  const { t } = useI18n();
  const [theme, setTheme] = useState<ThemePreference>(getThemePreference);
  const scheme = useUiScheme();

  const chooseTheme = (next: ThemePreference) => {
    setTheme(next);
    setThemePreference(next);
  };
  const chooseScheme = (next: UiScheme) => setUiScheme(next);

  return (
    <section id="settings-appearance" className="set-panel" hidden={!active}>
      <SettingsCard title={t("settings.appearanceCardTheme")}>
        <SettingsRow
          stacked
          title={t("settings.themeLabel")}
          description={t("settings.appearanceHint")}
        >
          <div
            className="theme-pick"
            role="radiogroup"
            aria-label={t("settings.themeLabel")}
            onKeyDown={(event) => handleRadioKeys(event, THEME_VALUES, theme, chooseTheme)}
          >
            {THEME_OPTIONS.map(({ value, labelKey, preview }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={theme === value}
                tabIndex={theme === value ? 0 : -1}
                data-value={value}
                className={`tp${theme === value ? " is-on" : ""}`}
                onClick={() => chooseTheme(value)}
              >
                <span className={`tp-prev ${preview}`} aria-hidden="true">
                  <i />
                  <b />
                  <u />
                </span>
                <span className="tp-name">{t(labelKey)}</span>
              </button>
            ))}
          </div>
        </SettingsRow>
      </SettingsCard>

      <SettingsCard title={t("settings.appearanceCardScheme")}>
        <SettingsRow
          stacked
          title={t("settings.uiSchemeLabel")}
          description={t("settings.uiSchemeHint")}
        >
          <div
            className="scheme-pick"
            role="radiogroup"
            aria-label={t("settings.uiSchemeLabel")}
            onKeyDown={(event) => handleRadioKeys(event, SCHEME_VALUES, scheme, chooseScheme)}
          >
            {UI_SCHEME_OPTIONS.map(({ value, labelKey, descKey }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={scheme === value}
                tabIndex={scheme === value ? 0 : -1}
                data-value={value}
                className={`sp${scheme === value ? " is-on" : ""}`}
                onClick={() => chooseScheme(value)}
              >
                <span className={`sp-prev sp-${value}`} aria-hidden="true">
                  <i className="sp-rail" />
                  <i className="sp-card" />
                  <i className="sp-accent" />
                </span>
                <span className="sp-text">
                  <b>{t(labelKey)}</b>
                  <span>{t(descKey)}</span>
                </span>
              </button>
            ))}
          </div>
        </SettingsRow>
      </SettingsCard>

      <SettingsCard title={t("settings.appearanceCardLocale")}>
        <SettingsRow title={t("language")} description={t("languageHint")}>
          <Select
            className="settings-select"
            value={language}
            aria-label={t("language")}
            options={[
              { value: "system", label: t("languageOptionSystem") },
              { value: "zh-CN", label: t("languageOptionZhCn") },
              { value: "en", label: t("languageOptionEn") },
            ]}
            onChange={(event) => onLanguageChange(event.target.value as LanguagePreference)}
          />
        </SettingsRow>
        <SettingsRow title={t("settings.zoomLabel")} description={t("settings.zoomHint")}>
          <span className="stepper" role="group" aria-label={t("settings.zoomLabel")}>
            <button
              type="button"
              title={t("settings.zoomOut")}
              aria-label={t("settings.zoomOutAria")}
              onClick={onZoomOut}
              disabled={fontScale <= MIN_SCALE}
            >
              −
            </button>
            <button
              type="button"
              className="stepper-val"
              title={t("settings.zoomReset")}
              aria-label={t("settings.zoomCurrent", { n: Math.round(fontScale * 100) })}
              onClick={onResetZoom}
              disabled={fontScale === 1}
            >
              {Math.round(fontScale * 100)}%
            </button>
            <button
              type="button"
              title={t("settings.zoomIn")}
              aria-label={t("settings.zoomInAria")}
              onClick={onZoomIn}
              disabled={fontScale >= MAX_SCALE}
            >
              +
            </button>
          </span>
        </SettingsRow>
      </SettingsCard>
    </section>
  );
}
