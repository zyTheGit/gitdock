import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useI18n } from "../../i18n";
import { errorText } from "../../shared/error";
import { ipc } from "../../shared/ipc";
import { Modal } from "../../shared/Modal";
import { useEscClose } from "../../shared/useEscClose";
import type { RemoteDto, WriteRequest } from "../../shared/types";
import { RemoteWriteDialog } from "../write/RemoteWriteDialog";
import { notifyConfiguredRemotesChanged } from "./useConfiguredRemotes";

interface RemoteManagerDialogProps {
  onClose: () => void;
  onMutated: (message: string) => Promise<void>;
}

interface FormState {
  kind: "add_remote" | "rename_remote" | "set_remote_url" | "remove_remote";
  remote?: string;
  name?: string;
  newName?: string;
  url?: string;
  pushUrl?: string;
}

/**
 * 多 remote 管理界面（ADR-0041）：列表来自 `read_remotes`；
 * 新增 / 重命名 / 改地址 / 删除都经 `RemoteWriteDialog` 的 Gate 预览与确认后执行。
 */
export function RemoteManagerDialog({ onClose, onMutated }: RemoteManagerDialogProps) {
  const { t } = useI18n();
  const [remotes, setRemotes] = useState<RemoteDto[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);

  const reload = useCallback(async () => {
    try {
      setLoadError(null);
      setRemotes(await ipc.readRemotes());
    } catch (err) {
      setRemotes([]);
      setLoadError(errorText(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEscClose(onClose, form !== null);

  const finishMutation = useCallback(
    async (message: string) => {
      await onMutated(message);
      notifyConfiguredRemotesChanged();
      await reload();
    },
    [onMutated, reload],
  );

  if (form) {
    const name = (form.name ?? "").trim();
    const url = (form.url ?? "").trim();
    const pushUrl = (form.pushUrl ?? "").trim();
    const newName = (form.newName ?? "").trim();
    let request: WriteRequest | null = null;
    let title = "";
    let target = "";
    let hint = "";
    let warning: string | undefined;
    let missingHint: string | undefined;
    let confirmLabel = "";
    let children: ReactNode = null;

    if (form.kind === "add_remote") {
      request =
        name && url
          ? {
              kind: "add_remote",
              remote: name,
              url,
              ...(pushUrl ? { push_url: pushUrl } : {}),
            }
          : null;
      title = t("repository.remoteAddTitle");
      target = name || url ? `${name}${url ? ` → ${url}` : ""}` : "…";
      hint = t("repository.remoteAddHint", { remote: name || "…", url: url || "…" });
      missingHint = request ? undefined : t("repository.remoteAddMissing");
      confirmLabel = t("repository.remoteManagerAdd");
      children = (
        <>
          <label className="ref-field-label" htmlFor="remote-add-name">
            {t("repository.remoteNameLabel")}
          </label>
          <input
            id="remote-add-name"
            className="ref-input"
            value={form.name ?? ""}
            placeholder={t("repository.remoteNamePlaceholder")}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
          <label className="ref-field-label" htmlFor="remote-add-url">
            {t("repository.remoteUrlLabel")}
          </label>
          <input
            id="remote-add-url"
            className="ref-input"
            value={form.url ?? ""}
            placeholder={t("repository.remoteUrlPlaceholder")}
            onChange={(event) => setForm({ ...form, url: event.target.value })}
          />
          <label className="ref-field-label" htmlFor="remote-add-push-url">
            {t("repository.remotePushUrlLabel")}
          </label>
          <input
            id="remote-add-push-url"
            className="ref-input"
            value={form.pushUrl ?? ""}
            placeholder={t("repository.remotePushUrlPlaceholder")}
            onChange={(event) => setForm({ ...form, pushUrl: event.target.value })}
          />
        </>
      );
    } else if (form.kind === "rename_remote") {
      request = newName
        ? { kind: "rename_remote", remote: form.remote ?? "", new_name: newName }
        : null;
      title = t("repository.remoteRenameTitle");
      target = form.remote ?? "";
      hint = t("repository.remoteRenameHint", { remote: form.remote ?? "" });
      missingHint = request ? undefined : t("repository.remoteRenameMissing");
      confirmLabel = t("repository.remoteManagerRename");
      children = (
        <>
          <label className="ref-field-label" htmlFor="remote-rename-new">
            {t("repository.remoteNewNameLabel")}
          </label>
          <input
            id="remote-rename-new"
            className="ref-input"
            value={form.newName ?? ""}
            placeholder={t("repository.remoteNewNamePlaceholder")}
            onChange={(event) => setForm({ ...form, newName: event.target.value })}
          />
        </>
      );
    } else if (form.kind === "set_remote_url") {
      request =
        url || pushUrl
          ? {
              kind: "set_remote_url",
              remote: form.remote ?? "",
              ...(url ? { url } : {}),
              ...(pushUrl ? { push_url: pushUrl } : {}),
            }
          : null;
      title = t("repository.remoteSetUrlTitle");
      target = form.remote ?? "";
      hint = t("repository.remoteSetUrlHint", { remote: form.remote ?? "" });
      missingHint = request ? undefined : t("repository.remoteSetUrlMissing");
      confirmLabel = t("repository.remoteSaveUrl");
      children = (
        <>
          <label className="ref-field-label" htmlFor="remote-set-fetch">
            {t("repository.remoteUrlLabel")}
          </label>
          <input
            id="remote-set-fetch"
            className="ref-input"
            value={form.url ?? ""}
            placeholder={t("repository.remoteSetFetchPlaceholder")}
            onChange={(event) => setForm({ ...form, url: event.target.value })}
          />
          <label className="ref-field-label" htmlFor="remote-set-push">
            {t("repository.remotePushUrlLabel")}
          </label>
          <input
            id="remote-set-push"
            className="ref-input"
            value={form.pushUrl ?? ""}
            placeholder={t("repository.remoteSetPushPlaceholder")}
            onChange={(event) => setForm({ ...form, pushUrl: event.target.value })}
          />
        </>
      );
    } else {
      request = { kind: "remove_remote", remote: form.remote ?? "" };
      title = t("repository.remoteRemoveTitle");
      target = form.remote ?? "";
      hint = t("repository.remoteRemoveHint", { remote: form.remote ?? "" });
      warning = t("repository.remoteRemoveWarning");
      confirmLabel = t("repository.remoteRemoveConfirm");
    }

    return (
      <RemoteWriteDialog
        request={request}
        title={title}
        target={target}
        hint={hint}
        warning={warning}
        missingHint={missingHint}
        confirmLabel={confirmLabel}
        busyLabel={t("repository.remoteBusy")}
        onCancel={() => setForm(null)}
        onMutated={finishMutation}
      >
        {children}
        <p className="muted confirm-hint">
          <button
            type="button"
            className="link"
            onClick={() => {
              setForm(null);
              void reload();
            }}
          >
            {t("repository.remoteBackToList")}
          </button>
        </p>
      </RemoteWriteDialog>
    );
  }

  const remoteNoUrl = t("repository.remoteManagerNoUrl");
  return (
    <Modal className="confirm-dialog wide remote-manager-dialog">
      <header>
        <h2>{t("repository.remoteManagerTitle")}</h2>
        <button
          className="detail-close"
          onClick={onClose}
          aria-label={t("repository.remoteManagerCloseAria")}
        >
          ×
        </button>
      </header>
      <section>
        {remotes === null ? (
          <p className="muted">{t("repository.remoteManagerLoading")}</p>
        ) : loadError ? (
          <p className="danger-text">{loadError}</p>
        ) : remotes.length === 0 ? (
          <p className="muted">{t("repository.remoteManagerEmpty")}</p>
        ) : (
          <ul className="remote-manager-list">
            {remotes.map((remote) => (
              <li key={remote.name} className="remote-manager-row">
                <div className="remote-manager-info">
                  <strong className="mono">{remote.name}</strong>
                  <span className="muted mono">
                    {t("repository.remoteManagerFetchUrl", {
                      url: remote.fetch_url ?? remoteNoUrl,
                    })}
                  </span>
                  {remote.push_url && remote.push_url !== remote.fetch_url && (
                    <span className="muted mono">
                      {t("repository.remoteManagerPushUrl", { url: remote.push_url })}
                    </span>
                  )}
                </div>
                <div className="remote-manager-actions">
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        kind: "rename_remote",
                        remote: remote.name,
                        newName: remote.name,
                      })
                    }
                  >
                    {t("repository.remoteManagerRename")}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        kind: "set_remote_url",
                        remote: remote.name,
                        url: remote.fetch_url ?? "",
                        pushUrl: remote.push_url ?? "",
                      })
                    }
                  >
                    {t("repository.remoteManagerSetUrl")}
                  </button>
                  <button
                    type="button"
                    className="danger"
                    onClick={() => setForm({ kind: "remove_remote", remote: remote.name })}
                  >
                    {t("repository.remoteManagerRemove")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <footer>
        <button type="button" onClick={onClose}>
          {t("common.close")}
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => setForm({ kind: "add_remote", name: "", url: "", pushUrl: "" })}
        >
          {t("repository.remoteManagerAdd")}
        </button>
      </footer>
    </Modal>
  );
}
