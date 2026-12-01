import type { CompareMessages } from "../zh-CN/compare";

/** compare 域英文资源；用 satisfies 保证与 zh-CN 的 key 结构同构。 */
const compare = {
  // Selection bar
  slotUnselected: "Not selected",
  slotBase: "Base",
  slotCompare: "Compare",
  clearSlot: "Clear {{title}}",
  barLabel: "Compare selection",
  swapSides: "Swap Base and Compare",
  slotWorktree: "Working tree",
  worktreeShort: "Working tree",
  useWorktree: "Fill this side with the working tree",
  worktreeSelected: "This side is already the working tree",
  worktreeBlocked: "The other side is already the working tree; both sides cannot use it",
  replaceWhichSide: "Replace which side?",
  newSelection: "New selection {{label}} ({{oid}})",
  replaceBase: "Replace Base",
  replaceCompare: "Replace Compare",
  cancel: "Cancel",

  // Branch compare dialog
  dialogTitle: "Compare refs",
  closeDialog: "Close ref compare",
  fieldBase: "Base (reference)",
  fieldCompare: "Compare (target)",
  groupLocal: "Local branches",
  groupRemote: "Remote branches",
  groupTags: "Tags",
  modeHint:
    "Compares with three-point diff by default (common ancestor of Base and Compare → Compare); you can switch to a two-point snapshot in the compare view.",
  sameBranchError: "Base and Compare cannot be the same ref.",
  sameCommitHint: "Both refs currently point to the same commit; the comparison will be empty.",
  currentBranchOption: "{{branch}} (current)",
  startCompare: "Start compare",

  // Result view
  noExternalTool: "No external tool configured",
  openWithTool: "Open with {{name}}",
  openCurrentFile: "Open current file with {{name}}",
  externalToolFallback: "external tool",
  computing: "Computing three-point comparison…",
  noCommonAncestor:
    "The two refs have no common ancestor (shallow / orphan repository); the comparison has fallen back to a two-point snapshot.",
  sameCommitTip:
    "Base and Compare point to the same commit ({{oid}}); there is no difference to show.",
  emptyThreeDot:
    "Three-point diff is empty: Compare introduces no file changes against the common ancestor (for example, Compare is an ancestor of Base, or both working trees have identical content).",
  switchToTwoDot: "Switch to a two-point snapshot to see the full difference between the two ends",
  pathFilter: "Path filter",
  pathFilterPlaceholder: "e.g. src/ or README.md",
  clearFilter: "Clear",
  changedFilesCount: "Changed files: {{n}}",
  selectTool: "Select external compare tool",
  statusFilter: "Filter by file status",
  filterAll: "All",
  filterEmpty: "No files match the current status filter.",
  externalWorktreeUnavailable:
    "The working tree side is not a commit; external tools are unavailable",

  // Result header
  modeGroup: "Compare mode",
  modeThreeDotHint: "git diff base...compare: shows only the changes of Compare against the common ancestor",
  modeTwoDotHint: "git diff base compare: shows the full snapshot difference between the two commits",
  modeWorktreeHint:
    "The working tree has no commit history, so there is no common ancestor; only a two-point snapshot is possible",
  modeThreeDotShort: "Branch changes (...)",
  modeTwoDotShort: "Full snapshot (..)",
  badgeFastForward: "Fast-forward",
  badgeBehind: "Behind",
  badgeDiverged: "Diverged",
  badgeSameCommit: "Identical",
  badgeNoAncestor: "No common ancestor",
  badgeTwoDot: "Snapshot",
  badgeWorktree: "Worktree",
  summaryFastForward: "{{compare}} is ahead of {{base}} by {{n}} commit(s)",
  summaryBehind: "{{compare}} is behind {{base}} by {{n}} commit(s)",
  summaryDiverged: "{{base}} only {{baseOnly}} · {{compare}} only {{compareOnly}}",
  summarySameCommit: "{{base}} and {{compare}} point to the same commit",
  summaryNoAncestor: "{{base}} and {{compare}} share no common ancestor (snapshot)",
  summarySnapshot: "Full snapshot difference: {{base}} → {{compare}}",
  mergeBaseLabel: "Merge base {{oid}}",
  mergeBaseHint: "Click to locate merge base {{oid}} in graph",
  mergeBaseHintWithSummary: "Merge base {{oid}}: {{summary}} (click to locate in graph)",
  bothChangedCount: "Both modified {{n}}",
  sideCounts: "Base only on left {{baseOnly}} · Compare only on right {{compareOnly}}",
  viewGraph: "View graph",
  openResults: "View compare",
  directoryDiff: "Compare directories",
  directoryDiffHint:
    "Export both commits' full directory trees to temporary folders and open them in the external tool",
  directoryDiffWorktreeHint:
    "The working tree side is not a commit, so a directory tree cannot be exported; compare two commits instead",

  // Commit list
  resizeHandle: "Resize commit list",
  resizeHint: "Drag to resize the commit list; double-click to reset",
  commitsWorktreeTitle: "Commits",
  worktreeNoCommits: "Working tree comparisons have no commit history.",
  commitSideTabs: "Switch unique commit side",
  commitsOnlyHint: "Commits unique to {{name}}",
  noSideCommits: "{{name}} has no unique commits relative to the common ancestor.",
  originBothShort: "Both",
  originBothHint: "Modified on both Base and Compare since the common ancestor",
  originCompareHint: "Modified only on {{name}} since the common ancestor",
  originBaseHint: "Modified only on {{name}} since the common ancestor",
  filterBoth: "Both modified ({{n}})",
  filterBothHint: "Show only files modified by both branches",
  viewTabsAria: "Compare view tabs",
  tabByCommits: "By commits ({{n}})",
  tabByFiles: "By files ({{n}})",
  commitExplorerAria: "Commit compare list; use Up and Down arrows to switch",
  commitGroupOnly: "Only in {{name}}",
  commitGroupEmpty: "No unique commits",
  selectCommitHint: "Select a commit on the left to inspect its files and diff.",
  loadingCommitDetail: "Loading commit details…",
  locateInGraph: "Locate in graph",
  hideEquivalent: "Hide equivalent ({{n}})",
  equivalentHint: "Patch-equivalent to {{oid}} on the other side (e.g. cherry-picked)",
  equivalentTag: "Equivalent {{oid}}",
  diffSideMergeBase: "Merge base {{oid}} (Base: {{base}})",

  // File list and diff pane
  changedFiles: "Changed files ({{n}})",
  filteredFilesCount: "Changed files {{shown}} / {{total}}",
  noFileChanges: "No file changes in this range.",
  loadingDiff: "Loading file diff…",
  selectFileHint: "Select a file on the left to view its diff.",

  // Loading errors
  repoChanged: "The repository state has changed; refresh and retry the comparison",
  refUnresolved: "The ref can no longer be resolved; re-select Base / Compare",
} satisfies CompareMessages;

export default compare;