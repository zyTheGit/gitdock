import { useI18n } from "../i18n";
import {
  interruptionHintText,
  interruptionText,
  warningText,
} from "../shared/error";
import type { AppInfoDto, InterruptionKind, RepoStateDto } from "../shared/types";

export type InterruptionActionKind =
  | "continue_operation"
  | "abort_operation"
  | "quit_operation"
  | "skip_operation";
export type SingleInterruption = Extract<
  InterruptionKind,
  "cherry_pick" | "revert" | "merge" | "rebase" | "sequencer"
>;

/** 恰好一个可接管的中断标记才在应用内提供继续/中止；批量序列的 sequencer 不算独立操作。 */
export function singleInterruption(
  kinds: InterruptionKind[],
): Exclude<SingleInterruption, "sequencer"> | null {
  if (kinds.includes("index_lock")) {
    return null;
  }
  const actionable = kinds.filter(
    (kind): kind is Exclude<SingleInterruption, "sequencer"> =>
      kind === "cherry_pick" || kind === "revert" || kind === "merge" || kind === "rebase",
  );
  return actionable.length === 1 ? actionable[0] : null;
}

interface BannersProps {
  repo: RepoStateDto | null;
  info: AppInfoDto | null;
  error: string | null;
  remoteError?: string | null;
  onDismissRemoteError?: () => void;
  diagnostic: string | null;
  /** 继续/中止按钮自身是否不可用（与普通写操作的禁用条件不同，不含中断态）。 */
  interruptionDisabled: boolean;
  onInterruptionAction: (kind: InterruptionActionKind, interruption: SingleInterruption) => void;
  onCopyDiagnostic: () => void;
  onDismissError: () => void;
}

/** 主区顶部横幅：中断态、仓库警告、Git 版本不足、错误与诊断。 */
export function Banners({
  repo,
  info,
  error,
  remoteError,
  onDismissRemoteError,
  diagnostic,
  interruptionDisabled,
  onInterruptionAction,
  onCopyDiagnostic,
  onDismissError,
}: BannersProps) {
  const { t } = useI18n();
  const single = repo ? singleInterruption(repo.interruption.kinds) : null;
  const hasSequencer = Boolean(
    repo &&
      !repo.interruption.kinds.includes("index_lock") &&
      repo.interruption.kinds.includes("sequencer"),
  );
  const quitTarget: SingleInterruption | null = hasSequencer
    ? single === "cherry_pick" || single === "revert"
      ? single
      : single === null && repo!.interruption.kinds.every((kind) => kind === "sequencer")
        ? "sequencer"
        : null
    : null;

  return (
    <>
      {repo?.interruption.kinds.length ? (
        <div className="banner warning">
          <strong>{interruptionText(repo.interruption.kinds)}</strong>
          {repo.interruption.files.length > 0 && (
            <span>
              {t("shell.interruptionFiles", {
                files: repo.interruption.files.join(t("shell.fileListSeparator")),
              })}
            </span>
          )}
          <code>{interruptionHintText(repo.interruption.kinds)}</code>
          {(single || quitTarget) && (
            <div className="banner-actions">
              {single && (
                <>
                  <button
                    onClick={() => onInterruptionAction("continue_operation", single)}
                    disabled={interruptionDisabled}
                  >
                    {t("shell.interruptionContinue")}
                  </button>
                  <button
                    className="danger-text"
                    onClick={() => onInterruptionAction("abort_operation", single)}
                    disabled={interruptionDisabled}
                  >
                    {t("shell.interruptionAbort")}
                  </button>
                  {(single === "cherry_pick" || single === "revert") && (
                    <button
                      onClick={() => onInterruptionAction("skip_operation", single)}
                      disabled={interruptionDisabled}
                    >
                      {t("shell.interruptionSkip")}
                    </button>
                  )}
                </>
              )}
              {quitTarget && (
                <button
                  onClick={() => onInterruptionAction("quit_operation", quitTarget)}
                  disabled={interruptionDisabled}
                >
                  {t("shell.interruptionQuit")}
                </button>
              )}
            </div>
          )}
          <span className="muted">
            {single ? t("shell.interruptionHintSingle") : t("shell.interruptionHintGeneral")}
          </span>
        </div>
      ) : null}

      {repo?.warnings.map((warning) => (
        <div className="banner info" key={warning.code}>
          {warningText(warning)}
        </div>
      ))}

      {info && !info.git_version_supported && (
        <div className="banner danger">
          {t("shell.gitVersionTooLow", {
            current: info.git_version ?? t("shell.unknown"),
            minimum: info.minimum_git_version,
          })}
        </div>
      )}

      {remoteError && (
        <div className="banner danger" role="alert">
          <span className="banner-text">{remoteError}</span>
          <div className="banner-actions">
            <button className="link" onClick={onDismissRemoteError}>
              {t("common.close")}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="banner danger" role="alert">
          <span className="banner-text">{error}</span>
          <div className="banner-actions">
            {diagnostic && (
              <button className="link" onClick={onCopyDiagnostic}>
                {t("shell.copyDiagnostic")}
              </button>
            )}
            <button className="link" onClick={onDismissError}>
              {t("common.close")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
