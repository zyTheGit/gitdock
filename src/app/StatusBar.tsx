import { Icon } from "../assets/icons";
import { useI18n } from "../i18n";
import { useUpdateDownload } from "./useUpdateDownload";
import type {
  AppInfoDto,
  RepoStateDto,
  SettingsDto,
  UpdateDownloadState,
} from "../shared/types";

export interface StatusBarProps {
  busy: boolean;
  repo: RepoStateDto | null;
  info: AppInfoDto | null;
  settings: SettingsDto | null;
  fontScale: number;
  /** 底部面板打开且终端标签活动；按钮按下则收起面板，否则切到终端标签。 */
  terminalActive: boolean;
  terminalRunning: boolean;
  terminalShortcut: string;
  commandPaletteShortcut: string;
  updateVersion: string | null;
  onToggleTerminal: () => void;
  onOpenCommandPalette: () => void;
  onOpenUpdate: () => void;
}

type UpdateChipMeta =
  | { kind: "ready" }
  | { kind: "verifying" }
  | { kind: "downloading"; pct: number | null }
  | { kind: "available" };

function resolveUpdateChip(
  updateVersion: string | null,
  download: UpdateDownloadState,
): UpdateChipMeta | null {
  if (!updateVersion) {
    return null;
  }
  const active =
    download.version === null || download.version === updateVersion ? download : null;
  if (active?.status === "ready" && active.result) {
    return { kind: "ready" };
  }
  if (active?.status === "verifying") {
    return { kind: "verifying" };
  }
  if (active?.status === "downloading") {
    const total = active.totalBytes;
    const pct =
      total && total > 0
        ? Math.min(100, Math.round((active.downloadedBytes / total) * 100))
        : null;
    return { kind: "downloading", pct };
  }
  return { kind: "available" };
}

export function StatusBar({
  busy,
  repo,
  info,
  settings,
  fontScale,
  terminalActive,
  terminalRunning,
  terminalShortcut,
  commandPaletteShortcut,
  updateVersion,
  onToggleTerminal,
  onOpenCommandPalette,
  onOpenUpdate,
}: StatusBarProps) {
  const { t } = useI18n();
  const download = useUpdateDownload();
  const updateChip = resolveUpdateChip(updateVersion, download);
  const updateLabel =
    updateChip?.kind === "ready"
      ? t("shell.updateReadyToRestart")
      : updateChip?.kind === "verifying"
        ? t("shell.updateVerifying")
        : updateChip?.kind === "downloading"
          ? updateChip.pct !== null
            ? t("shell.updateDownloadingPct", { pct: updateChip.pct })
            : t("shell.updateDownloading")
          : t("shell.updateAvailable");
  const updateTitle =
    updateChip?.kind === "ready" && updateVersion
      ? t("shell.updateReadyToRestartTitle", { version: updateVersion })
      : updateVersion
        ? t("shell.updateAvailableTitle", { version: updateVersion })
        : "";
  return (
    <footer className="statusbar">
      <span>{busy ? t("shell.busy") : repo ? t("shell.ready") : t("shell.noRepository")}</span>
      <span className="statusbar-right">
        <span className="mono">
          {info ? `git ${info.git_version ?? t("shell.unknown")} · ${info.platform}` : ""}
          {repo && settings ? ` · ${settings.watch_enabled ? t("shell.watchEnabled") : t("shell.watchDisabled")}` : ""}
          {` · ${t("shell.zoomLevel", { n: Math.round(fontScale * 100) })}`}
        </span>
        {updateChip && (
          <button
            className={updateChip.kind === "ready" ? "update-status-chip is-ready" : "update-status-chip"}
            onClick={onOpenUpdate}
            aria-label={updateTitle}
            title={updateTitle}
          >
            <span className="update-status-dot" aria-hidden="true" />
            {updateLabel}
          </button>
        )}
        <button
          type="button"
          className="command-palette-status-button"
          onClick={onOpenCommandPalette}
          aria-label={t("commands.title")}
          title={`${t("commands.title")} (${commandPaletteShortcut})`}
        >
          <span>{t("commands.title")}</span>
          <kbd className="mono">{commandPaletteShortcut}</kbd>
        </button>
        {repo && (
          <button
            className={terminalActive ? "terminal-status-button active" : "terminal-status-button"}
            onClick={onToggleTerminal}
            aria-label={terminalActive ? t("shell.collapseTerminal") : t("shell.openTerminal")}
            aria-pressed={terminalActive}
            title={
              terminalActive
                ? t("shell.collapseTerminalTitle", { shortcut: terminalShortcut })
                : t("shell.openTerminalTitle", { shortcut: terminalShortcut })
            }
          >
            <Icon name="terminalStatus" />
            {terminalRunning && <span className="terminal-status-dot" aria-hidden="true" />}
          </button>
        )}
      </span>
    </footer>
  );
}
