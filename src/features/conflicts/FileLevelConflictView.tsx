import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n";
import { errorText } from "../../shared/error";
import { ipc } from "../../shared/ipc";
import type { ConflictFileDto, ConflictFileSummaryDto } from "../../shared/types";
import { IconAlert, IconCheck, IconExternal, IconFolder, IconRefresh } from "./ConflictIcons";
import { kindLabel } from "./mergerLabels";

interface FileLevelConflictViewProps {
  path: string;
  summary?: ConflictFileSummaryDto;
  isResolved: boolean;
  disabled?: boolean;
  markBusy: boolean;
  hasUnresolvedOthers: boolean;
  onMarkResolved: () => void;
  onRefreshExternal: () => Promise<boolean>;
  onNextUnresolved: () => void;
  onToast: (message: string) => void;
}

export function FileLevelConflictView({
  path,
  summary,
  isResolved,
  disabled,
  markBusy,
  hasUnresolvedOthers,
  onMarkResolved,
  onRefreshExternal,
  onNextUnresolved,
  onToast,
}: FileLevelConflictViewProps) {
  const { t } = useI18n();
  const [dto, setDto] = useState<ConflictFileDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    const seq = ++seqRef.current;
    setDto(null);
    setNotice(null);
    if (isResolved) {
      setLoading(false);
      return;
    }
    setLoading(true);
    ipc
      .readConflictFile(path)
      .then((loaded) => {
        if (seq === seqRef.current) setDto(loaded);
      })
      .catch((err) => {
        if (seq === seqRef.current) setNotice(errorText(err));
      })
      .finally(() => {
        if (seq === seqRef.current) setLoading(false);
      });
    return () => {
      seqRef.current++;
    };
  }, [path, isResolved]);

  const kind = dto?.kind ?? summary?.kind ?? "other";
  const explanation = (() => {
    switch (kind) {
      case "binary":
        return t("staging.mergerExplainBinary");
      case "add_add":
        return t("staging.mergerExplainAddAdd");
      case "delete_modify":
        return t("staging.mergerExplainDeleteModify");
      case "rename":
        return t("staging.mergerExplainRename");
      case "type_change":
        return t("staging.mergerExplainTypeChange");
      default:
        return t("staging.mergerExplainOther");
    }
  })();

  const stageBase = dto ? dto.base != null : (summary?.stage_base ?? false);
  const stageOurs = dto ? dto.ours != null : (summary?.stage_ours ?? false);
  const stageTheirs = dto ? dto.theirs != null : (summary?.stage_theirs ?? false);
  const sizeKb = (bytes: number) => (bytes / 1024).toFixed(1);

  const openExternal = async () => {
    try {
      await ipc.openConflictFile(path);
      onToast(t("staging.mergerExternalOpenedToast"));
      setNotice(t("staging.mergerExternalOpenedToast"));
    } catch (err) {
      setNotice(errorText(err));
    }
  };

  const revealExternal = async () => {
    try {
      await ipc.revealInFileManager(path);
    } catch (err) {
      setNotice(errorText(err));
    }
  };

  return (
    <div className="cr-file-level-view">
      <div className="cr-file-level-scroll">
        <div className="cr-file-level-title">
          <h2 className="mono">{path}</h2>
          <span className="cr-kind-tag">{kindLabel(t, kind)}</span>
        </div>

        <section className="cr-info-card">
          <h3>
            <IconAlert size={16} />
            {t("staging.mergerExplainTitle")}
          </h3>
          <p>{explanation}</p>
          <p className="cr-muted">{t("staging.mergerExplainDefaultNote")}</p>
        </section>

        {isResolved && (
          <section className="cr-info-card cr-info-ok">
            <h3>
              <IconCheck size={16} />
              {t("staging.mergerResolvedCardTitle")}
            </h3>
            <p>{t("staging.mergerResolvedCardBody", { path })}</p>
          </section>
        )}

        {notice && (
          <div className="cr-banner cr-banner-warn" role="status">
            <span>{notice}</span>
          </div>
        )}

        <section className="cr-info-card">
          <h3>{t("staging.mergerSidePresence")}</h3>
          <div className="cr-presence-list">
            <div className="cr-presence-row cr-presence-ours">
              <strong>{t("staging.mergerSideOursStage")}</strong>
              <span>
                {stageOurs
                  ? t("staging.mergerSidePresent", { size: sizeKb(dto?.ours?.size_bytes ?? 0) })
                  : t("staging.mergerSideMissing")}
              </span>
            </div>
            <div className="cr-presence-row cr-presence-theirs">
              <strong>{t("staging.mergerSideTheirsStage")}</strong>
              <span>
                {stageTheirs
                  ? t("staging.mergerSidePresent", { size: sizeKb(dto?.theirs?.size_bytes ?? 0) })
                  : t("staging.mergerSideMissing")}
              </span>
            </div>
            <div className="cr-presence-row cr-presence-base">
              <strong>{t("staging.mergerSideBaseStage")}</strong>
              <span>
                {stageBase
                  ? t("staging.mergerSidePresent", { size: sizeKb(dto?.base?.size_bytes ?? 0) })
                  : t("staging.mergerSideMissing")}
              </span>
            </div>
          </div>
          {loading && <p className="cr-muted">{t("staging.mergerLoadingFiles")}</p>}
        </section>

        <section className="cr-info-card">
          <h3>{t("staging.mergerGitStatusTitle")}</h3>
          <p>
            {t("staging.mergerGitStatusStages", {
              base: t(stageBase ? "staging.mergerStageYes" : "staging.mergerStageNo"),
              ours: t(stageOurs ? "staging.mergerStageYes" : "staging.mergerStageNo"),
              theirs: t(stageTheirs ? "staging.mergerStageYes" : "staging.mergerStageNo"),
            })}
          </p>
          <p>
            {t("staging.mergerGitKindLabel", {
              kind: kindLabel(t, kind),
              size: sizeKb(dto?.worktree?.size_bytes ?? summary?.size_bytes ?? 0),
            })}
          </p>
        </section>

        <div className="cr-file-level-actions">
          <button type="button" onClick={() => void openExternal()} disabled={isResolved}>
            <IconExternal size={14} />
            <span>{t("staging.mergerOpenExternal")}</span>
          </button>
          <button type="button" onClick={() => void revealExternal()}>
            <IconFolder size={14} />
            <span>{t("staging.mergerRevealExternal")}</span>
          </button>
          <button
            type="button"
            disabled={isResolved || markBusy}
            onClick={() => {
              void onRefreshExternal().then((cleared) => {
                setNotice(cleared ? null : t("staging.mergerExternalStillConflicted"));
              });
            }}
          >
            <IconRefresh size={14} />
            <span>{t("staging.mergerRefreshStatus")}</span>
          </button>
          {!isResolved && (
            <button type="button" className="primary" disabled={disabled || markBusy} onClick={onMarkResolved}>
              <IconCheck size={14} />
              <span>{t("staging.mergerMarkResolved")}</span>
            </button>
          )}
          {hasUnresolvedOthers && (
            <button type="button" onClick={onNextUnresolved}>
              {t("staging.mergerGoNextUnresolved")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
