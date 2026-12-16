import { useEffect, useMemo, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useI18n } from "../../i18n";
import { Icon } from "../../assets/icons";
import { consumeEsc, isEscConsumed } from "../../shared/esc";
import type { CommitSummaryDto, RepoStateDto, GraphScope } from "../../shared/types";
import type { RemoteActions as RemoteActionsState } from "../../app/useRemoteActions";
import type { ScrollRestore } from "../../app/useRepoTabState";
import { FetchPruneDialog } from "../repository/FetchPruneDialog";
import { PushUpstreamDialog } from "../repository/PushUpstreamDialog";
import { BranchFilterPicker } from "./BranchFilterPicker";
import { GraphList } from "./GraphList";
import { RemoteActions } from "./RemoteActions";
import { useCommitSelection } from "./useCommitSelection";
import type { GraphLoader } from "./useGraph";

interface GraphPaneProps {
  repo: RepoStateDto;
  scope: GraphScope;
  firstParent: boolean;
  compareRefs?: [string, string] | null;
  onScopeChange: (scope: GraphScope) => void;
  onFirstParentChange: (value: boolean) => void;
  graph: GraphLoader;
  selectedOid: string | null;
  focusedOid?: string | null;
  focusSeq?: number | null;
  onSelect: (oid: string) => void;
  onCtrlSelect?: (commit: CommitSummaryDto) => void;
  onContextMenu?: (
    event: MouseEvent,
    commit: CommitSummaryDto,
    selectedCommits: CommitSummaryDto[],
  ) => void;
  remote: RemoteActionsState;
  /** 打开 Reflog 恢复视图（只读弹窗，ADR-0029）；入口放在图谱工具栏。 */
  onOpenReflog: () => void;
  /** 写操作是否全局禁用（忙碌/中断态/bare/不支持的 Git 版本）。 */
  writeDisabled?: boolean;
  onSingleCherryPick?: (commit: CommitSummaryDto) => void;
  onSingleRevert?: (commit: CommitSummaryDto) => void;
  onBatchCherryPick?: (commits: CommitSummaryDto[]) => void;
  onBatchRevert?: (commits: CommitSummaryDto[]) => void;
  onCompareCommits?: (base: CommitSummaryDto, compare: CommitSummaryDto) => void;
  /** 写操作成功后刷新仓库快照与图谱（与 App 的 stagingMutated 一致）。 */
  onMutated: (message: string) => Promise<void>;
  /** 标签切换的滚动恢复与偏移上报（ADR-0032）；由 useRepoTabState 提供。 */
  scrollRestore?: ScrollRestore;
}

export function GraphPane({
  repo,
  scope,
  firstParent,
  compareRefs = null,
  onScopeChange,
  onFirstParentChange,
  graph,
  selectedOid,
  focusedOid,
  focusSeq,
  onSelect,
  onCtrlSelect,
  onContextMenu,
  remote,
  onOpenReflog,
  writeDisabled = false,
  onSingleCherryPick,
  onSingleRevert,
  onBatchCherryPick,
  onBatchRevert,
  onCompareCommits,
  onMutated,
  scrollRestore,
}: GraphPaneProps) {
  const { t } = useI18n();
  const [pruneOpen, setPruneOpen] = useState(false);
  const [batchMode, setBatchMode] = useState(false);
  const localBranches = repo.refs.filter((ref) => ref.kind === "local_branch");
  const remoteBranches = repo.refs.filter((ref) => ref.kind === "remote_branch");
  const tags = repo.refs.filter((ref) => ref.kind === "tag");
  const { view, loading, loadingMore, error } = graph;

  // 选择顺序按当前视图行序：锚点在前、Shift 点击的目标在后；点选则按点击顺序。
  const orderedOids = useMemo(
    () => view.rows.map((row) => row.commit?.oid ?? row.layout.oid),
    [view.rows],
  );
  const selection = useCommitSelection(orderedOids);
  const clearSelection = selection.clear;
  const isBatchActive = batchMode || selection.oids.length > 0;
  const selectedCommits = useMemo(() => {
    if (selection.oids.length === 0) {
      return [];
    }
    const byOid = new Map(
      view.rows.flatMap((row) => (row.commit ? [[row.commit.oid, row.commit] as const] : [])),
    );
    return selection.oids
      .map((oid) => byOid.get(oid))
      .filter((commit): commit is CommitSummaryDto => commit !== undefined);
  }, [selection.oids, view.rows]);

  const headOid = repo.head.oid ?? null;
  useEffect(() => {
    clearSelection();
    setBatchMode(false);
  }, [view.viewKey, headOid, clearSelection]);

  const exitBatchMode = () => {
    clearSelection();
    setBatchMode(false);
  };

  const handlePaneKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape" || isEscConsumed(event.nativeEvent)) {
      return;
    }
    if (!batchMode && selection.oids.length === 0) {
      return;
    }
    consumeEsc(event.nativeEvent);
    exitBatchMode();
  };

  return (
    <section className="graph-pane" onKeyDown={handlePaneKeyDown}>
      <div className="graph-toolbar">
        <div className="scope-tabs">
          <button
            className={scope.kind === "head" ? "active" : ""}
            onClick={() => onScopeChange({ kind: "head" })}
          >
            {t("graph.scopeHead")}
          </button>
          <button
            className={scope.kind === "local_branches" ? "active" : ""}
            title={t("graph.scopeLocalBranchesTitle")}
            onClick={() => onScopeChange({ kind: "local_branches" })}
          >
            {t("graph.scopeLocalBranches")}
          </button>
          <button
            className={scope.kind === "all" ? "active" : ""}
            onClick={() => onScopeChange({ kind: "all" })}
          >
            {t("graph.scopeAll")}
          </button>
        </div>

        <BranchFilterPicker
          scope={scope}
          compareRefs={compareRefs}
          localBranches={localBranches}
          remoteBranches={remoteBranches}
          tags={tags}
          onScopeChange={onScopeChange}
        />

        <button
          type="button"
          className={
            firstParent ? "graph-first-parent-toggle active" : "graph-first-parent-toggle"
          }
          aria-pressed={firstParent}
          title={t("graph.firstParentToggleTitle")}
          onClick={() => onFirstParentChange(!firstParent)}
        >
          {t("graph.firstParentToggle")}
        </button>

        <span className="graph-count muted">
          {view.hasMore
            ? t("graph.rowCountMore", { n: view.rows.length })
            : t("graph.rowCountAll", { n: view.rows.length })}
        </span>
        <button
          type="button"
          className={isBatchActive ? "graph-batch-toggle active" : "graph-batch-toggle"}
          aria-pressed={isBatchActive}
          title={t("graph.batchModeToggleTitle")}
          onClick={() => {
            if (isBatchActive) {
              exitBatchMode();
            } else {
              setBatchMode(true);
            }
          }}
        >
          {t("graph.batchModeToggle")}
        </button>
        <button
          className="graph-recovery"
          title={t("graph.reflogOpenTitle")}
          aria-label={t("graph.reflogOpen")}
          onClick={onOpenReflog}
        >
          <Icon name="restore" />
        </button>
        <RemoteActions
          remote={remote}
          disabled={pruneOpen || remote.upstream !== null}
          onFetchPrune={() => setPruneOpen(true)}
        />
      </div>

      {error && <div className="banner danger">{error}</div>}
      {remote.error && (
        <div className="banner danger" role="alert">
          <span className="banner-text">{remote.error}</span>
          <div className="banner-actions">
            <button className="link" onClick={remote.clearError}>
              {t("common.close")}
            </button>
          </div>
        </div>
      )}

      <div className="graph-scroll">
        <GraphList
          view={view}
          loading={loading}
          loadingMore={loadingMore}
          selectedOid={selectedOid}
          selectedOids={selection.oids}
          batchMode={batchMode}
          focusedOid={focusedOid}
          focusSeq={focusSeq}
          scrollRestore={
            scrollRestore
              ? {
                  top: scrollRestore.top,
                  ownerPath: repo.path,
                  loadedPath: graph.loadedRepo,
                  onConsumed: scrollRestore.onConsumed,
                }
              : null
          }
          onScrollTop={scrollRestore?.onScroll}
          onSelect={(oid) => {
            if (!isBatchActive) {
              clearSelection();
            }
            selection.setAnchor(oid);
            onSelect(oid);
          }}
          onRangeSelect={(oid) => {
            selection.selectRange(oid);
            if (selectedOid !== null) {
              onSelect(oid);
            }
          }}
          onToggleSelect={(oid, options) => {
            selection.toggle(oid, options);
            if (selectedOid !== null) {
              onSelect(oid);
            }
          }}
          onCtrlSelect={onCtrlSelect}
          onContextMenu={onContextMenu}
          selectionIndexOf={selection.indexOf}
          onLoadMore={() => void graph.loadMore()}
        />
      </div>

      {(batchMode || selectedCommits.length >= 1) && (
        <div className="graph-batch-bar" role="region" aria-label={t("graph.batchBarAria")}>
          <span className="graph-batch-count">
            {selectedCommits.length > 0
              ? t("graph.batchSelectedCount", { n: selectedCommits.length })
              : t("graph.batchEmptyHint")}
          </span>
          <div className="graph-batch-actions">
            {selectedCommits.length === 2 && onCompareCommits && (
              <button
                type="button"
                onClick={() => onCompareCommits(selectedCommits[0], selectedCommits[1])}
              >
                {t("graph.batchCompareTwo")}
              </button>
            )}
            {selectedCommits.length === 1 && onSingleCherryPick && (
              <button
                type="button"
                disabled={writeDisabled}
                onClick={() => onSingleCherryPick(selectedCommits[0])}
              >
                {t("graph.menuCherryPick")}
              </button>
            )}
            {selectedCommits.length >= 2 && onBatchCherryPick && (
              <button
                type="button"
                disabled={writeDisabled}
                onClick={() => onBatchCherryPick(selectedCommits)}
              >
                {t("graph.menuBatchCherryPick", { n: selectedCommits.length })}
              </button>
            )}
            {selectedCommits.length === 1 && onSingleRevert && (
              <button
                type="button"
                disabled={writeDisabled}
                onClick={() => onSingleRevert(selectedCommits[0])}
              >
                {t("graph.menuRevert")}
              </button>
            )}
            {selectedCommits.length >= 2 && onBatchRevert && (
              <button
                type="button"
                disabled={writeDisabled}
                onClick={() => onBatchRevert(selectedCommits)}
              >
                {t("graph.menuBatchRevert", { n: selectedCommits.length })}
              </button>
            )}
            {selectedCommits.length > 0 && (
              <button type="button" className="link" onClick={clearSelection}>
                {t("graph.batchClear")}
              </button>
            )}
            {batchMode && (
              <button type="button" className="link" onClick={exitBatchMode}>
                {t("graph.batchExit")}
              </button>
            )}
          </div>
        </div>
      )}

      {pruneOpen && (
        <FetchPruneDialog
          remote={remote.selectedRemote ?? undefined}
          onCancel={() => setPruneOpen(false)}
          onMutated={onMutated}
        />
      )}
      {remote.upstream && (
        <PushUpstreamDialog
          branch={remote.upstream.branch}
          remotes={remote.upstream.remotes}
          onCancel={remote.closeUpstream}
          onMutated={onMutated}
        />
      )}
    </section>
  );
}