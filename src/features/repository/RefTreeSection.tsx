import type { MouseEvent, ReactNode } from "react";
import { Icon, type IconName } from "../../assets/icons";
import type { RefDto } from "../../shared/types";

interface RefTreeSectionProps {
  /** 折叠状态 id 前缀：不同引用分区之间不会互相影响。 */
  sectionKey: string;
  title: string;
  /** 分组图标：本地分支 / 远程分支 / 标签一眼区分。 */
  icon?: IconName;
  /** 已按业务顺序排好并过滤过的引用。 */
  refs: RefDto[];
  emptyText: string;
  /** 分组标题行的附加动作（新建分支、对比…）。 */
  actions?: ReactNode;
  isCollapsed: (id: string) => boolean;
  onToggleCollapse: (id: string) => void;
  onActivate: (ref: RefDto) => void;
  /** 仅本地分支提供：双击切换分支。 */
  onActivateDouble?: (ref: RefDto) => void;
  onMenu: (event: MouseEvent, ref: RefDto) => void;
  /** 行尾徽标（当前 HEAD 等）；返回空则不渲染。 */
  badge?: (ref: RefDto) => string | null;
  /** 行尾紧凑标记（本地分支的 ↑领先 ↓落后）；title 作为悬浮说明与 aria-label。 */
  meta?: (ref: RefDto) => { text: string; title: string } | null;
}

/**
 * 引用分区：标题可折叠，引用按输入顺序完整平铺。
 * 分支名中的 `/` 是名称的一部分，不构建目录分组，也不截断前缀。
 */
export function RefTreeSection({
  sectionKey,
  title,
  icon,
  refs,
  emptyText,
  actions,
  isCollapsed,
  onToggleCollapse,
  onActivate,
  onActivateDouble,
  onMenu,
  badge,
  meta,
}: RefTreeSectionProps) {
  const sectionId = `section:${sectionKey}`;
  const collapsed = isCollapsed(sectionId);
  return (
    <section className="ref-section">
      <div className="ref-section-head">
        <button
          type="button"
          className="ref-toggle ref-section-toggle"
          aria-expanded={!collapsed}
          onClick={() => onToggleCollapse(sectionId)}
        >
          <span className="ref-caret" aria-hidden="true">{collapsed ? "▶" : "▼"}</span>
          {icon && <Icon name={icon} className="ref-section-icon" />}
          <span className="ref-section-title">{title}</span>
          <span className="ref-count muted">{refs.length}</span>
        </button>
        {actions && <div className="ref-section-actions">{actions}</div>}
      </div>
      {!collapsed &&
        (refs.length === 0 ? (
          <p className="muted ref-empty">{emptyText}</p>
        ) : (
          <ul className="ref-tree">
            {refs.map((ref) => {
              const text = ref.description ? `${ref.short_name} — ${ref.description}` : ref.short_name;
              const mark = badge?.(ref);
              const metaInfo = meta?.(ref);
              return (
                <li key={ref.full_name}>
                  <button
                    type="button"
                    className={ref.is_head ? "branch-item active" : "branch-item"}
                    title={text}
                    onClick={() => onActivate(ref)}
                    onDoubleClick={onActivateDouble ? () => onActivateDouble(ref) : undefined}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      onMenu(event, ref);
                    }}
                  >
                    <span
                      className={`ref-ico${ref.kind === "remote_branch" ? " remote" : ref.kind === "tag" ? " tag" : ""}`}
                      aria-hidden="true"
                    />
                    <span className="branch-name">{ref.short_name}</span>
                    {(mark || metaInfo) && (
                      <span className="ref-trailing">
                        {metaInfo && (
                          <span className="ref-sync" title={metaInfo.title} aria-label={metaInfo.title}>
                            {metaInfo.text}
                          </span>
                        )}
                        {mark && <span className="ref-tag">{mark}</span>}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        ))}
    </section>
  );
}
