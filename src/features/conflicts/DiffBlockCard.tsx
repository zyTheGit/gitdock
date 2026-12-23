import { useMemo } from "react";
import { useI18n } from "../../i18n";
import { diffChars, type BlockChoice, type MergeBlock } from "./mergeBlocks";
import { choiceLabel } from "./mergerLabels";
import { BlockActionRail, HighlightedPre } from "./BlockActionRail";

interface DiffBlockCardProps {
  block: MergeBlock;
  beforeCommonText: string;
  contextLines: number;
  expandedContext: boolean;
  onExpandContext: (id: number) => void;
  onCollapseContext: (id: number) => void;
  isCurrent: boolean;
  onSelect: (id: number) => void;
  choice?: { choice: BlockChoice; manual?: string };
  onChoice: (block: MergeBlock, choice: BlockChoice) => void;
  sides: { ours: string; theirs: string };
  missingOurs: boolean;
  missingTheirs: boolean;
}

export function DiffBlockCard({
  block,
  beforeCommonText,
  contextLines,
  expandedContext,
  onExpandContext,
  onCollapseContext,
  isCurrent,
  onSelect,
  choice,
  onChoice,
  sides,
  missingOurs,
  missingTheirs,
}: DiffBlockCardProps) {
  const { t } = useI18n();
  const hl = useMemo(() => diffChars(block.ours, block.theirs), [block.ours, block.theirs]);

  const contextInfo = useMemo(() => {
    const trimmed = beforeCommonText.endsWith("\n") ? beforeCommonText.slice(0, -1) : beforeCommonText;
    const allLines = trimmed.length === 0 ? [] : trimmed.split("\n");
    const unlimited = contextLines < 0 || expandedContext;
    const keep = unlimited ? allLines.length : Math.min(contextLines, allLines.length);
    const hidden = allLines.length - keep;
    const shown = keep > 0 ? allLines.slice(allLines.length - keep) : [];
    return { allCount: allLines.length, shown, hidden };
  }, [beforeCommonText, contextLines, expandedContext]);

  const sourceLabel =
    block.degraded
      ? t("staging.mergerBlockDegraded")
      : block.nonConflict === "ours"
        ? t("staging.mergerBlockOursOnly")
        : block.nonConflict === "theirs"
          ? t("staging.mergerBlockTheirsOnly")
          : t("staging.mergerBlockConflict");

  const statusText = choice
    ? t("staging.mergerStateApplied", { choice: choiceLabel(t, choice.choice) })
    : block.nonConflict === "ours"
      ? t("staging.mergerStateApplied", { choice: t("staging.mergerChoiceAutoOurs") })
      : block.nonConflict === "theirs"
        ? t("staging.mergerStateApplied", { choice: t("staging.mergerChoiceAutoTheirs") })
        : t("staging.mergerStatePending");

  const showContext =
    (contextLines !== 0 || expandedContext) &&
    (contextInfo.shown.length > 0 || contextInfo.hidden > 0);

  return (
    <article
      id={`cr-block-${block.id}`}
      className={`cr-block${isCurrent ? " is-current" : ""}`}
      onClick={() => onSelect(block.id)}
    >
      {showContext && (
        <div className="cr-context-box">
          <div className="cr-context-meta">
            <span>{t("staging.mergerContextLabel")}</span>
            {contextInfo.hidden > 0 && (
              <button type="button" className="cr-inline-btn" onClick={(e) => { e.stopPropagation(); onExpandContext(block.id); }}>
                {t("staging.mergerExpandContext", { n: contextInfo.hidden })}
              </button>
            )}
            {expandedContext && contextLines >= 0 && contextInfo.allCount > contextLines && (
              <button type="button" className="cr-inline-btn" onClick={(e) => { e.stopPropagation(); onCollapseContext(block.id); }}>
                {t("staging.mergerCollapseContext")}
              </button>
            )}
          </div>
          <pre className="cr-context-pre">{contextInfo.shown.join("\n")}</pre>
        </div>
      )}

      <header className="cr-block-head">
        <div className="cr-block-title">
          <span className="cr-block-no mono">#{block.id}</span>
          <span>{t("staging.mergerBlockTitle", { id: block.id })}</span>
          <span className={`cr-source-tag cr-source-${block.nonConflict}`}>{sourceLabel}</span>
        </div>
        <span className={`cr-badge ${choice || block.nonConflict !== "none" ? "cr-status-saved" : "cr-status-unresolved"}`}>
          {statusText}
        </span>
      </header>

      <div className="cr-legend-row">
        <span className="cr-side-tag cr-side-ours" title={`${sides.ours} · ${t("staging.mergerOursStageTag")}`}>
          <span className="cr-side-mark" aria-hidden="true">−</span>
          <span className="cr-side-text">ours</span>
        </span>
        <span className="cr-legend-spacer" />
        <span className="cr-side-tag cr-side-theirs" title={`${sides.theirs} · ${t("staging.mergerTheirsStageTag")}`}>
          <span className="cr-side-mark" aria-hidden="true">+</span>
          <span className="cr-side-text">theirs</span>
        </span>
      </div>

      <div className="cr-diff-grid">
        <HighlightedPre
          parts={hl.a}
          side="ours"
          emptyLabel={missingOurs ? t("staging.mergerMissingSideOurs") : undefined}
        />
        <BlockActionRail block={block} choice={choice?.choice} onChoice={onChoice} />
        <HighlightedPre
          parts={hl.b}
          side="theirs"
          emptyLabel={missingTheirs ? t("staging.mergerMissingSideTheirs") : undefined}
        />
      </div>

      <details className="cr-base-fold" onClick={(e) => e.stopPropagation()}>
        <summary>{t("staging.mergerBaseFold")}</summary>
        {block.base ? <pre>{block.base}</pre> : <p className="cr-base-empty">{t("staging.mergerBaseEmpty")}</p>}
      </details>
    </article>
  );
}
