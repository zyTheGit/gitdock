import { diffChars, type BlockChoice, type MergeBlock, type MergeSegment } from "./mergeBlocks";
import { BlockActionRail, HighlightedPre } from "./BlockActionRail";
import { useI18n } from "../../i18n";
import { choiceLabel } from "./mergerLabels";

interface FlowCompareViewProps {
  segments: MergeSegment[];
  resolutions: Record<number, { choice: BlockChoice; manual?: string }>;
  currentBlock: number;
  onSelectBlock: (id: number) => void;
  onChoice: (block: MergeBlock, choice: BlockChoice) => void;
  sides: { ours: string; theirs: string };
  missingOurs: boolean;
  missingTheirs: boolean;
}

/** Continuous two-column aligned view preserving full segment order. */
export function FlowCompareView({
  segments,
  resolutions,
  currentBlock,
  onSelectBlock,
  onChoice,
  sides,
  missingOurs,
  missingTheirs,
}: FlowCompareViewProps) {
  const { t } = useI18n();

  return (
    <div className="cr-flow-view">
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
      {segments.map((segment, index) => {
        if (segment.type === "common") {
          if (!segment.text) return null;
          return (
            <div key={`c-${index}`} className="cr-flow-common">
              <pre>{segment.text}</pre>
              <pre>{segment.text}</pre>
            </div>
          );
        }
        const { block } = segment;
        const hl = diffChars(block.ours, block.theirs);
        const applied = resolutions[block.id];
        const sourceLabel =
          block.nonConflict === "ours"
            ? t("staging.mergerBlockOursOnly")
            : block.nonConflict === "theirs"
              ? t("staging.mergerBlockTheirsOnly")
              : t("staging.mergerBlockConflict");
        const statusText = applied
          ? t("staging.mergerStateApplied", { choice: choiceLabel(t, applied.choice) })
          : block.nonConflict === "none"
            ? t("staging.mergerStatePending")
            : t("staging.mergerStateApplied", {
                choice: block.nonConflict === "ours" ? t("staging.mergerChoiceAutoOurs") : t("staging.mergerChoiceAutoTheirs"),
              });
        return (
          <section
            key={`b-${block.id}`}
            id={`cr-block-${block.id}`}
            className={`cr-flow-block${currentBlock === block.id ? " is-current" : ""}`}
            onClick={() => onSelectBlock(block.id)}
          >
            <div className="cr-flow-head">
              <span className="cr-block-no mono">#{block.id}</span>
              <span className={`cr-source-tag cr-source-${block.nonConflict}`}>{sourceLabel}</span>
              <span className={`cr-badge ${applied || block.nonConflict !== "none" ? "cr-status-saved" : "cr-status-unresolved"}`}>
                {statusText}
              </span>
              <BlockActionRail block={block} choice={applied?.choice} onChoice={onChoice} horizontal />
            </div>
            <div className="cr-flow-cols">
              <HighlightedPre parts={hl.a} side="ours" emptyLabel={missingOurs ? t("staging.mergerMissingSideOurs") : undefined} />
              <HighlightedPre parts={hl.b} side="theirs" emptyLabel={missingTheirs ? t("staging.mergerMissingSideTheirs") : undefined} />
            </div>
            <details className="cr-base-fold" onClick={(e) => e.stopPropagation()}>
              <summary>{t("staging.mergerBaseFold")}</summary>
              {block.base ? <pre>{block.base}</pre> : <p className="cr-base-empty">{t("staging.mergerBaseEmpty")}</p>}
            </details>
          </section>
        );
      })}
    </div>
  );
}
