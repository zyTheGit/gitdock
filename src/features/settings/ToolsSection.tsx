import { Icon } from "../../assets/icons";
import { useI18n } from "../../i18n";
import type { ExternalToolConfig } from "../../shared/types";

interface ToolsSectionProps {
  active: boolean;
  tools: ExternalToolConfig[];
  defaultTool: string | null;
  onUpdate: (index: number, patch: Partial<ExternalToolConfig>) => void;
  onRemove: (index: number) => void;
  onAdd: () => void;
  onBrowse: (index: number) => Promise<void>;
  onSetDefault: (name: string) => void;
}

/** 外部对比工具只保存名称、可执行文件与参数模板；后端按参数数组调用，不经 shell。 */
export function ToolsSection({
  active,
  tools,
  defaultTool,
  onUpdate,
  onRemove,
  onAdd,
  onBrowse,
  onSetDefault,
}: ToolsSectionProps) {
  const { t } = useI18n();
  return (
    <section id="settings-tools" className="set-panel" hidden={!active}>
      <p className="snote">
        {t("settings.toolsHintTemplateHead")}
        <code>$LOCAL</code> / <code>$REMOTE</code>
        {t("settings.toolsHintTemplateTail")}
        {t("settings.toolsHintDirVars")}
        {t("settings.toolsHintDetect")}
      </p>
      <p className="snote">
        {t("settings.toolsHintExampleHead")}
        <code>--diff $LOCAL $REMOTE</code>
        {t("settings.toolsHintExampleMid")}
        <code>$LOCAL $REMOTE</code>
        {t("settings.toolsHintExampleTail")}
      </p>
      {tools.length === 0 && <p className="snote">{t("settings.toolsEmpty")}</p>}
      <div className="tool-cards">
        {tools.map((tool, index) => {
          const isDefault = defaultTool === tool.name && tool.name !== "";
          return (
            <div className="tool-card" key={index}>
              <div className="tool-h">
                <span className={`tool-dot${isDefault ? "" : " off"}`} aria-hidden="true" />
                <b>{tool.name.trim() || t("settings.toolsUnnamed")}</b>
                {isDefault && <span className="tool-def">{t("settings.toolsDefaultBadge")}</span>}
                <span className="tool-grow" />
                <button
                  type="button"
                  className="link-danger"
                  onClick={() => onRemove(index)}
                >
                  {t("settings.toolsRemove")}
                </button>
              </div>
              <div className="tool-grid">
                <label className="tfield">
                  <span className="tfield-cap">{t("settings.toolsNameLabel")}</span>
                  <input
                    className="sinput"
                    value={tool.name}
                    placeholder={t("settings.toolsNamePlaceholder")}
                    aria-label={t("settings.toolsNameLabel")}
                    onChange={(event) => onUpdate(index, { name: event.target.value })}
                  />
                </label>
                <label className="tfield">
                  <span className="tfield-cap">{t("settings.toolsArgsTemplateLabel")}</span>
                  <input
                    className="sinput mono"
                    value={tool.args_template}
                    aria-label={t("settings.toolsArgsTemplateLabel")}
                    onChange={(event) => onUpdate(index, { args_template: event.target.value })}
                  />
                </label>
                <div className="tfield tfield-wide">
                  <label className="tfield-cap" htmlFor={`settings-tool-exec-${index}`}>
                    {t("settings.toolsExecutableLabel")}
                  </label>
                  <span className="path-field">
                    <input
                      id={`settings-tool-exec-${index}`}
                      className="sinput mono"
                      value={tool.executable}
                      placeholder={t("settings.toolsExecutablePlaceholder")}
                      onChange={(event) => onUpdate(index, { executable: event.target.value })}
                    />
                    <button type="button" className="btn-sm" onClick={() => void onBrowse(index)}>
                      {t("settings.browse")}
                    </button>
                  </span>
                </div>
              </div>
              <div className="tool-f">
                <label className="check">
                  <input
                    type="radio"
                    name="default-tool"
                    checked={isDefault}
                    disabled={!tool.name.trim()}
                    onChange={() => onSetDefault(tool.name)}
                  />
                  <span>{t("settings.toolsSetDefault")}</span>
                </label>
              </div>
            </div>
          );
        })}
      </div>
      <button type="button" className="add-tool" onClick={onAdd}>
        <Icon name="plus" />
        {t("settings.toolsAdd")}
      </button>
    </section>
  );
}
