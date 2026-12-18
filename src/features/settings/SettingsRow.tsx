import type { ReactNode } from "react";

interface SettingsRowProps {
  /** 行标题（左列上）。 */
  title: ReactNode;
  /** 说明文案（左列下）；缺省时只显示标题。 */
  description?: ReactNode;
  /** 右侧控件区；缺省时不渲染控件容器。 */
  children?: ReactNode;
  /** 控件换到说明下方并铺满行宽（主题 / 界面风格选项卡）。 */
  stacked?: boolean;
  className?: string;
}

/** 统一设置行：左侧标题 + 说明，右侧控件；同卡片内相邻行由样式加细分隔线。 */
export function SettingsRow({
  title,
  description,
  children,
  stacked = false,
  className,
}: SettingsRowProps) {
  const classes = ["srow", stacked ? "srow-col" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={classes}>
      <div className="srow-l">
        <b>{title}</b>
        {description != null && <span>{description}</span>}
      </div>
      {children != null && <div className="srow-r">{children}</div>}
    </div>
  );
}
