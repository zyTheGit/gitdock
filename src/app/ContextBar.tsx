import { Icon } from "../assets/icons";
import { useI18n } from "../i18n";
import { primaryModifierLabel } from "../shared/platform";
import { WorkspaceBadge } from "./WorkspaceBadge";
import type { RepoStateDto, WorkspaceStatusDto } from "../shared/types";
import type { ViewMode } from "./useGlobalEsc";

export interface ContextBarProps {
  repo: RepoStateDto | null;
  /** HEAD 展示名（分支 / detached / unborn），与侧栏、状态栏共用同一份文案。 */
  headLabel: string;
  workspace: WorkspaceStatusDto | null;
  mode: ViewMode;
  onSelectMode: (mode: ViewMode) => void;
  compareReady: boolean;
  /** 可参与对比的引用数（本地分支 + 远程分支 + 标签）。 */
  refCount: number;
  onOpenBranchCompare: () => void;
  commandPaletteShortcut: string;
  onOpenCommandPalette: () => void;
}

/**
 * 上下文条 ctxbar：左侧当前分支 / 同步 / 工作区状态，中间三态视图切换（图谱 / 暂存区 / 对比），
 * 右侧命令面板入口。无仓库时只保留命令面板入口，避免出现空条。
 */
export function ContextBar({
  repo,
  headLabel,
  workspace,
  mode,
  onSelectMode,
  compareReady,
  refCount,
  onOpenBranchCompare,
  commandPaletteShortcut,
  onOpenCommandPalette,
}: ContextBarProps) {
  const { t } = useI18n();
  const changes =
    workspace && !workspace.is_bare
      ? workspace.staged + workspace.tracked + workspace.untracked + workspace.conflicted
      : 0;
  const stagingDisabled = !repo || workspace?.is_bare === true;
  const compareDisabled = !compareReady && refCount < 2;
  const compareTitle =
    mode === "compare" && refCount >= 2
      ? t("shell.compareSwitchTitle")
      : refCount < 2 && compareReady
        ? t("shell.compareReadyTitle")
        : t("shell.compareButtonTitle", { modifier: primaryModifierLabel() });
  const stagingLabel =
    changes > 0 ? t("shell.modeStagingCount", { n: changes }) : t("shell.modeStaging");
  const paletteTitle = `${t("commands.title")} (${commandPaletteShortcut})`;
  const onCompare = () => {
    if (refCount >= 2) {
      onOpenBranchCompare();
    } else if (compareReady) {
      onSelectMode("compare");
    }
  };

  return (
    <section className="ctxbar" aria-label={t("shell.contextBarLabel")}>
      <div className="ctx-left">
        {repo && (
          <>
            <span className="ctx-branch" title={headLabel}>
              <Icon name="gitBranch" className="ctx-branch-icon" />
              <span className="ctx-branch-name">{headLabel}</span>
            </span>
            {workspace && (
              <WorkspaceBadge
                workspace={workspace}
                active={mode === "staging"}
                onToggle={() => onSelectMode(mode === "staging" ? "graph" : "staging")}
              />
            )}
          </>
        )}
      </div>
      {repo && (
        <div className="modes" role="group" aria-label={t("shell.contextModesLabel")}>
          <button
            type="button"
            className={mode === "graph" ? "mode-btn is-on" : "mode-btn"}
            aria-current={mode === "graph" ? "page" : undefined}
            onClick={() => onSelectMode("graph")}
          >
            <span className="mode-key" aria-hidden="true">1</span>
            {mode === "graph" && <span className="mode-mark" aria-hidden="true" />}
            <span className="mode-label">{t("shell.modeGraph")}</span>
          </button>
          <button
            type="button"
            className={mode === "staging" ? "mode-btn is-on" : "mode-btn"}
            aria-current={mode === "staging" ? "page" : undefined}
            disabled={stagingDisabled}
            title={stagingLabel}
            aria-label={stagingLabel}
            onClick={() => onSelectMode("staging")}
          >
            <span className="mode-key" aria-hidden="true">2</span>
            {mode === "staging" && <span className="mode-mark" aria-hidden="true" />}
            <span className="mode-label">{t("shell.modeStaging")}</span>
            {changes > 0 && (
              <span className="mode-count" aria-hidden="true">
                {changes}
              </span>
            )}
          </button>
          <button
            type="button"
            className={mode === "compare" ? "mode-btn is-on" : "mode-btn"}
            aria-current={mode === "compare" ? "page" : undefined}
            disabled={compareDisabled}
            title={compareTitle}
            onClick={onCompare}
          >
            <span className="mode-key" aria-hidden="true">3</span>
            {mode === "compare" && <span className="mode-mark" aria-hidden="true" />}
            <span className="mode-label">{t("shell.compare")}</span>
          </button>
        </div>
      )}
      <div className="ctx-right">
        <button
          type="button"
          className="palette-btn"
          onClick={onOpenCommandPalette}
          title={paletteTitle}
          aria-label={paletteTitle}
        >
          <Icon name="palette" className="palette-btn-icon" />
          <span className="palette-btn-label">{t("commands.title")}</span>
          <kbd>{commandPaletteShortcut}</kbd>
        </button>
      </div>
    </section>
  );
}
