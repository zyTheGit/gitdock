import { forwardRef, useEffect, useImperativeHandle, useState } from "react";
import { useI18n, tLoose } from "../../i18n";
import type settingsZh from "../../i18n/locales/zh-CN/settings";
import {
  BINDABLE_ACTIONS,
  DEFAULT_BINDINGS,
  comboFromEvent,
  formatCombo,
  rejectionReason,
  resetBinding,
  setBinding,
  setCapturing,
  useBindings,
  type BindableAction,
  type BindingRejection,
} from "../../shared/keybindings";
import { Kbd } from "../../shared/Kbd";
import { altModifierLabel, primaryModifierLabel } from "../../shared/platform";
import { SettingsCard } from "./SettingsCard";

/** settings 域消息 key（带命名空间前缀）：映射表字段用它收窄，t() 才能编译期校验。 */
type SettingsKey = `settings.${keyof typeof settingsZh}`;

/** 结构化拒绝原因 → 当前语言的完整句子。 */
function formatRejection(
  t: ReturnType<typeof useI18n>["t"],
  rejection: BindingRejection,
): string {
  if (rejection.clashAction) {
    return tLoose(rejection.key, { action: t(ACTION_LABEL_KEYS[rejection.clashAction]) });
  }
  if (rejection.keyName) {
    // Unsupported 的前缀修饰键按平台显示 ⌘/Ctrl（ADR-0006）；AltReserved 的 Alt 保持原文。
    const options =
      rejection.key === "settings.keybindRejectUnsupported"
        ? { key: rejection.keyName, modifier: primaryModifierLabel() }
        : { key: rejection.keyName };
    return tLoose(rejection.key, options);
  }
  return t(rejection.key);
}

/** 界面里写死的键位说明，与 fixedShortcuts 一一对应，不支持改键；textKey 存 i18n key。 */
const FIXED_SHORTCUTS: { keys: string[]; textKey: SettingsKey }[] = [
  { keys: ["Esc"], textKey: "settings.fixedEsc" },
  { keys: ["Ctrl", "Shift", "Enter"], textKey: "settings.fixedTerminalZoom" },
  { keys: ["↑", "↓"], textKey: "settings.fixedArrows" },
  { keys: ["Enter"], textKey: "settings.fixedEnter" },
  { keys: ["Ctrl", "点击"], textKey: "settings.fixedCtrlClick" },
  { keys: ["Ctrl", ","], textKey: "settings.fixedSettings" },
  { keys: ["Ctrl", "PageDown"], textKey: "settings.fixedPanelTabNext" },
  { keys: ["Ctrl", "PageUp"], textKey: "settings.fixedPanelTabPrev" },
  { keys: ["Shift", "点击"], textKey: "settings.fixedShiftClick" },
  { keys: ["Alt", "点击"], textKey: "settings.fixedAltClick" },
  { keys: ["/"], textKey: "settings.fixedSlashSearch" },
  { keys: ["Alt", "↑", "↓"], textKey: "settings.fixedDiffFileSwitch" },
  { keys: ["1", "2", "3"], textKey: "settings.fixedSchemeModeKeys" },
];

/** 可改键动作的展示名 key；shared 的 ACTION_LABELS 供其内部消息使用，界面渲染走 i18n。 */
const ACTION_LABEL_KEYS: Record<BindableAction, SettingsKey> = {
  "app.commandPalette": "settings.actionCommandPalette",
  "terminal.toggle": "settings.actionTerminalToggle",
  "zoom.in": "settings.actionZoomIn",
  "zoom.out": "settings.actionZoomOut",
  "zoom.reset": "settings.actionZoomReset",
  "app.search": "settings.actionSearchOpen",
  "app.refresh": "settings.actionRefresh",
  "view.graph": "settings.actionViewGraph",
  "view.staging": "settings.actionViewStaging",
  "view.compare": "settings.actionViewCompare",
};

/** 键位符号里需要翻译的词；Esc / Ctrl / ↑ / Enter 等其余符号保持原文。 */
const KBD_LABEL_KEYS: Record<string, SettingsKey> = {
  点击: "settings.keybindKeyClick",
};

export interface KeyBindingsHandle {
  /** 操作条「全部恢复默认」时取消正在进行的录制，避免捕获监听残留。 */
  cancelCapture: () => void;
}

interface KeyBindingsSectionProps {
  active: boolean;
}

function fixedKeyLabel(key: string): string {
  if (key === "Ctrl" && primaryModifierLabel() !== "Ctrl") return primaryModifierLabel();
  if (key === "Alt") return altModifierLabel();
  return key;
}

export const KeyBindingsSection = forwardRef<KeyBindingsHandle, KeyBindingsSectionProps>(
  function KeyBindingsSection({ active }, ref) {
    const { t } = useI18n();
    const bindings = useBindings();
    const [capturing, setCapturingAction] = useState<BindableAction | null>(null);
    const [message, setMessage] = useState<string | null>(null);

    useImperativeHandle(ref, () => ({
      cancelCapture: () => {
        setCapturingAction(null);
        setMessage(null);
      },
    }));

    useEffect(() => {
      setCapturing(capturing !== null);
      if (capturing === null) {
        return;
      }
      const onKeyDown = (event: KeyboardEvent) => {
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Escape") {
          setCapturingAction(null);
          return;
        }
        const combo = comboFromEvent(event);
        if (!combo) {
          return;
        }
        const spec = formatCombo(combo);
        const reason = rejectionReason(combo) ?? setBinding(capturing, spec);
        if (reason) {
          setMessage(formatRejection(t, reason));
          return;
        }
        setMessage(
          t("settings.keybindChangedMessage", { action: t(ACTION_LABEL_KEYS[capturing]), spec }),
        );
        setCapturingAction(null);
      };
      // 捕获阶段：先于全局派发与任何控件的按键处理拿到这次按键。
      window.addEventListener("keydown", onKeyDown, true);
      return () => window.removeEventListener("keydown", onKeyDown, true);
    }, [capturing, t]);

    // 切到其它分区时结束录制；卸载（关闭设置）时录制状态必须归还，否则全局快捷键永久失灵。
    useEffect(() => {
      if (!active) setCapturingAction(null);
    }, [active]);
    useEffect(() => () => setCapturing(false), []);

    return (
      <section id="settings-keybindings" className="set-panel" hidden={!active}>
        <SettingsCard title={t("settings.keybindEditableCount", { n: BINDABLE_ACTIONS.length })}>
          {BINDABLE_ACTIONS.map((action) => {
            const recording = capturing === action;
            const customized = bindings[action] !== DEFAULT_BINDINGS[action];
            return (
              <div key={action} className={`kbrow${recording ? " is-capturing" : ""}`}>
                <span className="kbl">{t(ACTION_LABEL_KEYS[action])}</span>
                <span className="kbr">
                  <span className="kbkeys">
                    <Kbd spec={bindings[action]} />
                  </span>
                  {recording && <span className="kb-cap">{t("settings.keybindCapturing")}</span>}
                  <span className="kb-actions">
                    <button
                      type="button"
                      className="ghost-sm"
                      onClick={() => {
                        setMessage(null);
                        setCapturingAction(recording ? null : action);
                      }}
                    >
                      {recording ? t("settings.cancel") : t("settings.keybindModify")}
                    </button>
                    {customized && !recording && (
                      <button
                        type="button"
                        className="ghost-sm"
                        onClick={() => {
                          resetBinding(action);
                          setMessage(
                            t("settings.keybindResetMessage", {
                              action: t(ACTION_LABEL_KEYS[action]),
                            }),
                          );
                          setCapturingAction(null);
                        }}
                      >
                        {t("settings.keybindResetOne")}
                      </button>
                    )}
                  </span>
                </span>
              </div>
            );
          })}
        </SettingsCard>
        {message && (
          <p className="kb-msg" role="status">
            {message}
          </p>
        )}
        <details className="set-more">
          <summary>
            <span>{t("settings.keybindFixedTitle")}</span>
            <span className="set-more-count">
              {t("settings.keybindFixedCount", { n: FIXED_SHORTCUTS.length })}
            </span>
          </summary>
          <div className="fixed-grid">
            {FIXED_SHORTCUTS.map((shortcut) => (
              <div className="fxrow" key={shortcut.textKey}>
                <span className="fxk">
                  {shortcut.keys.map((key) => (
                    <kbd key={key}>
                      {KBD_LABEL_KEYS[key] ? t(KBD_LABEL_KEYS[key]) : fixedKeyLabel(key)}
                    </kbd>
                  ))}
                </span>
                <span>
                  {tLoose(shortcut.textKey, {
                    modifier: primaryModifierLabel(),
                    alt: altModifierLabel(),
                  })}
                </span>
              </div>
            ))}
          </div>
        </details>
      </section>
    );
  },
);
