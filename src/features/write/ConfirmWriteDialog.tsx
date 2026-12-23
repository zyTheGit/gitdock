import { useI18n } from "../../i18n";
import { gateSummaryText } from "../../shared/error";
import { Modal } from "../../shared/Modal";
import { useEscClose } from "../../shared/useEscClose";
import { useConfirmEnter } from "../../shared/useConfirmEnter";
import type { CommitSummaryDto, GateReportDto, WriteKind } from "../../shared/types";
import { GateReportView } from "./GateReportView";

type DialogKind = Extract<
  WriteKind,
  | "cherry_pick"
  | "revert"
  | "switch_branch"
  | "merge"
  | "rebase"
  | "continue_operation"
  | "abort_operation"
  | "quit_operation"
  | "skip_operation"
>;

interface ConfirmWriteDialogProps {
  kind: DialogKind;
  commit?: CommitSummaryDto;
  /** 批量 cherry-pick / revert 的目标列表；存在时替代单条目标展示。 */
  commits?: CommitSummaryDto[];
  /** 发起批量操作时自动跳过的 Merge 提交数量。 */
  skippedMergeCount?: number;
  branch?: string;
  /** continue/abort/quit 对应的中断类型；存在时不显示提交目标行。 */
  interruption?: "cherry_pick" | "revert" | "merge" | "rebase" | "sequencer";
  gate: GateReportDto | null;
  gateError?: string;
  /** 正在重新检查（例如改选父提交）；期间不得放行执行。 */
  validating: boolean;
  /** merge commit 的基线父序号（1 起始），由写流程维护。 */
  mainline: number;
  onMainlineChange: (mainline: number) => void;
  onUpdateBatchCommits?: (commits: CommitSummaryDto[]) => void;
  busy: boolean;
  stashing?: boolean;
  onStashAndRetry?: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}

/** 写操作确认框：先展示 Gate 结论，Gate 未通过时禁止执行。 */
export function ConfirmWriteDialog({
  kind,
  commit,
  commits,
  skippedMergeCount = 0,
  branch,
  interruption,
  gate,
  gateError,
  validating,
  mainline,
  onMainlineChange,
  onUpdateBatchCommits,
  busy,
  stashing = false,
  onStashAndRetry,
  onCancel,
  onConfirm,
}: ConfirmWriteDialogProps) {
  const { t } = useI18n();
  useEscClose(onCancel, busy || validating || stashing);

  const actionLabel: Record<DialogKind, string> = {
    cherry_pick: t("write.labelCherryPick"),
    revert: t("write.labelRevert"),
    switch_branch: t("write.labelSwitchBranch"),
    merge: t("write.labelMerge"),
    rebase: t("write.labelRebase"),
    continue_operation: t("write.labelContinueOperation"),
    abort_operation: t("write.labelAbortOperation"),
    quit_operation: t("write.labelQuitOperation"),
    skip_operation: t("write.labelSkipOperation"),
  };
  const label = actionLabel[kind];
  const actionHint: Record<DialogKind, string> = {
    cherry_pick: t("write.actionHintCherryPick"),
    revert: t("write.actionHintRevert"),
    switch_branch: t("write.actionHintSwitchBranch"),
    merge: t("write.actionHintMerge"),
    rebase: t("write.actionHintRebase"),
    continue_operation: t("write.actionHintContinue"),
    abort_operation: t("write.actionHintAbort"),
    quit_operation: t("write.actionHintQuit"),
    skip_operation: t("write.actionHintSkip"),
  };
  const confirmLabel: Partial<Record<DialogKind, string>> = {
    continue_operation: t("write.confirmContinue"),
    abort_operation: t("write.confirmAbort"),
    quit_operation: t("write.confirmQuit"),
    skip_operation: t("write.confirmSkip"),
  };
  const dialogTitle: Partial<Record<DialogKind, string>> = {
    continue_operation: t("write.titleContinue"),
    abort_operation: t("write.titleAbort"),
    quit_operation: t("write.titleQuit"),
    skip_operation: t("write.titleSkip"),
  };
  const interruptionLabel: Record<
    "cherry_pick" | "revert" | "merge" | "rebase" | "sequencer",
    string
  > = {
    cherry_pick: t("write.labelCherryPick"),
    revert: t("write.labelRevert"),
    merge: t("write.labelMerge"),
    rebase: t("write.labelRebase"),
    sequencer: t("write.labelSequencer"),
  };
  const blocked = Boolean(gateError) || !gate?.ok || validating;
  const dirtyBlocked = Boolean(
    !validating &&
      gate &&
      !gate.ok &&
      onStashAndRetry &&
      gate.issues.some(
        (item) => item.code === "gate_worktree_dirty" || item.code === "gate_remote_dirty_history",
      ),
  );
  const destructive = kind === "abort_operation" || kind === "skip_operation";
  const isBatch = Boolean(commits && commits.length > 0);
  const mergeCount = isBatch ? commits!.filter((item) => item.parents.length > 1).length : 0;
  const nonMergeCommits = isBatch ? commits!.filter((item) => item.parents.length <= 1) : [];
  const canEditBatch = isBatch && Boolean(onUpdateBatchCommits) && commits!.length > 1;
  const cleanPass =
    (kind === "cherry_pick" || kind === "revert") &&
    Boolean(gate?.ok) &&
    !gate?.is_merge_commit &&
    !gateError &&
    !validating &&
    gate!.warnings.length === 0 &&
    gate!.affected_paths.length === 0;

  useConfirmEnter(onConfirm, blocked || busy || stashing);

  return (
    <Modal className="confirm-dialog">
      <header>
        <h2>{dialogTitle[kind] ?? t("write.titleConfirm", { label })}</h2>
        <button className="detail-close" onClick={onCancel} aria-label={t("write.closeDialogAria")}>
          ×
        </button>
      </header>

      <section>
        {interruption ? (
          <p className="confirm-target">
            <span className="muted">{t("write.interruptedOperation")}</span>
            <span className="mono">{interruptionLabel[interruption]}</span>
          </p>
        ) : isBatch && commits ? (
          <div className="confirm-batch">
            <div className="confirm-batch-head">
              <p className="muted confirm-hint">
                {t("write.batchOrderHint", { n: commits.length })}
              </p>
              <div className="confirm-batch-tools">
                {canEditBatch && (
                  <button
                    type="button"
                    className="confirm-batch-reverse"
                    disabled={busy || validating}
                    onClick={() => onUpdateBatchCommits!([...commits].reverse())}
                  >
                    {t("write.batchReverseOrder")}
                  </button>
                )}
                {mergeCount > 0 && nonMergeCommits.length > 0 && onUpdateBatchCommits && (
                  <button
                    type="button"
                    className="confirm-batch-action"
                    disabled={busy || validating}
                    onClick={() => onUpdateBatchCommits(nonMergeCommits)}
                  >
                    {t("write.batchRemoveMerge", { n: mergeCount })}
                  </button>
                )}
              </div>
            </div>
            <ol className="confirm-batch-list">
              {commits.map((item, index) => {
                const isMerge = item.parents.length > 1;
                return (
                  <li key={item.oid} className={isMerge ? "is-merge-blocked" : undefined}>
                    <span className="confirm-batch-oid mono">
                      {index + 1}. {item.short_oid}
                    </span>
                    {isMerge && (
                      <span
                        className="confirm-batch-badge"
                        title={t("write.batchMergeBadgeTitle")}
                      >
                        {t("write.batchMergeBadge")}
                      </span>
                    )}
                    <span className="confirm-summary" title={item.summary}>
                      {item.summary}
                    </span>
                    {canEditBatch && (
                      <button
                        type="button"
                        className="confirm-batch-remove"
                        disabled={busy || validating}
                        aria-label={t("write.batchRemoveCommitAria", { oid: item.short_oid })}
                        onClick={() =>
                          onUpdateBatchCommits!(commits.filter((c) => c.oid !== item.oid))
                        }
                      >
                        ×
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        ) : commit ? (
          <p className="confirm-target">
            <span className="mono">{commit.short_oid}</span>
            <span className="confirm-summary" title={commit.summary}>
              {commit.summary}
            </span>
          </p>
        ) : (
          <p className="confirm-target">
            <span className="mono">{branch ?? ""}</span>
          </p>
        )}
        {skippedMergeCount > 0 && (
          <p className="muted confirm-hint confirm-skipped-note">
            {t("write.batchSkippedMergeHint", { n: skippedMergeCount })}
          </p>
        )}
        {!isBatch && (
          <p className={destructive ? "danger-text confirm-hint" : "muted confirm-hint"}>
            {actionHint[kind]}
          </p>
        )}
      </section>

      {cleanPass && gate ? (
        <p className="confirm-clean-summary">{gateSummaryText(gate)}</p>
      ) : (
        <GateReportView
          gate={gate}
          gateError={gateError ?? null}
          validating={validating}
        >
        {gate?.is_merge_commit &&
          (gate.parents.length > 0 ? (
            <fieldset className="mainline-picker">
              <legend className="muted">{t("write.mainlineLegend")}</legend>
              {gate.parents.map((parent, index) => {
                const ordinal = index + 1;
                return (
                  <label className="mainline-option" key={parent.oid}>
                    <input
                      type="radio"
                      name="write-mainline"
                      value={ordinal}
                      checked={mainline === ordinal}
                      disabled={busy}
                      onChange={() => onMainlineChange(ordinal)}
                    />
                    <span>{t("write.mainlineParent", { n: ordinal })}</span>
                    <span className="mono">{parent.short_oid}</span>
                    <span className="confirm-summary" title={parent.summary}>
                      {parent.summary || t("write.parentNoSummary")}
                    </span>
                  </label>
                );
              })}
              <p className="muted">{t("write.parentsSummary", { n: gate.parents.length })}</p>
            </fieldset>
          ) : (
            <p className="muted">{t("write.mergeNoParents")}</p>
          ))}
        </GateReportView>
      )}

      <footer>
        <button onClick={onCancel} disabled={busy || stashing}>
          {t("write.cancel")}
        </button>
        {dirtyBlocked && onStashAndRetry && (
          <button onClick={onStashAndRetry} disabled={busy || stashing || validating}>
            {stashing ? t("write.confirmStashBusy") : t("write.confirmStashAndRetry")}
          </button>
        )}
        <button
          className={destructive ? "danger" : "primary"}
          onClick={onConfirm}
          disabled={blocked || busy || stashing}
        >
          {busy
            ? t("write.executing")
            : (confirmLabel[kind] ?? t("write.confirmExecute", { label }))}
        </button>
      </footer>
    </Modal>
  );
}
