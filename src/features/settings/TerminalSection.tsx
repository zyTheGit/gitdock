import { useEffect, useRef } from "react";
import { useI18n } from "../../i18n";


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
    <section id="settings-terminal" hidden={!active}>
      <h3>{t("settings.terminalTitle")}</h3>
      <p className="muted settings-hint">{t("settings.terminalHint")}</p>
      <label className="settings-field">
        <span className="settings-field-label">{t("settings.terminalLazygitLabel")}</span>
        <span className="tool-path">
          <input
            ref={lazygitInputRef}
            value={lazygitPath}
            placeholder={t("settings.terminalLazygitPlaceholder")}
            onChange={(event) => onLazygitPathChange(event.target.value)}
          />
          <button type="button" onClick={() => void onBrowse()}>
            {t("settings.browse")}
          </button>
        </span>
      </label>
    </section>
  );
}
