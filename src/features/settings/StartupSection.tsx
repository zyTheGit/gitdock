import { useI18n } from "../../i18n";
import { SettingsCard } from "./SettingsCard";
import { SettingsRow } from "./SettingsRow";
import { SettingsSwitch } from "./SettingsSwitch";

interface StartupSectionProps {
  active: boolean;
  restore: boolean;
  watch: boolean;
  onRestoreChange: (value: boolean) => void;
  onWatchChange: (value: boolean) => void;
}

export function StartupSection({
  active,
  restore,
  watch,
  onRestoreChange,
  onWatchChange,
}: StartupSectionProps) {
  const { t } = useI18n();
  return (
    <section id="settings-startup" className="set-panel" hidden={!active}>
      <SettingsCard title={t("settings.startupCardTitle")}>
        <SettingsRow title={t("settings.startupRestore")} description={t("settings.startupRestoreDesc")}>
          <SettingsSwitch
            checked={restore}
            onChange={onRestoreChange}
            label={t("settings.startupRestore")}
          />
        </SettingsRow>
        <SettingsRow title={t("settings.startupWatch")} description={t("settings.startupWatchDesc")}>
          <SettingsSwitch
            checked={watch}
            onChange={onWatchChange}
            label={t("settings.startupWatch")}
          />
        </SettingsRow>
      </SettingsCard>
      <p className="snote">{t("settings.startupNote")}</p>
    </section>
  );
}
