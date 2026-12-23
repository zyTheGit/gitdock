import {
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Icon } from "../../assets/icons";
import { useI18n } from "../../i18n";
import {
  collectFiles,
  flattenVisibleTree,
  type FileTreeNode,
  type FileTreeRow,
} from "../../shared/fileTree";
import { STATUS_LETTER, statusLabelKey } from "../../shared/fileStatus";
import type { StagingFileDto } from "../../shared/types";
import type { FileListMode } from "../../shared/useFileListMode";
import { splitPathTail } from "./pathEllipsis";

/** 暂存区列别：未暂存或已暂存。 */
export type Side = "staged" | "unstaged";

/** 勾选状态的键：同一路径可能在两列各自出现，勾选状态按列隔离。 */
export const sideKey = (side: Side, path: string) => `${side}:${path}`;

/** 跨列拖拽的 dataTransfer 类型：载荷为源列 + 路径集合，落点列据此判定并调用对应 mutate。 */
export const STAGING_DRAG_MIME = "application/x-gitdock-staging-file";
export interface StagingDragPayload {
  side: Side;
  paths: string[];
}

/** 按源列区分 MIME：dragover 阶段只能读 types 不能读内容，靠类型即可判断是否可落下。 */
export const stagingDragMime = (side: Side) => `${STAGING_DRAG_MIME}-${side}`;

// 行高初值（12px 文本 + 上下 padding）；文本行高随字体而定，
// 首帧后由 measureElement 按实际渲染高度修正。
const ROW_ESTIMATE = 24;
const LIST_OVERSCAN = 10;

function pathLabel(file: StagingFileDto): string {
  return file.old_path && file.old_path !== file.path
    ? `${file.old_path} → ${file.path}`
    : file.path;
}

interface StagingFileListProps {
  side: Side;
  files: StagingFileDto[];
  mode: FileListMode;
  tree: FileTreeNode<StagingFileDto>[];
  collapsedDirs: ReadonlySet<string>;
  onToggleDir: (path: string) => void;
  /** 当前列选中的文件路径（与另一列的选择互不影响）。 */
  activePath: string | null;
  checked: Record<string, boolean>;
  disabled: boolean;
  onSelect: (file: StagingFileDto, side: Side) => void;
  onToggleCheck: (side: Side, path: string) => void;
  /** 目录行勾选：一次切换该目录下全部文件的勾选状态。 */
  onToggleCheckGroup?: (side: Side, paths: string[], value: boolean) => void;
  onRowAction: (side: Side, path: string) => void;
  /** 文件行右键：由调用方决定菜单项（扁平与目录树两种形态共用）。 */
  onRowContextMenu?: (event: ReactMouseEvent, side: Side, path: string) => void;
}

/** 暂存区单列文件列表：虚拟化渲染，未暂存/已暂存两列各自实例化、独立滚动。 */
export function StagingFileList({
  side,
  files,
  mode,
  tree,
  collapsedDirs,
  onToggleDir,
  activePath,
  checked,
  disabled,
  onSelect,
  onToggleCheck,
  onToggleCheckGroup,
  onRowAction,
  onRowContextMenu,
}: StagingFileListProps) {
  const { t } = useI18n();
  const rows = useMemo<FileTreeRow<StagingFileDto>[]>(() => {
    if (mode === "tree") {
      return flattenVisibleTree(tree, collapsedDirs);
    }
    return files.map((file) => ({
      kind: "file",
      key: `f:${file.path}`,
      path: file.path,
      name: file.path,
      depth: 0,
      item: file,
      dirPath: "",
    }));
  }, [mode, tree, files, collapsedDirs]);

  // 目录路径 → 其下全部文件路径，供目录行三态勾选与整目录暂存使用。
  const dirPaths = useMemo(() => {
    const map = new Map<string, string[]>();
    const walk = (nodes: FileTreeNode<StagingFileDto>[]) => {
      for (const node of nodes) {
        if (node.kind !== "dir") {
          continue;
        }
        map.set(
          node.path,
          collectFiles(node).map((file) => file.path),
        );
        walk(node.children);
      }
    };
    walk(tree);
    return map;
  }, [tree]);

  const scrollRef = useRef<HTMLDivElement>(null);
  // Shift 范围勾选的锚点路径（按路径而非下标记录，列表过滤/重排后仍准确）。
  const anchorPathRef = useRef<string | null>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_ESTIMATE,
    overscan: LIST_OVERSCAN,
    getItemKey: (index) => rows[index]?.key ?? index,
  });
  const action = side === "unstaged" ? t("staging.actionStage") : t("staging.actionUnstage");
  const [draggingKey, setDraggingKey] = useState<string | null>(null);

  // 跨列拖动：载荷 = 源列 + 路径集合。拖拽已勾选的某个文件时携带全部所选，
  // 否则只拖当前这一行；目录行（树模式）拖动其下全部文件。
  const beginDrag = (event: ReactDragEvent, key: string, dragPaths: string[]) => {
    if (disabled || dragPaths.length === 0) {
      event.preventDefault();
      return;
    }
    const payload: StagingDragPayload = { side, paths: dragPaths };
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(stagingDragMime(side), JSON.stringify(payload));
    // 附件文本载荷：兼容不支持自定义 MIME 的 WebView，也便于外部识别拖拽内容。
    event.dataTransfer.setData("text/plain", dragPaths.join("\n"));
    setDraggingKey(key);
  };

  const endDrag = () => setDraggingKey(null);

  const checkedPaths = files
    .filter((file) => checked[sideKey(side, file.path)])
    .map((file) => file.path);

  const fileMeta = (file: StagingFileDto) => {
    // 未跟踪已由状态列 U 字母表达（tooltip 显示「未跟踪」），不再重复占一行尾文本宽度。
    if (file.untracked) {
      return null;
    }
    if (file.gitlink) {
      return <span className="muted">{t("staging.submodule")}</span>;
    }
    if (file.binary) {
      return <span className="muted">{t("staging.binary")}</span>;
    }
    return (
      <>
        <span className="diff-add">+{file.additions}</span>
        <span className="diff-del">-{file.deletions}</span>
      </>
    );
  };

  const renderDirRow = (row: Extract<FileTreeRow<StagingFileDto>, { kind: "dir" }>) => {
    const paths = dirPaths.get(row.path) ?? [];
    const selected = paths.filter((path) => checked[sideKey(side, path)]);
    const allChecked = paths.length > 0 && selected.length === paths.length;
    const someChecked = selected.length > 0 && !allChecked;
    return (
      <div
        className={draggingKey === `dir:${row.path}` ? "staging-row staging-dir-row is-dragging" : "staging-row staging-dir-row"}
        style={{ paddingLeft: 6 + row.depth * 12 }}
        draggable={!disabled}
        onDragStart={(event) => beginDrag(event, `dir:${row.path}`, paths)}
        onDragEnd={endDrag}
      >
        {onToggleCheckGroup && (
          <input
            className="staging-check"
            type="checkbox"
            checked={allChecked}
            disabled={disabled || paths.length === 0}
            ref={(node) => {
              if (node) {
                node.indeterminate = someChecked;
              }
            }}
            onChange={(event) => onToggleCheckGroup(side, paths, event.target.checked)}
            onClick={(event) => event.stopPropagation()}
            aria-label={t("staging.selectDirFiles", { path: row.path })}
          />
        )}
        <button
          className="staging-dir-toggle"
          aria-expanded={!collapsedDirs.has(row.path)}
          onClick={() => onToggleDir(row.path)}
          title={row.path}
        >
          <Icon name="chevronDown" className="file-tree-chevron" />
          <span className="staging-path mono">{row.name}</span>
          <span className="staging-stats muted">{row.fileCount}</span>
        </button>
      </div>
    );
  };

  // Shift 点击复选框：在捕获阶段拦截原生单次切换，改为按当前复选框目标状态批量勾选区间。
  const onCheckClickCapture = (event: ReactMouseEvent, file: StagingFileDto, isChecked: boolean) => {
    if (!event.shiftKey || !anchorPathRef.current || !onToggleCheckGroup) {
      anchorPathRef.current = file.path;
      return;
    }
    const anchorPos = fileRows.findIndex((entry) => entry.file.path === anchorPathRef.current);
    const pos = fileRows.findIndex((entry) => entry.file.path === file.path);
    if (anchorPos < 0 || pos < 0 || anchorPos === pos) {
      anchorPathRef.current = file.path;
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const range = fileRows
      .slice(Math.min(anchorPos, pos), Math.max(anchorPos, pos) + 1)
      .map((entry) => entry.file.path);
    onToggleCheckGroup(side, range, !isChecked);
  };

  const renderFileRow = (row: Extract<FileTreeRow<StagingFileDto>, { kind: "file" }>) => {
    const file = row.item;
    const active = activePath === file.path;
    const isChecked = Boolean(checked[sideKey(side, file.path)]);
    const dragPaths = isChecked && checkedPaths.length > 0 ? checkedPaths : [file.path];
    const parts = mode === "flat" ? splitPathTail(file.path) : null;
    return (
      <div
        className={[
          "staging-row",
          active ? "active" : "",
          draggingKey === `file:${file.path}` ? "is-dragging" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        style={mode === "tree" ? { paddingLeft: 6 + row.depth * 12 } : undefined}
        draggable={!disabled}
        onDragStart={(event) => beginDrag(event, `file:${file.path}`, dragPaths)}
        onDragEnd={endDrag}
        onClick={() => onSelect(file, side)}
        onDoubleClick={() => {
          if (!disabled) {
            onRowAction(side, file.path);
          }
        }}
        onContextMenu={
          onRowContextMenu ? (event) => onRowContextMenu(event, side, file.path) : undefined
        }
      >
        <input
          className="staging-check"
          type="checkbox"
          checked={isChecked}
          onChange={() => onToggleCheck(side, file.path)}
          onClickCapture={(event) => onCheckClickCapture(event, file, isChecked)}
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
          aria-label={t("staging.selectFile", { path: file.path })}
        />
        <span
          className={`file-status ${file.untracked ? "file-status-untracked" : `file-status-${file.status}`}`}
          title={file.untracked ? t("staging.untracked") : t(statusLabelKey(file.status))}
        >
          {file.untracked ? "U" : STATUS_LETTER[file.status]}
        </span>
        <span
          className={parts?.head ? "staging-path mono is-split" : "staging-path mono"}
          title={pathLabel(file)}
        >
          {parts?.head ? (
            <>
              <span className="staging-path-head">{parts.head}</span>
              <span className="staging-path-tail">{parts.tail}</span>
            </>
          ) : mode === "tree" ? (
            row.name
          ) : (
            pathLabel(file)
          )}
        </span>
        <span className="staging-stats">{fileMeta(file)}</span>
        <button
          type="button"
          className="staging-row-action"
          disabled={disabled}
          title={action}
          aria-label={`${action}: ${file.path}`}
          onClick={(event) => {
            event.stopPropagation();
            onRowAction(side, file.path);
          }}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          <Icon name={side === "unstaged" ? "plus" : "minus"} />
        </button>
      </div>
    );
  };

  const fileRows = useMemo(
    () =>
      rows.flatMap((row, index) =>
        row.kind === "file" ? [{ index, file: row.item }] : [],
      ),
    [rows],
  );

  const onListKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (fileRows.length === 0) {
      return;
    }
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName;
    if (tag === "TEXTAREA") {
      return;
    }
    const onControl = tag === "INPUT" || tag === "BUTTON";
    const currentPos = activePath
      ? fileRows.findIndex((entry) => entry.file.path === activePath)
      : -1;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const nextPos =
        currentPos < 0
          ? delta > 0
            ? 0
            : fileRows.length - 1
          : Math.max(0, Math.min(fileRows.length - 1, currentPos + delta));
      const picked = fileRows[nextPos];
      if (!picked) {
        return;
      }
      onSelect(picked.file, side);
      virtualizer.scrollToIndex(picked.index, { align: "auto" });
      // 焦点落在复选框/按钮上时收回列表容器：暂存后行被卸载也不会把焦点丢到 body。
      if (onControl) {
        scrollRef.current?.focus({ preventScroll: true });
      }
      if (event.shiftKey && onToggleCheckGroup) {
        const anchorPos = anchorPathRef.current
          ? fileRows.findIndex((entry) => entry.file.path === anchorPathRef.current)
          : -1;
        const fromPos = anchorPos >= 0 ? anchorPos : Math.max(0, currentPos);
        anchorPathRef.current = fileRows[fromPos]?.file.path ?? picked.file.path;
        const range = fileRows
          .slice(Math.min(fromPos, nextPos), Math.max(fromPos, nextPos) + 1)
          .map((entry) => entry.file.path);
        onToggleCheckGroup(side, range, true);
      } else if (!event.shiftKey) {
        anchorPathRef.current = picked.file.path;
      }
      return;
    }

    // 复选框/按钮上的空格与回车保留原生行为（切勾选、触发按钮）。
    if (onControl) {
      return;
    }
    if (event.key === " " && currentPos >= 0) {
      event.preventDefault();
      onToggleCheck(side, fileRows[currentPos].file.path);
      anchorPathRef.current = fileRows[currentPos].file.path;
      return;
    }
    if (event.key === "Enter" && currentPos >= 0) {
      event.preventDefault();
      if (!disabled) {
        onRowAction(side, fileRows[currentPos].file.path);
      }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a" && onToggleCheckGroup) {
      event.preventDefault();
      onToggleCheckGroup(
        side,
        fileRows.map((entry) => entry.file.path),
        true,
      );
    }
  };

  return (
    <div className="staging-list" ref={scrollRef} tabIndex={0} onKeyDown={onListKeyDown}>
      <ul className="staging-list-inner" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((item) => {
          const row = rows[item.index];
          if (!row) {
            return null;
          }
          return (
            <li
              key={item.key}
              data-index={item.index}
              ref={(node) => virtualizer.measureElement(node)}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${item.start}px)`,
              }}
            >
              {row.kind === "dir" ? renderDirRow(row) : renderFileRow(row)}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
