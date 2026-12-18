import { useEffect, useRef, useState } from "react";
import { useI18n, type LanguagePreference } from "../../i18n";
import {
  BINDABLE_ACTIONS,
  DEFAULT_BINDINGS,
  resetAllBindings,
  useBindings,
} from "../../shared/keybindings";
import { Modal } from "../../shared/Modal";
import type {
  AppInfoDto,
  SettingsDto,
  UpdateCheckDto,
  UpdateCheckOutcome,
  UpdateCheckState,
} from "../../shared/types";
import { useEscClose } from "../../shared/useEscClose";
import { AboutSection } from "./AboutSection";
import { AppearanceSection } from "./AppearanceSection";
import { FeedbackDialog } from "./FeedbackDialog";
import { GitConfigSection } from "./GitConfigSection";
import { KeyBindingsSection, type KeyBindingsHandle } from "./KeyBindingsSection";
import { SettingsFooter } from "./SettingsFooter";
import { SettingsNav } from "./SettingsNav";
import { SETTINGS_SECTIONS, type SettingsSectionKey } from "./settingsSections";
import { StartupSection } from "./StartupSection";
import { TerminalSection } from "./TerminalSection";
import { ToolsSection } from "./ToolsSection";
import { useSettingsDraft } from "./useSettingsDraft";

interface SettingsDialogProps {
  settings: SettingsDto;
  /** 菜单入口可直达指定分区（快捷键/关于）；缺省为启动分区。 */
  initialSection?: SettingsSectionKey;
  /** 当前语言偏好；语言切换即时生效，不经过草稿「保存」。 */
  language: LanguagePreference;
  onLanguageChange: (preference: LanguagePreference) => void;
  info: AppInfoDto | null;
  fontScale: number;
  /** 更新检查状态与「关于」分区动作：App 持有 useUpdateCheck 单例后经 props 注入。 */
  updateCheck: UpdateCheckState;
  updateOffer: UpdateCheckDto | null;
  onCheckUpdate: () => Promise<UpdateCheckOutcome>;
  onOpenDownloadPage: () => Promise<UpdateCheckOutcome>;
  onSkipUpdate: () => void;
  onClearSkippedUpdate: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onClose: () => void;
  onSaved: (settings: SettingsDto) => void;
  onError: (message: string) => void;
}

/** 草稿类分区：修改先记入本地草稿，点「保存」才写回后端。 */
const DRAFT_SECTIONS = new Set<SettingsSectionKey>(["startup", "terminal", "tools"]);

export function SettingsDialog({
  settings,
  initialSection,
  language,
  onLanguageChange,
  info,
  fontScale,
  updateCheck,
  updateOffer,
  onCheckUpdate,
  onOpenDownloadPage,
  onSkipUpdate,
  onClearSkippedUpdate,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onClose,
  onSaved,
  onError,
}: SettingsDialogProps) {
  const { t } = useI18n();
  const [activeSection, setActiveSection] = useState<SettingsSectionKey>(
    initialSection ?? "startup",
  );
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  // Git 配置要读真实配置文件，首次进入该分区才发起读取；之后保留编辑内容。
  const [gitConfigOpened, setGitConfigOpened] = useState(false);
  // GitConfigSection 的状态留在分区内，操作条内容通过 portal 挂到这里。
  const [gitFooterSlot, setGitFooterSlot] = useState<HTMLDivElement | null>(null);
  const [keybindNotice, setKeybindNotice] = useState<string | null>(null);
  const keybindRef = useRef<KeyBindingsHandle>(null);
  const bindings = useBindings();
  const draft = useSettingsDraft(settings, fontScale, onError);
  const section = SETTINGS_SECTIONS.find((item) => item.key === activeSection) ?? SETTINGS_SECTIONS[0];
  // 草稿脏时即使切到立即生效类分区也保留「取消 / 保存」，避免关闭时静默丢改动。
  const showDraftActions = DRAFT_SECTIONS.has(activeSection) || draft.dirty;
  const keybindChanged = BINDABLE_ACTIONS.some(
    (action) => bindings[action] !== DEFAULT_BINDINGS[action],
  );
  const meta = info
    ? t("settings.railMeta", { version: info.app_version, platform: info.platform })
    : t("settings.railMetaUnavailable");

  // 录制态下 useEscClose 因 isCapturing() 让路，Esc 只取消录制而不关闭设置。
  useEscClose(onClose, draft.saving);

  useEffect(() => {
    if (initialSection) {
      setActiveSection(initialSection);
    }
  }, [initialSection]);

  useEffect(() => {
    if (activeSection === "git-config") setGitConfigOpened(true);
    setKeybindNotice(null);
  }, [activeSection]);

  const save = async () => {
    const saved = await draft.save();
    if (!saved) return;
    onSaved(saved);
    onClose();
  };

  const resetAllKeybindings = () => {
    resetAllBindings();
    keybindRef.current?.cancelCapture();
    setKeybindNotice(t("settings.keybindResetAllMessage"));
  };

  const footerHint = showDraftActions
    ? t("settings.footerDraftHint")
    : activeSection === "keybindings"
      ? (keybindNotice ?? t("settings.footerKeybindHint"))
      : t("settings.footerImmediateHint");

  return (
    <>
      <Modal
        className="settings-dialog settings-sheet"
        ariaLabel={t("settings.title")}
        onBackdropClick={onClose}
      >
        <SettingsNav
          active={activeSection}
          onChange={setActiveSection}
          toolCount={draft.tools.length}
          meta={meta}
        />
        <div className="set-main">
          <header className="set-head">
            <div className="set-head-t">
              <h2>{t(section.labelKey)}</h2>
              <p>{t(section.descKey)}</p>
            </div>
            <button
              type="button"
              className="set-close"
              onClick={onClose}
              aria-label={t("settings.closeAria")}
            >
              ×
            </button>
          </header>
          <div className="set-scroll">
            <StartupSection
              active={activeSection === "startup"}
              restore={draft.restore}
              watch={draft.watch}
              onRestoreChange={draft.setRestore}
              onWatchChange={draft.setWatch}
            />

            <AppearanceSection
              active={activeSection === "appearance"}
              fontScale={fontScale}
              language={language}
              onLanguageChange={onLanguageChange}
              onZoomIn={onZoomIn}
              onZoomOut={onZoomOut}
              onResetZoom={onResetZoom}
            />

            <KeyBindingsSection ref={keybindRef} active={activeSection === "keybindings"} />

            <TerminalSection
              active={activeSection === "terminal"}
              autoFocusLazygit={initialSection === "terminal"}
              lazygitPath={draft.lazygitPath}
              onLazygitPathChange={draft.setLazygitPath}
              onBrowse={draft.browseLazygit}
            />

            <ToolsSection
              active={activeSection === "tools"}
              tools={draft.tools}
              defaultTool={draft.defaultTool}
              onUpdate={draft.update}
              onRemove={draft.removeTool}
              onAdd={draft.addTool}
              onBrowse={draft.browse}
              onSetDefault={draft.setDefaultTool}
            />

            <section className="set-panel" hidden={activeSection !== "git-config"}>
              {gitConfigOpened && (
                <GitConfigSection
                  active={activeSection === "git-config"}
                  footerSlot={gitFooterSlot}
                  targetRepos={[
                    ...settings.open_repositories,
                    ...settings.recent_repositories.map((item) => item.path),
                  ]}
                  onError={onError}
                />
              )}
            </section>

            <AboutSection
              active={activeSection === "about"}
              info={info}
              updateCheck={updateCheck}
              updateOffer={updateOffer}
              onCheckUpdate={onCheckUpdate}
              onOpenDownloadPage={onOpenDownloadPage}
              onSkipUpdate={onSkipUpdate}
              onClearSkippedUpdate={onClearSkippedUpdate}
              onOpenFeedback={() => setFeedbackOpen(true)}
            />
          </div>
          <SettingsFooter
            slotRef={activeSection === "git-config" ? setGitFooterSlot : undefined}
            hint={activeSection === "git-config" ? undefined : footerHint}
            hintLive={activeSection === "keybindings" && keybindNotice != null}
          >
            {activeSection === "git-config" ? null : showDraftActions ? (
              <>
                <button type="button" onClick={onClose}>
                  {t("settings.cancel")}
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={() => void save()}
                  disabled={draft.saving}
                >
                  {draft.saving ? t("settings.saving") : t("settings.save")}
                </button>
              </>
            ) : (
              <>
                {activeSection === "keybindings" && (
                  <button type="button" onClick={resetAllKeybindings} disabled={!keybindChanged}>
                    {t("settings.keybindResetAll")}
                  </button>
                )}
                <button type="button" className="primary" onClick={onClose}>
                  {t("settings.done")}
                </button>
              </>
            )}
          </SettingsFooter>
        </div>
      </Modal>
      {feedbackOpen && info && (
        <FeedbackDialog info={info} onClose={() => setFeedbackOpen(false)} onError={onError} />
      )}
    </>
  );
}
