import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "../../i18n";
import { holdIslandPicker } from "../../lib/islandPicker";
import type { TodoRepeat } from "./recurrence.ts";
import { TodoRepeatFields } from "./TodoRepeatFields.tsx";
import "./TodoRepeatPicker.css";

const GAP = 6;
const EDGE = 6;

/** A small repeat picker floating above the repeat button, like the duration setter. */
export function TodoRepeatPicker({ anchor, repeat, defaultDate, onChange, onClose, onApply, showTime = false, time = "", onTimeChange, startDate, onStartDateChange, compact = false, expanded = false, onExpand, previewDate, stopDate }: {
  anchor: RefObject<HTMLButtonElement | null>;
  repeat: TodoRepeat | null;
  /** The day the todo is for; seeds the weekly weekday and monthly day-of-month. */
  defaultDate?: string;
  onChange: (repeat: TodoRepeat | null) => void;
  onClose: (refocus: boolean) => void;
  /** When provided, the picker shows a confirm button and treats closing as cancel. */
  onApply?: () => void;
  /** Show a reminder-time field so repeat and time are set together. */
  showTime?: boolean;
  time?: string;
  onTimeChange?: (time: string) => void;
  /** The first day the series runs; edited from the compact Today picker. */
  startDate?: string;
  onStartDateChange?: (date: string) => void;
  compact?: boolean;
  /** Reveals the interval / weekday / month controls beside the compact start date. */
  expanded?: boolean;
  onExpand?: () => void;
  /** Resolved next-occurrence preview from the save logic (full editor). */
  previewDate?: string;
  /** The one-off date kept when stopping a series (full editor / Today). */
  stopDate?: string;
}) {
  const t = useTranslation();
  const card = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ top: number; left: number; below: boolean } | null>(null);
  const focused = useRef(false);
  const close = useRef(onClose);
  close.current = onClose;
  const placedAt = useRef<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const button = anchor.current;
    const box = card.current;
    if (!button || !box) return;
    const rect = button.getBoundingClientRect();
    placedAt.current = { top: rect.top, left: rect.left };
    const size = box.getBoundingClientRect();
    const island = button.closest(".island")?.getBoundingClientRect();
    const topEdge = Math.max(EDGE, (island?.top ?? 0) + EDGE);
    const bottomEdge = Math.min(window.innerHeight, island?.bottom ?? window.innerHeight) - EDGE;
    const above = rect.top - GAP - size.height;
    const below = above < topEdge && bottomEdge - rect.bottom > rect.top - topEdge;
    const top = Math.max(topEdge, Math.min(below ? rect.bottom + GAP : above, bottomEdge - size.height));
    const minLeft = Math.max(EDGE, (island?.left ?? 0) + EDGE);
    const maxLeft = Math.min(window.innerWidth, island?.right ?? window.innerWidth) - size.width - EDGE;
    const left = Math.max(minLeft, Math.min(rect.left + rect.width / 2 - size.width / 2, maxLeft));
    setPlace({ top, left, below });
  }, [anchor, repeat, expanded]);

  useLayoutEffect(() => holdIslandPicker(), []);

  useLayoutEffect(() => {
    if (place && !focused.current) {
      card.current?.querySelector<HTMLButtonElement>('.todo-repeat-fields__kind[aria-pressed="true"]')?.focus({ preventScroll: true });
      focused.current = true;
    }
  }, [place]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!card.current?.contains(target) && !anchor.current?.contains(target)) close.current(false);
    };
    const onScroll = (event: Event) => {
      if (card.current?.contains(event.target as Node)) return;
      const rect = anchor.current?.getBoundingClientRect();
      const placed = placedAt.current;
      if (!rect || !placed || Math.abs(rect.top - placed.top) > 1 || Math.abs(rect.left - placed.left) > 1) close.current(false);
    };
    const onFocus = (event: FocusEvent) => {
      const target = event.target as Node;
      if (!card.current?.contains(target) && !anchor.current?.contains(target)) close.current(false);
    };
    const island = anchor.current?.closest(".island");
    const collapse = new MutationObserver(() => {
      if (!island?.classList.contains("island--expanded")) close.current(false);
    });
    if (island) collapse.observe(island, { attributes: true, attributeFilter: ["class"] });
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("scroll", onScroll, true);
    document.addEventListener("focusin", onFocus, true);
    return () => {
      collapse.disconnect();
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("focusin", onFocus, true);
    };
  }, [anchor]);

  const root = anchor.current?.closest(".stage") ?? document.body;
  return createPortal(
    <div
      ref={card}
      className={place?.below ? "todo-repeat-picker todo-repeat-picker--below" : "todo-repeat-picker"}
      role="dialog"
      aria-label={t.notebook.repeatKind}
      style={{ top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? undefined : "hidden" }}
      onKeyDown={(event) => {
        if (event.key === "Escape") { event.stopPropagation(); onClose(true); }
      }}
    >
      <TodoRepeatFields repeat={repeat} defaultDate={defaultDate} onChange={onChange} startDate={startDate} onStartDateChange={onStartDateChange} compact={compact} expanded={expanded} onExpand={onExpand} previewDate={previewDate} stopDate={stopDate} />
      {showTime && (
        <div className="todo-repeat-picker__time">
          <span>{t.notebook.reminderTime}</span>
          <input type="time" className="todo-reminder-time" value={time} aria-label={t.notebook.reminderTime}
            onChange={(event) => onTimeChange?.(event.currentTarget.value)} />
        </div>
      )}
      {onApply && (
        <div className="todo-repeat-picker__actions">
          <button type="button" className="todo-repeat-picker__cancel" onClick={() => onClose(true)}>{t.notebook.repeatCancel}</button>
          <button type="button" className="todo-repeat-picker__apply" onClick={() => onApply()}>{t.notebook.repeatApply}</button>
        </div>
      )}
    </div>,
    root,
  );
}
