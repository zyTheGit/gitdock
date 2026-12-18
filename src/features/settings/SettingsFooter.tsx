import type { ReactNode } from "react";

interface SettingsFooterProps {
  /** 左侧常驻的保存语义提示；Git 配置由分区自行 portal 完整内容，不传。 */
  hint?: ReactNode;
  /** 提示变化时作为状态播报（快捷键「全部恢复默认」反馈）。 */
  hintLive?: boolean;
  /** Git 配置操作条挂载点：把 .set-foot-in 容器交给 GitConfigSection portal 动作。 */
  slotRef?: (node: HTMLDivElement | null) => void;
  children?: ReactNode;
}

/** 常驻操作条：左侧写出本分区保存语义，右侧放按钮；随分区切换内容而不改变布局位置。 */
export function SettingsFooter({ hint, hintLive = false, slotRef, children }: SettingsFooterProps) {
  return (
    <footer className="set-foot">
      <div className="set-foot-in" ref={slotRef}>
        {hint != null && (
          <>
            <span className="set-hint" role={hintLive ? "status" : undefined}>
              {hint}
            </span>
            <span className="set-foot-grow" />
          </>
        )}
        {children}
      </div>
    </footer>
  );
}
