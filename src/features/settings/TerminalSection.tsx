import { useEffect, useRef } from "react";
import { useI18n } from "../../i18n";
import { SettingsCard } from "./SettingsCard";
import { SettingsRow } from "./SettingsRow";

interface TerminalSectionProps {
  active: boolean;
  autoFocusLazygit?: boolean;
  lazygitPath: string;
  onLazygitPathChange: (value: string) => void;
  onBrowse: () => Promise<void>;
}

export function TerminalSection({
  active,
  autoFocusLazygit = false,
  lazygitPath,
  onLazygitPathChange,
  onBrowse,
}: TerminalSectionProps) {
  const { t } = useI18n();
  const lazygitInputRef = useRef<HTMLInputElement>(null);
  const didAutoFocusRef = useRef(false);

  useEffect(() => {
    if (!active || !autoFocusLazygit || didAutoFocusRef.current) {
      return;
    }
    didAutoFocusRef.current = true;
    const frame = requestAnimationFrame(() => {
      const input = lazygitInputRef.current;
      if (!input) {
        return;
      }
      input.scrollIntoView({ block: "nearest" });
      input.focus();
      input.select();
    });
    return () => cancelAnimationFrame(frame);
  }, [active, autoFocusLazygit]);

  return (
    <section id="settings-terminal" className="set-panel" hidden={!active}>
      <SettingsCard title={t("settings.terminalCardTitle")}>
        <SettingsRow title={t("settings.terminalLazygitLabel")} description={t("settings.terminalHint")}>
          <span className="path-field">
            <input
              ref={lazygitInputRef}
              className="sinput mono"
              value={lazygitPath}
              placeholder={t("settings.terminalLazygitPlaceholder")}
              aria-label={t("settings.terminalLazygitLabel")}
              onChange={(event) => onLazygitPathChange(event.target.value)}
            />
            <button type="button" className="btn-sm" onClick={() => void onBrowse()}>
              {t("settings.browse")}
            </button>
          </span>
        </SettingsRow>
      </SettingsCard>
      <p className="snote">{t("settings.terminalNote")}</p>
    </section>
  );
}
