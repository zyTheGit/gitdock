import { Icon } from "../assets/icons";
import { useI18n } from "../i18n";
import type { FileListMode } from "./useFileListMode";
import type { TreeCollapseActions } from "./useTreeCollapse";

interface FileListModeToggleProps {
  mode: FileListMode;
  onChange: (mode: FileListMode) => void;
  treeActions?: TreeCollapseActions;
  className?: string;
}

/**
 * 「扁平列表 / 目录树」切换按钮组；处于目录树且存在目录节点时，
 * 紧邻渲染「全部展开 / 全部折叠」快捷控制。
 */
export function FileListModeToggle({
  mode,
  onChange,
  treeActions,
  className,
}: FileListModeToggleProps) {
  const { t } = useI18n();
  const options = [
    { value: "flat", icon: "fileList", label: t("common.fileListModeFlat") },
    { value: "tree", icon: "treeView", label: t("common.fileListModeTree") },
  ] as const;

  return (
    <div className={["file-list-controls", className].filter(Boolean).join(" ")}>
      {mode === "tree" && treeActions?.hasDirs && (
        <div
          className="view-toggle file-tree-actions"
          role="group"
          aria-label={t("common.fileTreeActionsLabel")}
        >
          <button
            type="button"
            disabled={!treeActions.canExpandAll}
            onClick={treeActions.onExpandAll}
            title={t("common.fileTreeExpandAll")}
            aria-label={t("common.fileTreeExpandAll")}
          >
            <Icon name="expandAll" />
          </button>
          <button
            type="button"
            disabled={!treeActions.canCollapseAll}
            onClick={treeActions.onCollapseAll}
            title={t("common.fileTreeCollapseAll")}
            aria-label={t("common.fileTreeCollapseAll")}
          >
            <Icon name="collapseAll" />
          </button>
        </div>
      )}
      <div
        className="view-toggle file-list-toggle"
        role="group"
        aria-label={t("common.fileListModeLabel")}
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={mode === option.value ? "active" : ""}
            onClick={() => onChange(option.value)}
            title={option.label}
            aria-label={option.label}
            aria-pressed={mode === option.value}
          >
            <Icon name={option.icon} />
          </button>
        ))}
      </div>
    </div>
  );
}
