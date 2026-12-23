import type { ReactNode } from "react";
import { useI18n } from "../../i18n";
import { IconBoth, IconLayers, IconLeft, IconPencil, IconRight } from "./ConflictIcons";
import type { BlockChoice, MergeBlock } from "./mergeBlocks";

interface RailProps {
  block: MergeBlock;
  choice?: BlockChoice;
  onChoice: (block: MergeBlock, choice: BlockChoice) => void;
  horizontal?: boolean;
  disabled?: boolean;
}

export function BlockActionRail({ block, choice, onChoice, horizontal, disabled }: RailProps) {
  const { t } = useI18n();
  const items: Array<{
    id: BlockChoice;
    label: string;
    icon: ReactNode;
    extraDisabled?: boolean;
    extraClass?: string;
  }> = [
    {
      id: "ours",
      label: t("staging.mergerApplyOursTip"),
      icon: <IconLeft />,
      extraClass: "cr-rail-ours",
    },
    {
      id: "theirs",
      label: t("staging.mergerApplyTheirsTip"),
      icon: <IconRight />,
      extraClass: "cr-rail-theirs",
    },
    {
      id: "both",
      label: t("staging.mergerApplyBothTip"),
      icon: <IconBoth />,
    },
    {
      id: "base",
      label: block.base ? t("staging.mergerApplyBaseTip") : t("staging.mergerBaseEmpty"),
      icon: <IconLayers />,
      extraDisabled: block.base.length === 0,
    },
    {
      id: "manual",
      label: t("staging.mergerApplyManualTip"),
      icon: <IconPencil />,
    },
  ];

  return (
    <div
      className={`cr-action-rail${horizontal ? " is-horizontal" : ""}`}
      role="group"
      aria-label={t("staging.mergerBlockTitle", { id: block.id })}
      onClick={(event) => event.stopPropagation()}
    >
      {items.map((item) => (
        <button
          type="button"
          key={item.id}
          className={`cr-rail-btn${item.extraClass ? ` ${item.extraClass}` : ""}${choice === item.id ? " is-applied" : ""}`}
          disabled={disabled || item.extraDisabled}
          title={item.label}
          aria-label={item.label}
          data-tip={item.label}
          onClick={() => onChoice(block, item.id)}
        >
          {item.icon}
        </button>
      ))}
    </div>
  );
}

interface HighlightedPreProps {
  parts: Array<{ text: string; changed: boolean }>;
  side: "ours" | "theirs";
  emptyLabel?: string;
}

export function HighlightedPre({ parts, side, emptyLabel }: HighlightedPreProps) {
  return (
    <pre className={`cr-code-pane cr-pane-${side}`}>
      {parts.length === 0 ? (
        <span className="cr-empty-pane">{emptyLabel}</span>
      ) : (
        parts.map((part, index) =>
          part.changed ? (
            <mark key={index} className={side === "ours" ? "cr-hl-ours" : "cr-hl-theirs"}>
              {part.text}
            </mark>
          ) : (
            <span key={index}>{part.text}</span>
          ),
        )
      )}
    </pre>
  );
}
