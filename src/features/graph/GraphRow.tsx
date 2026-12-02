import { memo } from "react";
import { useI18n } from "../../i18n";
import { formatDate } from "../../shared/format";
import { visibleRowBadges } from "../../shared/graphScope";
import type { CommitSummaryDto, GraphScope, RefBadgeDto, RowLayoutDto } from "../../shared/types";
import { GraphCell } from "./GraphCell";

function badgeClass(badge: RefBadgeDto): string {
  const parts = ["ref-badge", `ref-${badge.kind}`];
  if (badge.is_head) {
    parts.push("ref-head");
  }
  return parts.join(" ");
}

export interface GraphRowProps {
  oid: string;
  commit?: CommitSummaryDto;
  layout: RowLayoutDto;
  laneCount: number;
  start: number;
  height: number;
  selected: boolean;
  /** 批量选择序号（0 起始）；未选中为 -1。 */
  selectionIndex: number;
  /** 是否处于批量选择模式；是则详情选中让位，避免「有高亮但没有序号」。 */
  batchActive: boolean;
  /** 用户显式开启了多选模式；未选中行也常驻显示点选勾选框。 */
  batchMode: boolean;
  located: boolean;
  scope?: GraphScope | null;
}

/**
 * 图谱行：点击、右键、悬浮等行交互已委托到 GraphList 容器（按 data-oid 反查），
 * props 只剩纯数据，且引用在追加页时保持稳定（旧行对象复用，见 model.ts），
 * 因此 memo 默认浅比较即可阻断 toast、悬浮卡等无关状态引发的全行重渲染。
 */
export const GraphRow = memo(function GraphRow({
  oid,
  commit,
  layout,
  laneCount,
  start,
  height,
  selected,
  selectionIndex,
  batchActive,
  batchMode,
  located,
  scope = null,
}: GraphRowProps) {
  const { t } = useI18n();
  const badges = commit ? visibleRowBadges(commit.refs, scope) : [];
  const classes = ["graph-row"];
  if (selectionIndex >= 0) {
    classes.push("selected", "batch-selected");
  } else if (selected && !batchActive) {
    classes.push("selected");
  }
  if (located) {
    classes.push("located");
  }
  return (
    <div
      className={classes.join(" ")}
      data-oid={oid}
      id={`graph-row-${oid}`}
      role="option"
      aria-selected={selected && !batchActive}
      style={{ transform: `translateY(${start}px)`, height }}
    >
      <span
        className="graph-row-check-hit"
        data-select-toggle={oid}
        role="checkbox"
        aria-checked={selectionIndex >= 0}
        aria-label={t("graph.toggleSelectCommitAria")}
        title={t("graph.toggleSelectCommitTitle")}
      >
        <span
          className={[
            "graph-row-check",
            selectionIndex >= 0 ? "is-selected mono" : "",
            batchMode || batchActive ? "is-visible" : "",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {selectionIndex >= 0 ? selectionIndex + 1 : ""}
        </span>
      </span>
      <GraphCell layout={layout} laneCount={laneCount} height={height} />
      <div className="graph-row-summary">
        <span className="commit-summary">{commit?.summary || t("graph.noSummary")}</span>
        {badges.map((badge) => (
          <span className="ref-group" key={`${badge.kind}:${badge.name}`}>
            <span className={badgeClass(badge)}>
              {badge.is_head ? "HEAD → " : ""}
              {badge.name}
            </span>
            {badge.description && <span className="ref-desc">{badge.description}</span>}
          </span>
        ))}
      </div>
      <span className="graph-row-author">{commit?.author_name ?? "—"}</span>
      <span className="graph-row-date">{formatDate(commit?.authored_at ?? 0)}</span>
      <span className="graph-row-oid mono">{commit?.short_oid ?? oid.slice(0, 7)}</span>
    </div>
  );
});
