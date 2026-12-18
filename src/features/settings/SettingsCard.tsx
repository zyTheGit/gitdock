import type { ReactNode } from "react";

interface SettingsCardProps {
  /** 卡片组头（可选）；三方向分别表现为实线底、方角标题、等宽前缀。 */
  title?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** 分组卡片：承载若干 SettingsRow，组与组之间由内容区间距分开。 */
export function SettingsCard({ title, className, children }: SettingsCardProps) {
  return (
    <div className={className ? `scard ${className}` : "scard"}>
      {title != null && <div className="scard-h">{title}</div>}
      {children}
    </div>
  );
}
