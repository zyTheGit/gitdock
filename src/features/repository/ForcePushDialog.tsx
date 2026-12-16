import { useState } from "react";
import { useI18n } from "../../i18n";
import { RemoteWriteDialog } from "../write/RemoteWriteDialog";
import { RemotePicker } from "./RemotePicker";
import { defaultRemote } from "./remotes";
import type { WriteRequest } from "../../shared/types";

interface ForcePushDialogProps {
  /** 当前本地分支名。 */
  branch: string;
  /** 仓库可用远程名（来自远程跟踪引用）。 */
  remotes: string[];
  /** 当前分支上游对应的远程（若有），作为默认选择。 */
  initialRemote: string | null;
  /** 远程名 → 本地跟踪引用 `refs/remotes/<remote>/<branch>` 当前指向的 OID。 */
  trackingOids: Record<string, string>;
  onCancel: () => void;
  onMutated: (message: string) => Promise<void>;
}

/**
 * 显式 lease 安全强推（ADR-0043）：期望 OID 直接从本地远程跟踪引用取得，
 * 只生成 `--force-with-lease=refs/heads/<branch>:<expected_oid>`，绝不退化成裸 --force。
 */
export function ForcePushDialog({
  branch,
  remotes,
  initialRemote,
  trackingOids,
  onCancel,
  onMutated,
}: ForcePushDialogProps) {
  const { t } = useI18n();
  // 已有上游时优先用上游远程；否则仅有一个远程自动选中，多 remote 要求显式选择（ADR-0041）。
  const [selected, setSelected] = useState<string | null>(() => {
    if (initialRemote && remotes.includes(initialRemote)) {
      return initialRemote;
    }
    return remotes.length === 1 ? defaultRemote(remotes) : null;
  });
  const expected = selected ? trackingOids[selected] ?? null : null;
  const request: WriteRequest | null =
    selected && expected
      ? {
          kind: "push_force_with_lease",
          branch,
          remote: selected,
          expected_oid: expected,
        }
      : null;

  const missingHint =
    remotes.length === 0
      ? t("repository.forcePushNoRemote")
      : !selected
        ? t("repository.forcePushPickRemote")
        : !expected
          ? t("repository.forcePushNoTracking", { remote: selected, branch })
          : undefined;

  return (
    <RemoteWriteDialog
      request={request}
      title={t("repository.forcePushTitle")}
      target={selected ? `${selected}/${branch}` : branch}
      hint={
        selected && expected
          ? t("repository.forcePushHint", {
              branch,
              remote: selected,
              oid: expected.slice(0, 8),
            })
          : t("repository.forcePushHintPick")
      }
      warning={t("repository.forcePushWarning")}
      missingHint={missingHint}
      confirmLabel={t("repository.forcePushConfirm")}
      busyLabel={t("repository.forcePushBusy")}
      onCancel={onCancel}
      onMutated={onMutated}
    >
      {remotes.length > 1 && selected !== null && selected === initialRemote ? (
        <p className="muted confirm-hint">
          {t("repository.pushRemoteResolved", { remote: selected })}
        </p>
      ) : remotes.length > 1 || !selected ? (
        <RemotePicker
          id="force-push-remote"
          remotes={remotes}
          value={selected}
          onChange={setSelected}
        />
      ) : (
        <p className="muted confirm-hint">
          {t("repository.pushRemoteResolved", { remote: selected ?? "" })}
        </p>
      )}
    </RemoteWriteDialog>
  );
}
