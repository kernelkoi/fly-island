import { useCallback, useEffect, useId, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Play, SlidersHorizontal, Square, Timer, TimerOff } from "lucide-react";
import { useTranslation } from "../../i18n";
import { TodoCountdown } from "../todos/TodoCountdown";
import { TodoDurationPicker } from "../todos/TodoDurationPicker";
import { usePopover } from "./usePluginPopover";
import "./PluginTaskMenu.css";
import "./PluginFocusButton.css";

/** The two lengths the menu starts without a further step. */
const PRESETS = [15, 25];

/**
 * The row's focus control, split in two: Start/Stop on the left, and a menu on the right for the
 * round's length — no countdown, 15 or 25 minutes, or a length of the user's own. Picking a timed
 * length starts the round at once, so a task can be started in one click; while it runs the left
 * half shows the remaining time. The menu shares the ⋯ menu's skin and closing rules (Escape hands
 * the keyboard back to the trigger; a click away, a blur or the island folding closes it).
 */
export function PluginFocusButton({ title, active, timer, minutes, onToggle, onFocusWithoutTimer, onMinutesChange, onStartRound }: {
  title: string;
  active: boolean;
  timer: { endsAt: number; notified: boolean } | null;
  minutes: number;
  onToggle: () => void;
  onFocusWithoutTimer: () => void;
  onMinutesChange: (minutes: number) => void;
  onStartRound: (minutes: number) => void;
}) {
  const { todo: t, plugins } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const { buttonRef, popoverRef, place } = usePopover(menuOpen, () => setMenuOpen(false));
  const id = useId();
  const label = active ? t.stop : t.start;

  const closeMenu = useCallback((refocus: boolean) => {
    setMenuOpen(false);
    if (refocus) buttonRef.current?.focus({ preventScroll: true });
  }, [buttonRef]);

  // Escape closes the menu and hands the keyboard back to the trigger; stopping it here keeps the
  // island's own Escape handling from firing underneath.
  useEffect(() => {
    if (!menuOpen) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      closeMenu(true);
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [menuOpen, closeMenu]);

  // Focus follows the menu's first choice once it is placed; a hidden panel cannot take it.
  useLayoutEffect(() => {
    if (!menuOpen || !place) return;
    popoverRef.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }, [menuOpen, place, popoverRef]);

  const choose = (action: () => void) => {
    setMenuOpen(false);
    action();
  };
  const chooseCustom = () => {
    setMenuOpen(false);
    setCustomOpen(true);
  };

  return (
    <div className={active ? "plugin-focus plugin-focus--active" : "plugin-focus"}>
      <button
        className={active ? "todo-start plugin-tasks__focus todo-start--active" : "todo-start plugin-tasks__focus"}
        type="button"
        aria-label={t.actionOnTask(label, title)}
        data-tip={t.actionOnTask(label, title)}
        aria-pressed={active}
        onClick={onToggle}
      >
        {active ? <Square size={11} strokeWidth={2.4} aria-hidden="true" /> : <Play size={13} strokeWidth={2.4} aria-hidden="true" />}
        {active && timer && !timer.notified && <TodoCountdown endsAt={timer.endsAt} />}
      </button>
      <button
        ref={buttonRef}
        className="plugin-focus__more"
        type="button"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-controls={menuOpen ? id : undefined}
        aria-label={plugins.focusMenu(title)}
        data-tip={plugins.focusMenu(title)}
        onClick={() => {
          setMenuOpen((open) => !open);
          setCustomOpen(false);
        }}
      >
        <ChevronDown size={11} strokeWidth={2.6} aria-hidden="true" />
      </button>
      {menuOpen && createPortal(
        <div
          ref={popoverRef}
          id={id}
          className="plugin-task-menu plugin-focus-menu"
          role="menu"
          aria-label={plugins.focusMenu(title)}
          style={{ top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? undefined : "hidden" }}
        >
          <button
            className="plugin-task-menu__item"
            type="button"
            role="menuitem"
            data-focus-minutes="none"
            onClick={() => choose(onFocusWithoutTimer)}
          >
            <TimerOff size={14} strokeWidth={2.2} aria-hidden="true" />
            <span>{plugins.focusNoTimer}</span>
          </button>
          {PRESETS.map((value) => (
            <button
              key={value}
              className="plugin-task-menu__item"
              type="button"
              role="menuitem"
              data-focus-minutes={value}
              onClick={() => choose(() => onStartRound(value))}
            >
              <Timer size={14} strokeWidth={2.2} aria-hidden="true" />
              <span>{t.minutes(value)}</span>
            </button>
          ))}
          <button
            className="plugin-task-menu__item"
            type="button"
            role="menuitem"
            data-focus-minutes="custom"
            onClick={chooseCustom}
          >
            <SlidersHorizontal size={14} strokeWidth={2.2} aria-hidden="true" />
            <span>{plugins.focusCustom}</span>
          </button>
        </div>,
        document.body,
      )}
      {customOpen && (
        <TodoDurationPicker
          anchor={buttonRef}
          minutes={minutes}
          onChange={onMinutesChange}
          onStart={(chosen) => {
            setCustomOpen(false);
            onStartRound(chosen);
          }}
          onClose={(refocus) => {
            setCustomOpen(false);
            if (refocus) buttonRef.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </div>
  );
}
