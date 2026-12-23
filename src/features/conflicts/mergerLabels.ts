import type { useI18n } from "../../i18n";
import type { ConflictKind } from "../../shared/types";
import type { BlockChoice } from "./mergeBlocks";
import type { ConflictDisplayState } from "./conflictDisplayState";

type Translate = ReturnType<typeof useI18n>["t"];

export function kindLabel(t: Translate, kind: ConflictKind): string {
  switch (kind) {
    case "text":
      return t("staging.mergerKindText");
    case "binary":
      return t("staging.mergerKindBinary");
    case "add_add":
      return t("staging.mergerKindAddAdd");
    case "delete_modify":
      return t("staging.mergerKindDeleteModify");
    case "rename":
      return t("staging.mergerKindRename");
    case "type_change":
      return t("staging.mergerKindTypeChange");
    case "other":
      return t("staging.mergerKindOther");
  }
}

export function statusLabel(t: Translate, state: ConflictDisplayState): string {
  switch (state) {
    case "unresolved":
      return t("staging.mergerStatusUnresolved");
    case "dirty":
      return t("staging.mergerStatusDirty");
    case "saved":
      return t("staging.mergerStatusSaved");
    case "resolved":
      return t("staging.mergerStatusResolved");
    case "external":
      return t("staging.mergerStatusExternal");
  }
}

export function choiceLabel(t: Translate, choice: BlockChoice): string {
  switch (choice) {
    case "ours":
      return t("staging.mergerChoiceOurs");
    case "theirs":
      return t("staging.mergerChoiceTheirs");
    case "both":
      return t("staging.mergerChoiceBoth");
    case "base":
      return t("staging.mergerChoiceBase");
    case "manual":
      return t("staging.mergerChoiceManual");
  }
}
