import type { RefObject } from "react";
import { useI18n } from "../../i18n";
import { IconRedo, IconUndo } from "./ConflictIcons";
import { statusLabel } from "./mergerLabels";
import type { ConflictDisplayState } from "./conflictDisplayState";

interface ResultEditorProps {
  resultText: string;
  onChange: (value: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement>;
  displayState: ConflictDisplayState;
  handEdited: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  expanded?: boolean;
  height?: number;
}

export function ResultEditor({
  resultText,
  onChange,
  textareaRef,
  displayState,
  handEdited,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  expanded,
  height,
}: ResultEditorProps) {
  const { t } = useI18n();

  return (
    <section
      className={`cr-result-panel${expanded ? " is-expanded" : ""}`}
      style={height === undefined ? undefined : { height }}
      aria-label={t("staging.mergerResultTitle")}
    >
      <header className="cr-result-head">
        <strong>{t("staging.mergerResultTitle")}</strong>
        <span className={`cr-badge cr-status-${displayState}`}>{statusLabel(t, displayState)}</span>
        {handEdited && (
          <span className="cr-badge cr-status-dirty" title={t("staging.mergerManualBanner")}>
            {t("staging.mergerHandEditedTag")}
          </span>
        )}
        <div className="cr-result-tools">
          <button
            type="button"
            className="cr-icon-btn"
            disabled={!canUndo}
            onClick={onUndo}
            title={t("staging.mergerUndo")}
            aria-label={t("staging.mergerUndo")}
          >
            <IconUndo />
          </button>
          <button
            type="button"
            className="cr-icon-btn"
            disabled={!canRedo}
            onClick={onRedo}
            title={t("staging.mergerRedo")}
            aria-label={t("staging.mergerRedo")}
          >
            <IconRedo />
          </button>
        </div>
      </header>
      <textarea
        ref={textareaRef}
        className="cr-result-text mono"
        value={resultText}
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
    </section>
  );
}
