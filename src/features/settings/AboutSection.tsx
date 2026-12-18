import { useState } from "react";
import { getAutoUpdateCheck, setAutoUpdateCheck } from "../../app/useUpdateCheck";
import { useUpdateDownload } from "../../app/useUpdateDownload";
import { Icon } from "../../assets/icons";
import { useI18n } from "../../i18n";
import { copyText } from "../../shared/clipboard";
import type {
  AppInfoDto,
  UpdateCheckDto,
  UpdateCheckOutcome,
  UpdateCheckState,
} from "../../shared/types";
import { SettingsCard } from "./SettingsCard";
import { SettingsRow } from "./SettingsRow";
import { SettingsSwitch } from "./SettingsSwitch";
import { UpdateDownloadControls } from "./UpdateDownloadControls";

interface AboutSectionProps {
  active: boolean;
  info: AppInfoDto | null;
  updateCheck: UpdateCheckState;
  updateOffer: UpdateCheckDto | null;
  onCheckUpdate: () => Promise<UpdateCheckOutcome>;
  onOpenDownloadPage: () => Promise<UpdateCheckOutcome>;
  onSkipUpdate: () => void;
  onClearSkippedUpdate: () => void;
  onOpenFeedback: () => void;
}

export function AboutSection({
  active,
  info,
  updateCheck,
  updateOffer,
  onCheckUpdate,
  onOpenDownloadPage,
  onSkipUpdate,
  onClearSkippedUpdate,
  onOpenFeedback,
}: AboutSectionProps) {
  const { t } = useI18n();
  const [updateNotice, setUpdateNotice] = useState<string | null>(null);
  const [autoCheck, setAutoCheck] = useState(getAutoUpdateCheck);
  const [copied, setCopied] = useState(false);
  const download = useUpdateDownload();
  const result = updateCheck.result;
  // 当前版本比线上最新还新：正常发版不会出现，只可能是安装包版本号被误标。
  const currentNewer = Boolean(result && !result.available && result.current_newer);
  const downloadTarget = updateOffer ?? (currentNewer ? result : null);

  const manualUpdateCheck = async () => {
    setUpdateNotice(null);
    const outcome = await onCheckUpdate();
    if (outcome.kind === "failed") setUpdateNotice(outcome.message);
  };

  const openDownloadPage = async () => {
    setUpdateNotice(null);
    const outcome = await onOpenDownloadPage();
    if (outcome.kind === "failed") setUpdateNotice(outcome.message);
  };

  const copyVersionInfo = async () => {
    if (!info) return;
    const lines = [
      `${t("settings.aboutVersion")}: ${info.app_version}`,
      `${t("settings.aboutPlatform")}: ${info.platform}`,
      `Git: ${info.git_version ?? t("settings.aboutGitNotDetected")}`,
    ];
    setCopied(await copyText(lines.join("\n")));
  };

  return (
    <section id="settings-about" className="set-panel" hidden={!active}>
      <div className="about-card">
        <div className="about-hero">
          <span className="about-mark" aria-hidden="true">
            <Icon name="gitBranch" />
          </span>
          <div className="about-id">
            <b>GitDock</b>
            <span>{t("settings.aboutBrandStack")}</span>
          </div>
          {info && <span className="ver-chip mono">v{info.app_version}</span>}
        </div>
        {info ? (
          <div className="about-grid">
            <div>
              <span>{t("settings.aboutVersion")}</span>
              <b className="mono">v{info.app_version}</b>
            </div>
            <div>
              <span>{t("settings.aboutPlatform")}</span>
              <b className="mono">{info.platform}</b>
            </div>
            <div>
              <span>Git</span>
              <b className="mono">
                {info.git_version ?? t("settings.aboutGitNotDetected")}
              </b>
              <small className="about-min">
                {t("settings.aboutGitMinimum", { version: info.minimum_git_version })}
              </small>
            </div>
          </div>
        ) : (
          <p className="snote">{t("settings.aboutLoading")}</p>
        )}
      </div>

      <SettingsCard title={t("settings.aboutCardUpdate")}>
        <SettingsRow
          title={t("settings.aboutUpdateRowLabel")}
          description={
            <>
              <span className="upd-status" role="status">
                {updateCheck.status === "checking" ? (
                  t("settings.aboutChecking")
                ) : updateOffer ? (
                  <>
                    {t("settings.aboutFoundVersion")}{" "}
                    <span className="mono">v{updateOffer.latest_version}</span>
                    {updateOffer.published_at && (
                      <span className="upd-note">
                        {t("settings.aboutPublishedAt", { date: updateOffer.published_at })}
                      </span>
                    )}
                  </>
                ) : updateCheck.status === "failed" ? (
                  t("settings.aboutCheckFailed")
                ) : updateCheck.result ? (
                  currentNewer ? (
                    <span className="upd-warn">
                      {t("settings.aboutCurrentAhead", {
                        version: updateCheck.result.latest_version,
                      })}
                    </span>
                  ) : updateCheck.result.available ? (
                    <>
                      {t("settings.aboutSkipped")}{" "}
                      <span className="mono">v{updateCheck.result.latest_version}</span>
                    </>
                  ) : (
                    <>
                      {t("settings.aboutUpToDate")}{" "}
                      <span className="mono">v{updateCheck.result.latest_version}</span>
                    </>
                  )
                ) : (
                  t("settings.aboutNotChecked")
                )}
              </span>
              {updateNotice && (
                <span className="upd-note" role="alert">
                  {updateNotice}
                </span>
              )}
            </>
          }
        >
          {updateOffer ? (
            <button type="button" className="btn-sm" onClick={onSkipUpdate}>
              {t("settings.aboutSkipVersion")}
            </button>
          ) : null}
          {(updateOffer || currentNewer) && !downloadTarget?.can_download ? (
            <button type="button" className="btn-sm primary" onClick={() => void openDownloadPage()}>
              {t("settings.aboutOpenDownload")}
            </button>
          ) : null}
          {updateOffer ? null : (
            <>
              {updateCheck.skippedVersion && updateCheck.result?.available ? (
                <button type="button" className="btn-sm" onClick={onClearSkippedUpdate}>
                  {t("settings.aboutUndoSkip")}
                </button>
              ) : null}
              <button
                type="button"
                className="btn-sm"
                onClick={() => void manualUpdateCheck()}
                disabled={updateCheck.status === "checking"}
              >
                {updateCheck.status === "failed"
                  ? t("settings.aboutRecheck")
                  : t("settings.aboutCheckUpdate")}
              </button>
            </>
          )}
        </SettingsRow>
        {downloadTarget?.can_download && (
          <div className="upd-download">
            <UpdateDownloadControls
              update={downloadTarget}
              download={download}
              onOpenDownloadPage={onOpenDownloadPage}
              onError={setUpdateNotice}
            />
          </div>
        )}
        <SettingsRow
          title={t("settings.aboutAutoCheckLabel")}
          description={t("settings.aboutAutoCheckDesc")}
        >
          <SettingsSwitch
            checked={autoCheck}
            onChange={(next) => {
              setAutoCheck(next);
              setAutoUpdateCheck(next);
            }}
            label={t("settings.aboutAutoCheckLabel")}
          />
        </SettingsRow>
      </SettingsCard>

      <SettingsCard title={t("settings.aboutCardFeedback")}>
        <SettingsRow
          title={t("settings.aboutFeedbackRowTitle")}
          description={t("settings.aboutFeedbackHint")}
        >
          <button type="button" className="btn-sm" onClick={onOpenFeedback} disabled={!info}>
            {t("settings.aboutFeedbackSubmit")}
          </button>
          <button
            type="button"
            className="btn-sm"
            onClick={() => void copyVersionInfo()}
            disabled={!info}
          >
            {copied ? t("settings.aboutCopiedVersionInfo") : t("settings.aboutCopyVersionInfo")}
          </button>
        </SettingsRow>
      </SettingsCard>
    </section>
  );
}
