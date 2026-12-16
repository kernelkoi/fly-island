import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Flag, FlagOff } from "lucide-react";
import { useTranslation } from "../../i18n";
import { holdIslandPicker } from "../../lib/islandPicker";
import { PLUGIN_PRIORITY_FILTERS, type PluginPriority } from "./pluginPriority";

const GAP = 6;
const EDGE = 6;

/**
 * The quick-add's priority picker: one small flag button inside the input row that opens a
 * four-level menu. The chips the first cut of R35 used took a whole row of the island's width;
 * the menu keeps the same choice one click deep without the footprint, in the shape the page's
 * other pickers (sort, list) already use.
 */
export function PluginQuickAddPriority({ value, disabled = false, onChange }: {
  value: PluginPriority;
  disabled?: boolean;
  onChange: (level: PluginPriority) => void;
}) {
  const t = useTranslation().plugins;
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const label = t.priorities[value];
  const unset = value === "none";

  // Placed under the button, above it when the page bottom is close, and kept inside the window.
  useLayoutEffect(() => {
    if (!open) {
      setPlace(null);
      return;
    }
    const button = buttonRef.current;
    const menu = menuRef.current;
    if (!button || !menu) return;
    const rect = button.getBoundingClientRect();
    const size = menu.getBoundingClientRect();
    const left = Math.min(Math.max(rect.right - size.width, EDGE), window.innerWidth - size.width - EDGE);
    const below = rect.bottom + GAP + size.height <= window.innerHeight - EDGE;
    setPlace({ top: Math.max(EDGE, below ? rect.bottom + GAP : rect.top - GAP - size.height), left });
  }, [open]);

  // Keep the island open while the menu is: it is a short-lived interaction, like the date picker.
  useLayoutEffect(() => (open ? holdIslandPicker() : undefined), [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent | FocusEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    };
    // The plugins page stays mounted while collapsed; close when the island is no longer expanded.
    const island = buttonRef.current?.closest(".island");
    const observer = new MutationObserver(() => {
      if (!island?.classList.contains("island--expanded")) setOpen(false);
    });
    if (island) observer.observe(island, { attributes: true, attributeFilter: ["class"] });
    const blur = () => setOpen(false);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    window.addEventListener("blur", blur);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      window.removeEventListener("blur", blur);
    };
  }, [open]);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <button
        ref={buttonRef}
        className={`plugin-quick-add__priority-button${unset ? "" : " plugin-quick-add__priority-button--set"}`}
        type="button"
        aria-label={t.pickPriority(label)}
        data-tip={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={disabled}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (open && event.key === "Escape") {
            event.stopPropagation();
            close(true);
          }
        }}
      >
        {unset ? <FlagOff size={13} strokeWidth={2.2} aria-hidden="true" />
          : <Flag size={13} strokeWidth={2.2} aria-hidden="true" />}
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          id={id}
          className="plugin-sort-menu plugin-quick-add__priority-menu"
          role="menu"
          aria-label={t.pickPriority(label)}
          style={{ top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? undefined : "hidden" }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              close(true);
            }
          }}
        >
          {PLUGIN_PRIORITY_FILTERS.map((level) => {
            const active = level === value;
            return (
              <button
                key={level}
                className="plugin-sort-menu__item"
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  onChange(level);
                  close(true);
                }}
              >
                <span className="plugin-sort-menu__check" aria-hidden="true">
                  {active && <Check size={12} strokeWidth={3} />}
                </span>
                <span className="plugin-sort-menu__text">
                  <span className="plugin-sort-menu__label">{t.priorities[level]}</span>
                </span>
              </button>
            );
          })}
        </div>,
        document.body,
      )}
    </>
  );
}
