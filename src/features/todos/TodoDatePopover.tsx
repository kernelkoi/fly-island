import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useTranslation } from "../../i18n";
import { pickerPopoverPlacement, quickAddDateChoice } from "./datePickerCalendar";
import { TodoMonthGrid } from "./TodoMonthGrid";
import "./TodoDatePopover.css";

/** A calendar drawn inside the todo panel, so WebView2 keeps both focus and stacking order. */
export function TodoDatePopover({ id, value, today, onSelect, onClose, chooseDate = quickAddDateChoice, allowPast = false, fixed = false, anchorRef, popoverRef }: {
  id: string;
  value: string | null;
  today: string;
  onSelect: (date: string | null) => void;
  onClose: () => void;
  /** New todos map an earlier day to the current list; editing a task keeps the chosen day. */
  chooseDate?: (date: string | null, today: string) => string | null;
  allowPast?: boolean;
  /** Anchored to the island shape instead of the button: a scrolling list would clip the month. */
  fixed?: boolean;
  /** The trigger a fixed month measures itself against; it is portaled out of the row. */
  anchorRef?: RefObject<HTMLElement | null>;
  /** Lets the trigger treat clicks in the portaled month as inside itself. */
  popoverRef?: RefObject<HTMLDivElement | null>;
}) {
  const t = useTranslation();
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const ownPopup = useRef<HTMLDivElement>(null);
  const popup = popoverRef ?? ownPopup;

  // A fixed picker is measured against its button once it has a size. It stays inside the island
  // shape rather than the window: the stage around the shape passes clicks through, so a month
  // drawn past it is visible but unclickable (and hovering there collapses the island). The
  // rounded corners are kept clear of the footer with the island's own radii.
  // Held back until placed so the first frame never shows it at the window's corner.
  useLayoutEffect(() => {
    if (!fixed) return;
    const element = popup.current;
    const trigger = anchorRef ? anchorRef.current : element?.parentElement;
    const anchor = trigger?.getBoundingClientRect();
    if (!element || !anchor) return;
    const island = trigger?.closest<HTMLElement>(".island");
    const rect = island?.getBoundingClientRect();
    const px = (length: string) => Number.parseFloat(length) || 0;
    const style = island ? getComputedStyle(island) : null;
    const bounds = rect && style
      ? {
          top: rect.top + Math.max(px(style.borderTopLeftRadius), px(style.borderTopRightRadius)),
          bottom: rect.bottom - Math.max(px(style.borderBottomLeftRadius), px(style.borderBottomRightRadius)),
          left: rect.left,
          right: rect.right,
        }
      : { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth };
    // The layout size, not the animated rect: the opening scale would measure it undersized.
    setPlace(pickerPopoverPlacement(
      { top: anchor.top, bottom: anchor.bottom, right: anchor.right },
      { width: element.offsetWidth, height: element.offsetHeight },
      bounds,
    ));
  }, [fixed, anchorRef, popup]);

  const select = (date: string | null) => { onSelect(chooseDate(date, today)); onClose(); };

  return (
    <div
      ref={popup}
      id={id}
      className={`todo-date-popover${fixed ? " todo-date-popover--fixed" : ""}`}
      role="dialog"
      aria-label={t.notebook.pickDate}
      style={fixed ? { top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? undefined : "hidden" } : undefined}
      onKeyDown={(event) => {
        if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); }
      }}
    >
      <TodoMonthGrid value={value} today={today} allowPast={allowPast} onPick={select} />
      <div className="todo-date-popover__footer">
        <button type="button" onClick={() => select(today)}>{t.notebook.dateToday}</button>
        <button type="button" onClick={() => select(null)}>{t.notebook.clearDate}</button>
      </div>
    </div>
  );
}
