import { useCallback, useRef, useState } from "react";
import {
  captureOperationNoticeRepoPath,
  publishOperationNotice,
  writeErrorNotice,
  writeOutcomeNotice,
} from "../../app/operationNotice";
import { useI18n } from "../../i18n";
import { useEscClose } from "../../shared/useEscClose";
import { errorText, issueText, outcomeText } from "../../shared/error";
import { ipc } from "../../shared/ipc";
import { Modal } from "../../shared/Modal";
import type { GateIssueDto, WriteRequest } from "../../shared/types";
import { GateReportView } from "../write/GateReportView";

export interface CreateBranchStart {
  oid: string;
  shortOid: string;
  /** 起点分支名（本地或远程）；右键分支创建时展示。 */
  branchLabel?: string;
  /** 分支右键入口默认创建后切换到新分支（ADR-0046）。 */
  checkout?: boolean;
}

interface CreateBranchDialogProps {
  /** 起点提交或分支；null 表示以当前 HEAD 为起点。 */
  start: CreateBranchStart | null;
  hasHead: boolean;
  onCancel: () => void;
  onMutated: (message: string) => Promise<void>;
}

export function CreateBranchDialog({
  start,
  hasHead,
  onCancel,
  onMutated,
}: CreateBranchDialogProps) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [checkout, setCheckout] = useState(Boolean(start?.checkout));
  const [busy, setBusy] = useState(false);
  const [issues, setIssues] = useState<GateIssueDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const busyRef = useRef(false);

  useEscClose(onCancel, busy);

  const submit = useCallback(async () => {
    const branch = name.trim();
    if (!branch || busyRef.current) {
      return;
    }
    const requestedRepoPath = captureOperationNoticeRepoPath();
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setIssues(null);
    const kind = checkout ? "create_branch_checkout" : "create_branch";
    try {
      const request: WriteRequest = {
        kind,
        branch,
        oid: start?.oid,
      };
      const gate = await ipc.validateWrite(request);
      if (captureOperationNoticeRepoPath() !== requestedRepoPath) {
        return;
      }
      if (!gate.ok) {
        const message = gate.issues.map(issueText).join("\n");
        setIssues(gate.issues);
        publishOperationNotice(writeErrorNotice(kind, message), requestedRepoPath);
        return;
      }
      const outcome = await ipc.executeWrite(request);
      if (captureOperationNoticeRepoPath() !== requestedRepoPath) {
        return;
      }
      if (outcome.status !== "succeeded") {
        const message = outcomeText(outcome);
        setError(message);
        publishOperationNotice(
          writeOutcomeNotice(kind, outcome, { summary: message }),
          requestedRepoPath,
        );
        return;
      }
      publishOperationNotice(writeOutcomeNotice(kind, outcome), requestedRepoPath);
      await onMutated(outcomeText(outcome));
      if (captureOperationNoticeRepoPath() === requestedRepoPath) {
        onCancel();
      }
    } catch (err) {
      if (captureOperationNoticeRepoPath() === requestedRepoPath) {
        const message = errorText(err);
        setError(message);
        publishOperationNotice(writeErrorNotice(kind, message), requestedRepoPath);
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [checkout, name, onCancel, onMutated, start?.oid]);

  const shortStart = start?.shortOid ?? "";
  const canSubmit = name.trim().length > 0 && (start !== null || hasHead) && !busy;

  return (
    <Modal className="confirm-dialog">
      <header>
        <h2>{t("repository.createBranchTitle")}</h2>
        <button
          className="detail-close"
          onClick={onCancel}
          disabled={busy}
          aria-label={t("staging.close")}
        >
          ×
        </button>
      </header>

      <section>
        <label className="ref-field-label" htmlFor="ref-branch-name">
          {t("repository.branchNameLabel")}
        </label>
        <input
          id="ref-branch-name"
          className="ref-input"
          type="text"
          autoFocus
          disabled={busy}
          placeholder={t("repository.branchNamePlaceholder")}
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void submit();
            }
          }}
        />
        <p className="muted confirm-hint">
          {start === null
            ? t("repository.branchStartHead")
            : start.branchLabel
              ? t("repository.branchStartBranch", { branch: start.branchLabel, oid: shortStart })
              : t("repository.branchStartCommit", { oid: shortStart })}
        </p>
        {!hasHead && start === null && (
          <p className="danger-text confirm-hint">{t("repository.noStartPoint")}</p>
        )}
        <label className="confirm-check">
          <input
            type="checkbox"
            checked={checkout}
            disabled={busy}
            onChange={(event) => setCheckout(event.target.checked)}
          />
          {t("repository.branchCheckoutAfterCreate")}
        </label>
        {issues && (
          <GateReportView gate={null} gateError={null} validating={false} issues={issues} />
        )}
        {error && <p className="danger-text">{error}</p>}
      </section>

      <footer>
        <button onClick={onCancel} disabled={busy}>
          {t("write.cancel")}
        </button>
        <button className="primary" onClick={() => void submit()} disabled={!canSubmit}>
          {busy ? t("repository.branchCreating") : t("repository.createBranch")}
        </button>
      </footer>
    </Modal>
  );
}
