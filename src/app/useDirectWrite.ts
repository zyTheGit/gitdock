import { useCallback } from "react";
import {
  captureOperationNoticeRepoPath,
  publishOperationNotice,
  writeErrorNotice,
  writeOutcomeNotice,
  type OperationNoticeSession,
} from "./operationNotice";
import { errorText, issueText, outcomeText } from "../shared/error";
import { ipc } from "../shared/ipc";
import { gateHasImpact } from "./quickActionPolicy";
import type { GateIssueDto, GateReportDto, WriteKind, WriteRequest } from "../shared/types";

export type DirectWriteResult =
  | { status: "done" }
  | { status: "stale" }
  /** Gate 通过但按要求交还调用方展示确认框（如存在 dirty 警告或受影响路径）。 */
  | { status: "confirm"; gate: GateReportDto }
  | { status: "gate"; repoPath: OperationNoticeSession; issues: GateIssueDto[]; message: string }
  | { status: "failed"; repoPath: OperationNoticeSession; message: string; stderr?: string }
  | { status: "error"; repoPath: OperationNoticeSession; message: string };

export interface DirectWriteOptions {
  /** Gate 通过但存在 warning / 受影响路径时返回 confirm，由调用方弹确认框展示影响。 */
  confirmOnWarnings?: boolean;
}

/**
 * 低风险写操作的直执通道（ADR-0045）：先 validate 再 execute，成功发布操作通知并刷新仓库。
 * 需要确认框或破坏性二次确认的失败（如分支未合并、需强制删除）不在此处理，由调用方决定。
 */
export function useDirectWrite(onMutated: (message: string) => Promise<void>) {
  return useCallback(
    async (request: WriteRequest, options?: DirectWriteOptions): Promise<DirectWriteResult> => {
      const requestedRepoPath = captureOperationNoticeRepoPath();
      try {
        const gate = await ipc.validateWrite(request);
        if (captureOperationNoticeRepoPath() !== requestedRepoPath) {
          return { status: "stale" };
        }
        if (!gate.ok) {
          return {
            status: "gate",
            repoPath: requestedRepoPath,
            issues: gate.issues,
            message: gate.issues.map(issueText).join("\n"),
          };
        }
        if (options?.confirmOnWarnings && gateHasImpact(gate)) {
          return { status: "confirm", gate };
        }
        const outcome = await ipc.executeWrite(request);
        if (captureOperationNoticeRepoPath() !== requestedRepoPath) {
          return { status: "stale" };
        }
        if (outcome.status !== "succeeded") {
          return {
            status: "failed",
            repoPath: requestedRepoPath,
            message: outcomeText(outcome),
            stderr: outcome.stderr,
          };
        }
        publishOperationNotice(writeOutcomeNotice(request.kind, outcome), requestedRepoPath);
        await onMutated(outcomeText(outcome));
        return { status: "done" };
      } catch (err) {
        return { status: "error", repoPath: requestedRepoPath, message: errorText(err) };
      }
    },
    [onMutated],
  );
}

/** 直执失败以非模态通知告知（成功与过期已在 useDirectWrite 内处理）。 */
export function publishDirectFailure(kind: WriteKind, result: DirectWriteResult): void {
  if (result.status === "gate" || result.status === "failed" || result.status === "error") {
    const stderr = result.status === "failed" ? result.stderr : undefined;
    publishOperationNotice(
      writeErrorNotice(kind, result.message, stderr),
      result.repoPath,
    );
  }
}
