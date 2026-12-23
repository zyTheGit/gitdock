import { Icon } from "../../assets/icons";
import { useI18n } from "../../i18n";
import type { WorkspaceStatusDto } from "../../shared/types";

export interface WorkspaceChangeRowProps {
  /** 工作区改动计数；DTO 不含增删行统计，因此只展示文件数拆分。 */
  workspace?: WorkspaceStatusDto | null;
  /** 进入暂存区；未提供时入口仍可聚焦，但点击不产生跳转。 */
  onOpenStaging?: () => void;
}

/**
 * 图谱列表上方的「工作区更改」入口：未提交改动是看历史前的第一站。
 * 固定在虚拟列表之外（不参与行测量），避免影响 @tanstack/react-virtual 的滚动定位与键盘导航。
 */
export function WorkspaceChangeRow({ workspace, onOpenStaging }: WorkspaceChangeRowProps) {
  const { t } = useI18n();
  if (!workspace || workspace.is_bare) {
    return null;
  }
  const total =
    workspace.staged + workspace.tracked + workspace.untracked + workspace.conflicted;
  if (total <= 0) {
    return null;
  }
  const breakdown: string[] = [];
  if (workspace.staged > 0) {
    breakdown.push(t("graph.workspaceChangesStaged", { n: workspace.staged }));
  }
  if (workspace.tracked > 0) {
    breakdown.push(t("graph.workspaceChangesTracked", { n: workspace.tracked }));
  }
  if (workspace.untracked > 0) {
    breakdown.push(t("graph.workspaceChangesUntracked", { n: workspace.untracked }));
  }

  return (
    <div className="workspace-change-wrap">
      <button
        type="button"
        className="workspace-change-row"
        onClick={() => onOpenStaging?.()}
        aria-label={t("graph.workspaceChangesAria", { n: total })}
        title={t("graph.workspaceChangesTitle")}
      >
        <span className="wc-rail" aria-hidden="true">
          <Icon name="stage" />
        </span>
        <span className="wc-text">
          <span className="wc-title">{t("graph.workspaceChangesTitle")}</span>
          <span className="wc-count">{t("graph.workspaceChangesCount", { n: total })}</span>
        </span>
        {(breakdown.length > 0 || workspace.conflicted > 0) && (
          <span className="wc-stats" aria-hidden="true">
            {breakdown.map((item) => (
              <span key={item}>{item}</span>
            ))}
            {workspace.conflicted > 0 && (
              <span className="wc-conflict">
                {t("graph.workspaceChangesConflicted", { n: workspace.conflicted })}
              </span>
            )}
          </span>
        )}
        <span className="wc-cta" aria-hidden="true">
          <span className="wc-cta-label">{t("graph.workspaceChangesCta")}</span>
          <span className="arr">→</span>
        </span>
      </button>
    </div>
  );
}
