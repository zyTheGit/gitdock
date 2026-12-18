import { Icon } from "../../assets/icons";
import { useState } from "react";
import { useI18n } from "../../i18n";
import { Modal } from "../../shared/Modal";
import { useEscClose } from "../../shared/useEscClose";

interface GitConfigTargetPickerProps {
  /** 候选目标仓库路径（已排除源仓库、去重）。 */
  repos: string[];
  busy: boolean;
  onConfirm: (paths: string[]) => void;
  onClose: () => void;
}

/** 路径末段作为仓库名，完整路径另行展示，避免长路径挤掉勾选框。 */
function repoName(path: string): string {
  const parts = path.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

/**
 * 从最近/已打开仓库中多选目标，一次把当前仓库的项目级 Git 配置同步过去。
 * 目录选择对话框走系统多选；这里给出无需逐个找目录的快捷路径。
 */
export function GitConfigTargetPicker({
  repos,
  busy,
  onConfirm,
  onClose,
}: GitConfigTargetPickerProps) {
  const { t } = useI18n();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  useEscClose(onClose, busy);
  const toggle = (path: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };
  return (
    <Modal className="git-config-targets-dialog" ariaLabel={t("settings.gitConfigTargetsTitle")} onBackdropClick={onClose}>
      <header>
        <h2>{t("settings.gitConfigTargetsTitle")}</h2>
        <button className="detail-close" onClick={onClose} disabled={busy} aria-label={t("settings.gitConfigTargetsCancel")}>
          <Icon name="close" />
        </button>
      </header>
      <p className="snote">{t("settings.gitConfigTargetsHint")}</p>
      <div className="git-config-targets-toolbar">
        <button type="button" className="link" onClick={() => setSelected(new Set(repos))} disabled={repos.length === 0}>
          {t("settings.gitConfigTargetsAll")}
        </button>
        <button type="button" className="link" onClick={() => setSelected(new Set())} disabled={selected.size === 0}>
          {t("settings.gitConfigTargetsNone")}
        </button>
        <span className="set-foot-grow" />
        <span className="git-config-targets-count">
          {t("settings.gitConfigTargetsSelected", { n: selected.size })}
        </span>
      </div>
      <ul className="git-config-targets-list">
        {repos.length === 0 ? (
          <li className="muted">{t("settings.gitConfigTargetsEmpty")}</li>
        ) : (
          repos.map((path) => (
            <li key={path}>
              <label>
                <input
                  type="checkbox"
                  checked={selected.has(path)}
                  onChange={() => toggle(path)}
                />
                <b>{repoName(path)}</b>
                <code className="mono" title={path}>{path}</code>
              </label>
            </li>
          ))
        )}
      </ul>
      <footer>
        <button type="button" onClick={onClose}>{t("settings.gitConfigTargetsCancel")}</button>
        <button
          type="button"
          className="primary"
          disabled={busy || selected.size === 0}
          onClick={() => onConfirm([...selected])}
        >
          {busy
            ? t("settings.gitConfigCopyBusy")
            : t("settings.gitConfigTargetsConfirm", { n: selected.size })}
        </button>
      </footer>
    </Modal>
  );
}
