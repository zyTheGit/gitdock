import type { SettingsMessages } from "../zh-CN/settings";

/** settings 域英文资源；用 satisfies 保证与 zh-CN 的 key 结构同构。 */
const settings = {
  // Settings sheet frame, action bar and shared actions
  title: "Settings",
  closeAria: "Close settings",
  cancel: "Cancel",
  save: "Save",
  saving: "Saving…",
  done: "Done",
  browse: "Browse…",
  railMeta: "GitDock v{{version}} · {{platform}}",
  railMetaUnavailable: "GitDock",
  navAria: "Settings sections",
  navSearchPlaceholder: "Search settings sections",
  navSearchAria: "Search settings sections",
  navEmpty: "No matching settings section",
  railOpenHint: "open settings",
  railCloseHint: "close",
  footerDraftHint:
    "Changes are kept as a draft first and written to the local config after clicking Save; closing directly does not save.",
  footerImmediateHint: "Changes in this section apply immediately without saving.",
  footerKeybindHint:
    'Click "Modify" and press a new combination to apply it immediately; it is stored only on this machine. Press Esc while recording to cancel.',
  gitConfigFooterHint:
    "Writes only to the selected layer; clearing an item and saving removes that key from this layer only, and the effective value falls back to the next layer.",

  // Section navigation and title area (same order as settingsSections.ts)
  sectionStartup: "Startup",
  sectionStartupDesc: "Control which repositories are restored at startup and whether external changes refresh automatically.",
  sectionAppearance: "Appearance",
  sectionAppearanceDesc: "Choose the color theme, UI style, language and zoom.",
  sectionKeybindings: "Shortcuts",
  sectionKeybindingsDesc: "Rebind editable actions; fixed keys are read-only reference.",
  sectionTerminal: "Terminal",
  sectionTerminalDesc: "Specify the LazyGit executable used by the terminal panel.",
  sectionTools: "Compare tools",
  sectionToolsDesc: "Manage external compare tools for file and folder diffs.",
  sectionGitConfig: "Git config",
  sectionGitConfigDesc: "Inspect and edit user-level and current-repository Git configuration separately.",
  sectionAbout: "About",
  sectionAboutDesc: "See version and environment info, check for updates or send feedback.",

  // Startup
  startupCardTitle: "Startup behavior",
  startupRestore: "Restore the last opened repository on startup",
  startupRestoreDesc: "Reopens the repository tabs that were kept when GitDock last exited.",
  startupWatch: "Watch Git directory changes and refresh automatically",
  startupWatchDesc: "After external commits, branch switches or rebases, the graph and ref lists update automatically.",
  startupNote:
    "Both settings are stored in the local user config; closing the settings window does not affect open repository tabs.",

  // Appearance (language dropdown labels live in the common namespace)
  appearanceCardTheme: "Color theme",
  appearanceCardScheme: "UI style",
  appearanceCardLocale: "Language & zoom",
  appearanceHint:
    "Choose GitDock's color scheme; terminal content always uses the dark ANSI palette and does not follow the theme.",
  themeLabel: "Theme",
  themeOptionSystem: "Follow system",
  themeOptionLight: "Light",
  themeOptionDark: "Dark",
  uiSchemeLabel: "UI style",
  uiSchemeHint:
    "Controls colors, radii, typography and navigation shape; applies immediately and is stored locally, independently of light / dark theme.",
  uiSchemeA: "Slate",
  uiSchemeADesc: "Dark first · lowest migration risk: calm and precise, closest to current habits.",
  uiSchemeB: "Paper",
  uiSchemeBDesc: "Light first · friendly and readable: warm paper canvas with white cards, most distinctive.",
  uiSchemeC: "Deck",
  uiSchemeCDesc: "Dark first · keyboard-driven: monospace type and 01–07 numbered nav, densest information.",
  zoomLabel: "UI zoom",
  zoomIn: "Zoom in",
  zoomInAria: "Zoom in the interface",
  zoomOut: "Zoom out",
  zoomOutAria: "Zoom out the interface",
  zoomReset: "Reset to 100%",
  zoomCurrent: "Current zoom {{n}}%, reset to 100%",
  zoomHint:
    'Scales the whole workspace (75%–200%, step 25%); zoom shortcuts can be adjusted in the "Shortcuts" section, click the value to reset to 100%.',

  // Terminal
  terminalCardTitle: "LazyGit",
  terminalHint:
    "GitDock does not bundle LazyGit. When empty, it is looked up on PATH; once set, only that file is used, and a missing file is reported in the terminal panel.",
  terminalNote:
    "The terminal runs with the current user's privileges inside the currently opened repository; the shell launcher is switched from the terminal toolbar in the bottom panel.",
  terminalLazygitLabel: "LazyGit executable",
  terminalLazygitPlaceholder: "Full path to the executable (e.g. lazygit)",

  // External compare tools ($LOCAL / $REMOTE and command examples stay verbatim, rendered as code)
  toolsHintTemplateHead: "In the argument template, ",
  toolsHintTemplateTail: " must each stand as a separate argument; the program is launched with an argument array, never through a shell.",
  toolsHintDirVars:
    "Directory compare also accepts $LEFT_DIR / $RIGHT_DIR ($LOCAL / $REMOTE point to the left/right directory too); the temporary directory is removed when the tool exits.",
  toolsHintDetect:
    "Installed VS Code / Beyond Compare / Zed are detected on the current system (fill in the path manually if none is found).",
  toolsHintExampleHead: "Example: VS Code / Zed uses ",
  toolsHintExampleMid: ", and Beyond Compare uses ",
  toolsHintExampleTail:
    "; passing only two paths opens two separate files instead of a diff view; when no default tool is set, the first item in the list is used.",
  toolsEmpty: "No external tools configured yet.",
  toolsNameLabel: "Name",
  toolsNamePlaceholder: "e.g. Beyond Compare",
  toolsExecutableLabel: "Executable",
  toolsExecutablePlaceholder: "Full path to the compare tool executable",
  toolsArgsTemplateLabel: "Argument template",
  toolsUnnamed: "Unnamed tool",
  toolsDefaultBadge: "Default",
  toolsSetDefault: "Set as default compare tool",
  toolsRemove: "Remove",
  toolsAdd: "Add tool",

  // Keyboard shortcuts (key symbols Esc / ↑ / ↓ / Enter stay verbatim)
  keybindEditableCount: "Editable actions · {{n}}",
  keybindCapturing: "Press a new combination…",
  keybindModify: "Modify",
  keybindResetOne: "Reset",
  keybindResetAll: "Reset all",
  keybindChangedMessage: '"{{action}}" is now {{spec}}.',
  keybindResetMessage: '"{{action}}" has been reset to its default.',
  keybindResetAllMessage: "All shortcuts have been reset to defaults.",
  keybindFixedTitle: "Fixed keys",
  keybindFixedCount: "Not rebindable · {{n}}",
  keybindKeyClick: "Click",
  keybindRejectNoModifier:
    "Must include Ctrl or Alt. On macOS, ⌘ is equivalent to Ctrl and can be used directly.",
  keybindRejectShift:
    "Shift combos are not supported: browser devtools and most system shortcuts rely on them.",
  keybindRejectCtrlAltWin: "Ctrl+Alt combos are reserved by Windows input methods.",
  keybindRejectCtrlAltMac: "Ctrl+Option is reserved for special character input on macOS.",
  keybindRejectCtrlAltLinux: "Ctrl+Alt equals AltGr (special characters) on most layouts.",
  keybindRejectAltReserved: "Alt+{{key}} is reserved by the system.",
  keybindRejectCtrlLetter:
    "Ctrl/Cmd+letter combos are reserved for common shortcuts such as copy, paste and find.",
  keybindRejectCtrlShiftLetter:
    "Ctrl/Cmd+Shift+letter combos are reserved for devtools, reload and tab control.",
  keybindRejectUnsupported: "Unsupported combo {{modifier}}+{{key}}.",
  keybindRejectUnrecognized: "Could not recognize this combo.",
  keybindRejectClash: 'Already used by "{{action}}".',
  actionCommandPalette: "Open command palette",
  actionTerminalToggle: "Toggle terminal",
  actionZoomIn: "Zoom in one step",
  actionZoomOut: "Zoom out one step",
  actionZoomReset: "Reset zoom to 100%",
  actionSearchOpen: "Open commit search",
  actionRefresh: "Refresh the repository",
  actionViewGraph: "Switch to graph view",
  actionViewStaging: "Switch to staging view",
  actionViewCompare: "Switch to compare view",
  fixedEsc:
    "Exits one level at a time: cancel the pending replace slot → exit search → exit compare → clear both slots; also collapses the zoomed diff and closes menus and the repository switcher",
  fixedTerminalZoom: "Zoom the terminal to the full window / restore it (only inside the terminal panel)",
  fixedArrows:
    "Moves the selection up and down while the graph list is focused; moves the highlight in the repository switcher and search suggestions; adjusts column widths while dragging splitters, with larger steps when Shift is held",
  fixedEnter: "Confirms the highlighted item in the repository switcher / search input",
  fixedCtrlClick:
    "{{modifier}}+click: puts the commit into the compare slots; a second click switches to the other slot",
  fixedSettings: "{{modifier}}+comma: open settings (entry is the top-bar settings button)",
  fixedPanelTabNext: "{{modifier}}+PageDown: switch to the next tab of the bottom panel",
  fixedPanelTabPrev: "{{modifier}}+PageUp: switch to the previous tab of the bottom panel",
  fixedShiftClick:
    "Shift+click: selects a range of commits in the current view order; right-click then shows batch actions only",
  fixedAltClick: "{{alt}}+click: adds or removes a single commit from the batch selection",
  fixedSlashSearch: "Slash while no input is focused: open commit search",
  fixedDiffFileSwitch:
    "{{alt}}+Up / Down: switch to the previous / next changed file in the diff view",
  fixedSchemeModeKeys:
    "With UI style C (Deck), while no input is focused and no dialog is open: 1 / 2 / 3 switch directly to the graph / staging / compare view",

  // Git configuration: shared
  gitConfigTabsAria: "Config scope",
  gitConfigScopeUser: "User",
  gitConfigScopeRepoTab: "Repository",
  gitConfigScopeUserWriting: "Writes to user-level config (applies to all repositories of this user)",
  gitConfigScopeRepoWriting: "Writes to repository-level config (applies only to this repository)",
  gitConfigSourceUser: "user level",
  gitConfigSourceRepo: "repository level",
  gitConfigSourceSystem: "system level",
  gitConfigSourceCommand: "command-line arguments",
  gitConfigRepoTabUnavailable: "No repository open; repository-level config is unavailable",
  gitConfigFilesLabel: "Config files",
  gitConfigLoading: "Reading Git configuration…",
  gitConfigUnset: "Not set",
  gitConfigEffectiveFrom: "From {{source}}",
  gitConfigDirtyAria: "Unsaved changes",
  gitConfigGitDefaultNote: "Git default: {{text}}",
  gitConfigRawValue: "{{value}} — raw value from the config file",
  gitConfigEffectiveHintHead:
    "The input shows this layer's own value; the badge on each row shows which layer the effective value comes from; precedence: repository > user > system. Saving writes only to the selected layer, and clearing an item and saving removes that key from this layer only; the effective value then falls back to the next layer.",
  gitConfigShadowedRepo:
    "This repository also sets this item ({{value}}); the {{source}} value takes effect; this layer has no value yet.",
  gitConfigShadowedRepoOwn:
    "This repository also sets this item ({{value}}); the {{source}} value takes effect; this layer is set to {{own}}.",
  gitConfigShadowedUser:
    "The user level also sets this item ({{value}}); the {{source}} value takes effect; this layer has no value yet.",
  gitConfigShadowedUserOwn:
    "The user level also sets this item ({{value}}); the {{source}} value takes effect; this layer is set to {{own}}.",
  gitConfigInherited:
    "This layer has no value; the effective value comes from {{source}}: {{value}}.",
  gitConfigSavedUser: "Written to the user-level configuration.",
  gitConfigSavedRepo: "Written to this repository's configuration.",
  gitConfigSaveToUser: "Save to user level",
  gitConfigSaveToRepo: "Save to repository level",
  gitConfigCopyToProject: "Copy repo config to… (multi-select)",
  gitConfigCopyPickTitle: "Choose target repository folders (multi-select)",
  gitConfigCopyBusy: "Copying…",
  gitConfigCopyEmpty: "No repository-level config to copy",
  gitConfigCopyDone: "Copied {{n}} item(s) to {{repo}}",
  gitConfigCopyDoneMulti: "Copied {{n}} item(s) to {{count}} repositories",
  gitConfigCopyPickRepos: "Pick recent repositories…",
  gitConfigTargetsTitle: "Sync repo config to multiple repositories",
  gitConfigTargetsHint:
    "Uses this repository's local config as the source; select targets to copy in one pass. User-level config is untouched.",
  gitConfigTargetsEmpty: "No other repositories available; use \"Copy repo config to…\" to pick folders.",
  gitConfigTargetsAll: "Select all",
  gitConfigTargetsNone: "Clear",
  gitConfigTargetsSelected: "{{n}} selected",
  gitConfigTargetsConfirm: "Copy to selected ({{n}})",
  gitConfigTargetsCancel: "Cancel",
  gitConfigReload: "Reload",
  gitConfigReloading: "Reloading…",
  gitConfigReloaded: "Configuration reloaded",
  gitConfigUnsavedConfirm: "You have unsaved Git config edits; continuing will discard them.",
  gitConfigUnsavedDiscard: "Discard and continue",
  gitConfigUnsavedKeep: "Stay here",

  // Git configuration: items (keys like user.name and enum values stay verbatim in the component)
  gitConfigUserNameLabel: "Commit author name",
  gitConfigUserNameDesc: "The author name written into every commit; may contain spaces.",
  gitConfigUserNameDefault:
    "When unset, git commit refuses to create a commit and asks you to configure an author first.",
  gitConfigUserEmailLabel: "Commit email",
  gitConfigUserEmailDesc:
    "The author email written into every commit; platforms usually link commits to accounts by email. Must not contain spaces.",
  gitConfigUserEmailDefault:
    "When unset, Git builds an email from the login name and hostname, which platforms usually cannot match to an account.",
  gitConfigAutocrlfLabel: "Line-ending conversion",
  gitConfigAutocrlfTrue: "true — LF on commit, CRLF on checkout",
  gitConfigAutocrlfInput: "input — convert to LF only on commit",
  gitConfigAutocrlfFalse: "false — no conversion",
  gitConfigAutocrlfDesc:
    "true is common on Windows; cross-platform projects often use input. Affects only line endings on checkout and commit, never history.",
  gitConfigAutocrlfDefault:
    "No conversion (equivalent to false); checkout and commit use the line endings stored in the repository as-is.",
  gitConfigDefaultBranchLabel: "Default branch for new repositories",
  gitConfigDefaultBranchPlaceholder: "e.g. main",
  gitConfigDefaultBranchDesc:
    "Only affects repositories created with git init; existing repositories keep their branch names.",
  gitConfigDefaultBranchDefault:
    "master, with a hint at git init time that the value is not configured.",
  gitConfigPullRebaseLabel: "How pulls integrate changes",
  gitConfigPullRebaseFalse: "false — merge (Git default)",
  gitConfigPullRebaseTrue: "true — rebase",
  gitConfigPullRebaseInteractive: "interactive — interactive rebase",
  gitConfigPullRebaseDesc:
    "Determines how the command-line git pull integrates remote commits; does not affect the history of existing repositories.",
  gitConfigPullRebaseDefault:
    "merge; when local and remote have diverged, an extra merge commit appears.",

  // About
  aboutBrandStack: "Tauri 2 · React 18 · Rust workspace",
  aboutVersion: "Version",
  aboutPlatform: "Platform",
  aboutGitNotDetected: "not detected",
  aboutGitMinimum: " (minimum {{version}})",
  aboutLoading: "Reading version info…",
  aboutCardUpdate: "Updates",
  aboutCardFeedback: "Feedback",
  aboutUpdateRowLabel: "Version updates",
  aboutChecking: "Checking…",
  aboutFoundVersion: "New version available",
  aboutPublishedAt: "Published {{date}}",
  aboutCheckFailed: "Update check failed",
  aboutSkipped: "Skipped",
  aboutUpToDate: "Up to date",
  aboutCurrentAhead:
    "The latest release is v{{version}}, older than the installed build — its version label may be wrong; reinstalling the latest package is recommended.",
  aboutNotChecked: "Update check hasn't run yet.",
  aboutSkipVersion: "Skip this version",
  aboutOpenDownload: "Open download page",
  aboutUndoSkip: "Undo skip",
  aboutRecheck: "Check again",
  aboutCheckUpdate: "Check for updates",
  aboutAutoCheckLabel: "Check for updates on startup",
  aboutAutoCheckDesc: "Checks in the background after launch (at most once every 24h) without interrupting your work.",
  aboutFeedbackRowTitle: "Found a problem or have a suggestion?",
  aboutFeedbackHint:
    "Feedback includes the app version, OS and Git version to help triage; no logs or repository paths. You review and submit it yourself in the browser.",
  aboutFeedbackSubmit: "Report an issue",
  aboutCopyVersionInfo: "Copy version info",
  aboutCopiedVersionInfo: "Version info copied",
  updateDialogTitle: "New version v{{version}} available",
  updateReleaseNotesLabel: "Release notes",
  updateBrowserFallbackHint:
    "No direct installer matches your current platform/architecture; please download from the release page.",
  updateVerifying: "Verifying SHA-256 checksum…",
  updateDownloadingProgress: "Downloading {{downloaded}} / {{total}} ({{pct}}%)",
  updateDownloadingBytes: "Downloading {{downloaded}}…",
  updateCancelDownload: "Cancel download",
  updateReadyTitle: "Downloaded & verified: {{file}}",
  updateVerifiedHash: "SHA-256 {{hash}}…",
  updateInstallWindowsHint:
    "GitDock will overwrite in place and restart automatically without uninstalling (running terminal sessions will close).",
  updateRestarting: "Restarting to update…",
  updateInstallWindows: "Restart to update",
  updateOpenDmg: "Open installer (DMG)",
  updateRevealFile: "Show in file manager",
  updateMacUnsignedHint:
    "macOS DMG is currently unsigned/unnotarized: if Gatekeeper blocks it, right-click → Open or run xattr -cr.",
  updateCopyCommand: "Copy command",
  updateDownloadWithSize: "Download update ({{size}})",
  updateDownloadNow: "Download update",
  updateDownloadCancelledNote: "Update download was cancelled.",
  updateInstallLaunching: "Exiting to apply the update automatically; GitDock will reopen once finished…",
  updateInstallMacOpened: "Opened the DMG image; drag GitDock into Applications to update.",
  updateInstallLinuxRevealed: "Revealed the package in your file manager; install with the command below.",

  // Feedback (issue title and body templates are intentionally not migrated; see the migration report)
  feedbackTitle: "Submit an issue",
  feedbackCloseAria: "Close feedback",
  feedbackHint:
    "You can edit the content. GitDock uploads nothing automatically; the button below only opens the GitHub new-issue page in your default browser, and you review and submit it yourself.",
  feedbackTitleLabel: "Title",
  feedbackBodyLabel: "Body",
  feedbackCopied: "Copied",
  feedbackCopy: "Copy content",
  feedbackOpening: "Opening…",
  feedbackOpenIssue: "Open GitHub new issue",

  // Settings draft: native file picker titles
  draftSelectToolTitle: "Select the compare tool executable",
  draftSelectLazygitTitle: "Select the LazyGit executable",
} satisfies SettingsMessages;

export default settings;
