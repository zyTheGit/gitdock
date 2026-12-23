import { useEffect } from "react";
import { useI18n } from "../../i18n";
import { consumeEsc } from "../../shared/esc";
import { Modal } from "../../shared/Modal";
import { IconAlert, IconClose } from "./ConflictIcons";
import type { DialogData } from "./useDialogs";

interface MergerDialogHostProps {
  dialog: DialogData | null;
  onResolve: (value: unknown) => void;
  onCancel: () => void;
}

/** Renders workspace-local confirmation dialogs with layered Esc handling. */
export function MergerDialogHost({ dialog, onResolve, onCancel }: MergerDialogHostProps) {
  const { t } = useI18n();

  useEffect(() => {
    if (!dialog) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      consumeEsc(event);
      event.preventDefault();
      onCancel();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [dialog, onCancel]);

  if (!dialog) return null;

  return (
    <Modal className="confirm-dialog cr-dialog" onBackdropClick={onCancel}>
      <header>
        <h2>{dialog.title}</h2>
        <button
          type="button"
          className="cr-icon-btn cr-dialog-close"
          onClick={onCancel}
          aria-label={t("staging.mergerDialogClose")}
          title={t("staging.mergerDialogClose")}
        >
          <IconClose />
        </button>
      </header>
      <section className="cr-dialog-body">
        {(dialog.kind === "markers" || dialog.kind === "encoding") && (
          <p className="cr-dialog-alert">
            <IconAlert size={18} />
          </p>
        )}
        <p>{dialog.body}</p>
      </section>
      <footer>
        {dialog.kind === "confirm" && (
          <>
            <button type="button" onClick={() => onResolve(false)}>
              {t("staging.mergerCancel")}
            </button>
            <button
              type="button"
              className={dialog.danger ? "danger" : "primary"}
              onClick={() => onResolve(true)}
            >
              {dialog.confirmLabel ?? t("staging.mergerConfirm")}
            </button>
          </>
        )}
        {dialog.kind === "encoding" && (
          <>
            <button type="button" onClick={() => onResolve(false)}>
              {t("staging.mergerCancel")}
            </button>
            <button type="button" className="primary" onClick={() => onResolve(true)}>
              {dialog.confirmLabel ?? t("staging.mergerConfirm")}
            </button>
          </>
        )}
        {dialog.kind === "markers" && (
          <>
            <button type="button" onClick={() => onResolve(false)}>
              {t("staging.mergerBackToMerge")}
            </button>
            <button type="button" className="danger" onClick={() => onResolve(true)}>
              {t("staging.mergerContinueAnyway")}
            </button>
          </>
        )}
        {dialog.kind === "unsaved" && (
          <>
            <button type="button" onClick={() => onResolve("cancel")}>
              {t("staging.mergerCancel")}
            </button>
            <button type="button" className="danger" onClick={() => onResolve("discard")}>
              {dialog.discardLabel}
            </button>
            <button type="button" className="primary" onClick={() => onResolve("save")}>
              {dialog.saveLabel}
            </button>
          </>
        )}
        {dialog.kind === "allResolved" && (
          <>
            <button type="button" onClick={() => onResolve("close")}>
              {dialog.stayLabel}
            </button>
            <button type="button" className="primary" onClick={() => onResolve("back")}>
              {dialog.backLabel}
            </button>
          </>
        )}
        {dialog.kind === "nextPrompt" && (
          <>
            <button type="button" onClick={() => onResolve("stay")}>
              {dialog.stayLabel}
            </button>
            <button type="button" className="primary" onClick={() => onResolve("next")}>
              {dialog.nextLabel}
            </button>
          </>
        )}
      </footer>
    </Modal>
  );
}
