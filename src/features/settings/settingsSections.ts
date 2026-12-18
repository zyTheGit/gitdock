import type { IconName } from "../../assets/icons";

/**
 * 分区导航：labelKey / descKey 存 i18n 全限定 key（渲染处用 t() 取标题与一句说明），
 * icon 为 assets/icons 注册名；顺序与既有用户路径一致，不重排、不合并。
 */
export const SETTINGS_SECTIONS = [
  {
    key: "startup",
    labelKey: "settings.sectionStartup",
    descKey: "settings.sectionStartupDesc",
    icon: "rocket" as IconName,
  },
  {
    key: "appearance",
    labelKey: "settings.sectionAppearance",
    descKey: "settings.sectionAppearanceDesc",
    icon: "palette" as IconName,
  },
  {
    key: "keybindings",
    labelKey: "settings.sectionKeybindings",
    descKey: "settings.sectionKeybindingsDesc",
    icon: "keyboard" as IconName,
  },
  {
    key: "terminal",
    labelKey: "settings.sectionTerminal",
    descKey: "settings.sectionTerminalDesc",
    icon: "terminal" as IconName,
  },
  {
    key: "tools",
    labelKey: "settings.sectionTools",
    descKey: "settings.sectionToolsDesc",
    icon: "splitView" as IconName,
  },
  {
    key: "git-config",
    labelKey: "settings.sectionGitConfig",
    descKey: "settings.sectionGitConfigDesc",
    icon: "gitBranch" as IconName,
  },
  {
    key: "about",
    labelKey: "settings.sectionAbout",
    descKey: "settings.sectionAboutDesc",
    icon: "info" as IconName,
  },
] as const;

export type SettingsSectionKey = (typeof SETTINGS_SECTIONS)[number]["key"];
