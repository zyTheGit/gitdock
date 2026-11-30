import { useI18n } from "../../i18n";
import { singleInterruption, type InterruptionActionKind, type SingleInterruption } from "../../app/Banners";
import type { InterruptionKind } from "../../shared/types";

interface InterruptionReadySectionProps {
  kinds: InterruptionKind[];
  disabled: boolean;
  onInterruptionAction: (kind: InterruptionActionKind, interruption: SingleInterruption) => void;
}

/** 暂存区冲突全部解决后，在原位提供一键继续/中止/跳过入口。 */
export function InterruptionReadySection({
  kinds,
  disabled,
  onInterruptionAction,
}: InterruptionReadySectionProps) {
  const { t } = useI18n();
  const single = singleInterruption(kinds);
  if (!single) {
    return null;
  }

  return (
    <section className="staging-group staging-conflicts" aria-label={t("staging.conflictReadyTitle")}>
      <header className="staging-group-head">
        <strong>{t("staging.conflictReadyTitle")}</strong>
      </header>
      <p className="staging-conflict-hint muted">{t("staging.conflictReadyHint")}</p>
      <div className="conflict-row-actions">
        <button
          className="primary"
          disabled={disabled}
          onClick={() => onInterruptionAction("continue_operation", single)}
        >
          {t("staging.conflictReadyContinue")}
        </button>
        <button
          className="danger-text"
          disabled={disabled}
          onClick={() => onInterruptionAction("abort_operation", single)}
        >
          {t("shell.interruptionAbort")}
        </button>
        {(single === "cherry_pick" || single === "revert") && (
          <button
            disabled={disabled}
            onClick={() => onInterruptionAction("skip_operation", single)}
          >
            {t("shell.interruptionSkip")}
          </button>
        )}
      </div>
    </section>
  );
}
