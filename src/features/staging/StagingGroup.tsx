import { useMemo, useState, type DragEvent as ReactDragEvent, type MouseEvent as ReactMouseEvent } from "react";
import { Icon } from "../../assets/icons";
import { useI18n } from "../../i18n";
import { FileListModeToggle } from "../../shared/FileListModeToggle";
import { buildFileTree } from "../../shared/fileTree";
import type { FileListMode } from "../../shared/useFileListMode";
import { useTreeCollapse } from "../../shared/useTreeCollapse";
import type { StagingFileDto } from "../../shared/types";
import {
  StagingFileList,
  sideKey,
  stagingDragMime,
  type Side,
  type StagingDragPayload,
} from "./StagingFileList";

interface StagingGroupProps {
  side: Side;
  title: string;
  files: StagingFileDto[];
  checked: Record<string, boolean>;
  activePath: string | null;
  disabled: boolean;
  mode: FileListMode;
  onModeChange: (mode: FileListMode) => void;
  /** 暂存/取消暂存给定文件集合（所选或全部）。 */
  onMutate: (side: Side, paths: string[]) => void;
  /** 丢弃所选改动（破坏性）；仅未暂存一侧提供，未提供则不渲染该入口。 */
  onDiscardSelected?: (paths: string[]) => void;
  onToggleCheck: (side: Side, path: string) => void;
  onToggleCheckGroup: (side: Side, paths: string[], value: boolean) => void;
  onSelect: (file: StagingFileDto, side: Side) => void;
  onContextMenu: (event: ReactMouseEvent, side: Side, path: string) => void;
}

/** 暂存区单列：全选、所选/全部暂存、丢弃所选（仅未暂存）与文件列表（支持扁平/目录树两种展示）。 */
export function StagingGroup({
  side,
  title,
  files,
  checked,
  activePath,
  disabled,
  mode,
  onModeChange,
  onMutate,
  onDiscardSelected,
  onToggleCheck,
  onToggleCheckGroup,
  onSelect,
  onContextMenu,
}: StagingGroupProps) {
  const { t } = useI18n();
  const tree = useMemo(() => buildFileTree(files), [files]);
  const treeCollapse = useTreeCollapse(tree);
  const [dropTarget, setDropTarget] = useState(false);
  const otherSide: Side = side === "unstaged" ? "staged" : "unstaged";
  const otherMime = stagingDragMime(otherSide);

  // 跨列拖拽落点：只接受来自对侧的拖拽（types 在 dragover 阶段可读，内容在 drop 阶段可读）。
  const acceptsDrag = (event: ReactDragEvent<HTMLElement>) =>
    !disabled && event.dataTransfer.types.includes(otherMime);

  const onGroupDragOver = (event: ReactDragEvent<HTMLElement>) => {
    if (!acceptsDrag(event)) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (!dropTarget) {
      setDropTarget(true);
    }
  };

  const onGroupDragLeave = (event: ReactDragEvent<HTMLElement>) => {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) {
      return;
    }
    setDropTarget(false);
  };

  const onGroupDrop = (event: ReactDragEvent<HTMLElement>) => {
    setDropTarget(false);
    if (!acceptsDrag(event)) {
      return;
    }
    event.preventDefault();
    let payload: StagingDragPayload | null = null;
    try {
      payload = JSON.parse(event.dataTransfer.getData(otherMime)) as StagingDragPayload;
    } catch {
      payload = null;
    }
    if (payload && payload.side === otherSide && payload.paths.length > 0) {
      onMutate(payload.side, payload.paths);
    }
  };
  const selectedPaths = files
    .filter((file) => checked[sideKey(side, file.path)])
    .map((file) => file.path);
  const allChecked = files.length > 0 && selectedPaths.length === files.length;

  const allLabel = side === "unstaged" ? t("staging.stageAll") : t("staging.unstageAll");
  const selectAllLabel =
    side === "unstaged" ? t("staging.selectAllUnstagedFiles") : t("staging.selectAllStagedFiles");
  const selectedLabel =
    side === "unstaged"
      ? selectedPaths.length > 0
        ? t("staging.stageSelectedCount", { n: selectedPaths.length })
        : t("staging.stageSelected")
      : selectedPaths.length > 0
        ? t("staging.unstageSelectedCount", { n: selectedPaths.length })
        : t("staging.unstageSelected");

  return (
    <section
      className={[
        "staging-group",
        files.length === 0 ? "is-empty" : "",
        dropTarget ? "is-drop-target" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      aria-label={title}
      onDragOver={onGroupDragOver}
      onDragLeave={onGroupDragLeave}
      onDrop={onGroupDrop}
    >
      <header className="staging-group-head">
        <label className="staging-group-check">
          <input
            type="checkbox"
            checked={allChecked}
            disabled={files.length === 0 || disabled}
            onChange={(event) => onToggleCheckGroup(side, files.map((file) => file.path), event.target.checked)}
            aria-label={selectAllLabel}
          />
          <strong>{title}</strong>
        </label>
        <span className="muted">{files.length}</span>
        <FileListModeToggle
          mode={mode}
          onChange={onModeChange}
          treeActions={treeCollapse.actions}
          className="staging-mode-toggle"
        />
        <div className="staging-group-actions">
          <button
            disabled={selectedPaths.length === 0 || disabled}
            onClick={() => onMutate(side, selectedPaths)}
          >
            {selectedLabel}
          </button>
          <button
            disabled={files.length === 0 || disabled}
            onClick={() => onMutate(side, files.map((file) => file.path))}
          >
            {allLabel}
          </button>
          {onDiscardSelected && selectedPaths.length > 0 && (
            <button
              type="button"
              className="staging-group-icon-action danger"
              disabled={disabled}
              title={t("staging.discardSelectedCount", { n: selectedPaths.length })}
              aria-label={t("staging.discardSelectedCount", { n: selectedPaths.length })}
              onClick={() => onDiscardSelected(selectedPaths)}
            >
              <Icon name="trash" />
            </button>
          )}
        </div>
      </header>
      {files.length === 0 ? (
        <p className="staging-empty muted">
          {side === "staged" ? t("staging.emptyStaged") : t("staging.emptyUnstaged")}
        </p>
      ) : (
        <StagingFileList
          side={side}
          files={files}
          mode={mode}
          tree={tree}
          collapsedDirs={treeCollapse.collapsedDirs}
          onToggleDir={treeCollapse.toggleDir}
          activePath={activePath}
          checked={checked}
          disabled={disabled}
          onSelect={onSelect}
          onToggleCheck={onToggleCheck}
          onToggleCheckGroup={onToggleCheckGroup}
          onRowAction={(fileSide, path) => onMutate(fileSide, [path])}
          onRowContextMenu={onContextMenu}
        />
      )}
    </section>
  );
}
