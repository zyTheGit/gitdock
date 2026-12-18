interface SettingsSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  /** 可访问名称（对应行标题）。 */
  label: string;
  disabled?: boolean;
}

/** 布尔开关：原生 button + role="switch" + aria-checked，可键盘聚焦与 Space/Enter 切换。 */
export function SettingsSwitch({
  checked,
  onChange,
  label,
  disabled = false,
}: SettingsSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`tgl${checked ? " is-on" : ""}`}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <i aria-hidden="true" />
    </button>
  );
}
