import type { SVGProps } from "react";

import type { IconSpec } from "./types";
import { terminalStatus } from "./terminal-status";
import { commandLog } from "./command-log";
import { search } from "./search";
import { stage } from "./stage";
import { compare } from "./compare";
import { terminal } from "./terminal";
import { settings } from "./settings";
import { refresh } from "./refresh";
import { fileList } from "./file-list";
import { treeView } from "./tree-view";
import { splitView } from "./split-view";
import { unifiedView } from "./unified-view";
import { wrap } from "./wrap";
import { whitespace } from "./whitespace";
import { expand } from "./expand";
import { expandAll } from "./expand-all";
import { restore } from "./restore";
import { zoomOut } from "./zoom-out";
import { zoomIn } from "./zoom-in";
import { shell } from "./shell";
import { fullscreen } from "./fullscreen";
import { fullscreenRestore } from "./fullscreen-restore";
import { collapse } from "./collapse";
import { collapseAll } from "./collapse-all";
import { chevronDown } from "./chevron-down";
import { play } from "./play";
import { stop } from "./stop";
import { cloudDownload } from "./cloud-download";
import { download } from "./download";
import { upload } from "./upload";
import { copy } from "./copy";
import { trash } from "./trash";
import { check } from "./check";
import { rocket } from "./rocket";
import { palette } from "./palette";
import { sidebar } from "./sidebar";
import { sidebarCollapsed } from "./sidebar-collapsed";
import { keyboard } from "./keyboard";
import { gitBranch } from "./git-branch";
import { branch } from "./branch";
import { remote } from "./remote";
import { tag } from "./tag";
import { info } from "./info";
import { close } from "./close";
import { plus } from "./plus";
import { minus } from "./minus";
import { swap } from "./swap";
import { dock } from "./dock";

/**
 * 应用内所有 SVG 图标的注册表。单个图标定义在同目录的独立文件中；图标统一
 * 使用 currentColor 描边，颜色由外层控件的语义令牌决定。
 */
const ICONS = {
  terminalStatus,
  commandLog,
  search,
  stage,
  compare,
  terminal,
  settings,
  refresh,
  fileList,
  treeView,
  splitView,
  unifiedView,
  wrap,
  whitespace,
  expand,
  expandAll,
  restore,
  zoomOut,
  zoomIn,
  shell,
  fullscreen,
  fullscreenRestore,
  collapse,
  collapseAll,
  chevronDown,
  play,
  stop,
  cloudDownload,
  download,
  upload,
  copy,
  trash,
  check,
  rocket,
  palette,
  sidebar,
  sidebarCollapsed,
  keyboard,
  gitBranch,
  branch,
  remote,
  tag,
  info,
  close,
  plus,
  minus,
  swap,
  dock,
} satisfies Record<string, IconSpec>;

export type IconName = keyof typeof ICONS;

interface IconProps extends Omit<SVGProps<SVGSVGElement>, "children" | "name"> {
  name: IconName;
}

export function Icon({ name, ...rest }: IconProps) {
  const { viewBox, strokeWidth, children } = ICONS[name];
  return (
    <svg
      viewBox={viewBox}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...rest}
    >
      {children}
    </svg>
  );
}
