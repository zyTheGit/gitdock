import { useEffect, useRef, useState } from "react";
import { consumeEsc } from "../../shared/esc";
import { IconDown } from "./ConflictIcons";

export type MergerMenuEntry =
  | { type: "section"; label: string }
  | {
      type: "button";
      label: string;
      onClick: () => void;
      disabled?: boolean;
      active?: boolean;
      danger?: boolean;
    }
  | {
      type: "checkbox";
      label: string;
      checked: boolean;
      onChange: (value: boolean) => void;
    };

interface MergerMenuProps {
  label: string;
  ariaLabel: string;
  entries: MergerMenuEntry[];
  align?: "left" | "right";
}

/** Lightweight dropdown used to collapse low-frequency merge controls. */
export function MergerMenu({ label, ariaLabel, entries, align = "right" }: MergerMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    document.documentElement.dataset.crMenuOpen = "1";
    const onClickOutside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        consumeEsc(event);
        event.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("click", onClickOutside, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      delete document.documentElement.dataset.crMenuOpen;
      window.removeEventListener("click", onClickOutside, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  return (
    <div className={`cr-menu${align === "left" ? " is-left" : ""}`} ref={rootRef}>
      <button
        type="button"
        className="cr-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span>{label}</span>
        <IconDown size={12} />
      </button>
      {open && (
        <div className="cr-menu-pop" role="menu">
          {entries.map((entry, index) => {
            if (entry.type === "section") {
              return (
                <div className="cr-menu-section" key={`sec-${index}`}>
                  {entry.label}
                </div>
              );
            }
            if (entry.type === "checkbox") {
              return (
                <label className="cr-menu-item cr-menu-check-row" key={`chk-${index}`} role="menuitemcheckbox" aria-checked={entry.checked}>
                  <input type="checkbox" checked={entry.checked} onChange={(e) => entry.onChange(e.target.checked)} />
                  <span>{entry.label}</span>
                </label>
              );
            }
            return (
              <button
                type="button"
                role="menuitem"
                key={`btn-${index}`}
                className={`cr-menu-item${entry.active ? " is-active" : ""}${entry.danger ? " is-danger" : ""}`}
                disabled={entry.disabled}
                onClick={() => {
                  setOpen(false);
                  entry.onClick();
                }}
              >
                <span>{entry.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
