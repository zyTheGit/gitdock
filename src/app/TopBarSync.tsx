import { useState } from "react";
import { Icon } from "../assets/icons";
import { useI18n } from "../i18n";
import { Modal } from "../shared/Modal";
import { useEscClose } from "../shared/useEscClose";
import type { PullMode } from "../shared/types";
import type { useRemoteActions } from "./useRemoteActions";

type RemoteState = ReturnType<typeof useRemoteActions>;

/**
 * 当前分支的一键同步入口：落后拉取 ff-only、领先推送、分叉先选合并或变基再自动推送。
 * 远端列表与写互斥沿用图谱远程工具栏的同一份状态，不另起执行通道。
 */
export function TopBarSync({ remote }: { remote: RemoteState }) {
  const { t } = useI18n();
  const [diverged, setDiverged] = useState(false);
  const info = remote.syncInfo;
  const busy = remote.busy !== null;
  useEscClose(() => setDiverged(false), busy);

  if (!info || (info.ahead === 0 && info.behind === 0)) {
    return null;
  }
  const both = info.ahead > 0 && info.behind > 0;
  const blocked = remote.disabled || busy;
  const needsRemote = remote.remotes.length > 1 && remote.disabled;
  const label = busy
    ? t("shell.syncBusy")
    : both
      ? t("shell.syncBoth", { ahead: info.ahead, behind: info.behind })
      : info.ahead > 0
        ? t("shell.syncPush", { ahead: info.ahead })
        : t("shell.syncPull", { behind: info.behind });
  const title = needsRemote
    ? t("shell.syncSelectRemoteTitle")
    : both
      ? t("shell.syncBothTitle", { upstream: info.upstream, ahead: info.ahead })
      : info.ahead > 0
        ? t("shell.syncPushTitle", { n: info.ahead, upstream: info.upstream })
        : t("shell.syncPullTitle", { n: info.behind, upstream: info.upstream });

  const start = (pullMode?: PullMode) => {
    setDiverged(false);
    remote.sync(pullMode);
  };

  return (
    <>
      <div className="topbar-actions topbar-sync">
        <button
          type="button"
          disabled={blocked}
          title={title}
          aria-label={title}
          onClick={() => (both ? setDiverged(true) : start())}
        >
          <Icon name="refresh" className="topbar-action-icon" />
          <span>{label}</span>
        </button>
      </div>
      {diverged && (
        <Modal className="confirm-dialog" labelledBy="sync-diverged-title">
          <header>
            <h2 id="sync-diverged-title">{t("shell.syncDivergedTitle")}</h2>
            <button
              className="detail-close"
              onClick={() => setDiverged(false)}
              disabled={busy}
              aria-label={t("shell.syncCancel")}
            >
              ×
            </button>
          </header>
          <section>
            <p className="muted confirm-hint">
              {t("shell.syncDivergedHint", {
                branch: info.branch,
                upstream: info.upstream,
                ahead: info.ahead,
                behind: info.behind,
              })}
            </p>
          </section>
          <footer>
            <button onClick={() => setDiverged(false)} disabled={busy}>
              {t("shell.syncCancel")}
            </button>
            <button className="primary" onClick={() => start("merge")} disabled={busy}>
              {t("shell.syncMergePush")}
            </button>
            <button className="primary" onClick={() => start("rebase")} disabled={busy}>
              {t("shell.syncRebasePush")}
            </button>
          </footer>
        </Modal>
      )}
    </>
  );
}
