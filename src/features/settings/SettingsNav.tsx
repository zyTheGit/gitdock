import { useState } from "react";
import { Icon } from "../../assets/icons";
import { useI18n } from "../../i18n";
import { primaryModifierLabel } from "../../shared/platform";
import { SETTINGS_SECTIONS, type SettingsSectionKey } from "./settingsSections";

interface SettingsNavProps {
  active: SettingsSectionKey;
  onChange: (section: SettingsSectionKey) => void;
  /** 「对比工具」计数徽标：当前草稿里的外部工具数量，随增删变化。 */
  toolCount: number;
  /** 顶部「设置 · 版本/平台」元信息；版本信息未就绪时降级为应用名。 */
  meta: string;
}

/**
 * 分区栏：标题与版本元信息 + 分区搜索（V1 只按分区名过滤）+ 7 个分区 + 键位提示。
 * Enter 跳到第一个可见分区；无匹配时显示本地空状态；激活态由 CSS 按 data-ui-scheme 双重编码。
 */
export function SettingsNav({ active, onChange, toolCount, meta }: SettingsNavProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const keyword = query.trim().toLowerCase();
  const labels = SETTINGS_SECTIONS.map((section) => t(section.labelKey));
  const firstVisible = SETTINGS_SECTIONS.find(
    (_, index) => !keyword || labels[index].toLowerCase().includes(keyword),
  );

  return (
    <aside className="set-rail">
      <div className="set-rail-head">
        <b>{t("settings.title")}</b>
        <span>{meta}</span>
      </div>
      <label className="set-search">
        <Icon name="search" className="set-search-icon" />
        <input
          type="text"
          value={query}
          placeholder={t("settings.navSearchPlaceholder")}
          aria-label={t("settings.navSearchAria")}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && firstVisible) {
              event.preventDefault();
              onChange(firstVisible.key);
            }
          }}
        />
      </label>
      <nav className="set-nav" aria-label={t("settings.navAria")}>
        {SETTINGS_SECTIONS.map(({ key, icon }, index) => {
          const label = labels[index];
          const matches = !keyword || label.toLowerCase().includes(keyword);
          return (
            <button
              key={key}
              type="button"
              hidden={!matches}
              className={active === key ? "is-on" : undefined}
              aria-current={active === key ? "page" : undefined}
              onClick={() => onChange(key)}
            >
              <span className="sni">
                <Icon name={icon} className="settings-nav-icon" />
              </span>
              <span className="snl">{label}</span>
              {key === "tools" && <span className="snn">{toolCount}</span>}
            </button>
          );
        })}
      </nav>
      {!firstVisible && (
        <div className="set-nav-empty" role="status">
          {t("settings.navEmpty")}
        </div>
      )}
      <div className="set-rail-foot">
        <span>
          <kbd>{primaryModifierLabel()}</kbd>
          <kbd>,</kbd> {t("settings.railOpenHint")}
        </span>
        <span>
          <kbd>Esc</kbd> {t("settings.railCloseHint")}
        </span>
      </div>
    </aside>
  );
}
