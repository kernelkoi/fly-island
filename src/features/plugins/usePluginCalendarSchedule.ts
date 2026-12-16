import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { holdIslandPicker } from "../../lib/islandPicker";

export type CalendarScheduleEntry = {
  target: HTMLElement | null;
  active: boolean;
  disabled: boolean;
  date: string | null;
  picking: boolean;
  open: (opener: HTMLButtonElement) => void;
  close: () => void;
  startPicking: () => void;
  setDate: (date: string | null) => void;
  setPending: (pending: boolean) => void;
  saved: (destination: string | null) => void;
};

type Draft = { id: string; date: string | null; month: string; picking: boolean; pending: boolean };

/** A draft belongs to a task, not to the day the calendar is browsing. */
export function usePluginCalendarSchedule(month: string, setMonth: (month: string) => void) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [destination, setDestination] = useState<string | null>(null);
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const jump = useRef<HTMLButtonElement | null>(null);
  const open = draft !== null;
  const pending = draft?.pending ?? false;

  const finish = (sourceMonth: string, next: string | null = null) => {
    setMonth(sourceMonth);
    setDraft(null);
    setDestination(next);
    requestAnimationFrame(() => {
      if (next && jump.current) jump.current.focus({ preventScroll: true });
      else if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    });
  };

  useLayoutEffect(() => (open ? holdIslandPicker() : undefined), [open]);
  useEffect(() => {
    if (!open || !draft) return;
    const restoreMonth = draft.month;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (!pending) {
        setMonth(restoreMonth);
        setDraft(null);
        opener.current?.focus({ preventScroll: true });
      }
    };
    const island = opener.current?.closest(".island");
    const observer = new MutationObserver(() => {
      if (island?.classList.contains("island--expanded")) return;
      setMonth(restoreMonth);
      setDraft(null);
    });
    if (island) observer.observe(island, { attributes: true, attributeFilter: ["class"] });
    document.addEventListener("keydown", onKey);
    return () => {
      observer.disconnect();
      document.removeEventListener("keydown", onKey);
    };
  }, [open, draft, pending, setMonth]);

  const entry = (id: string, due: string): CalendarScheduleEntry => ({
    target,
    active: draft?.id === id,
    disabled: open && draft.id !== id,
    date: draft?.id === id ? draft.date : due,
    picking: draft?.id === id && draft.picking,
    open: (button) => {
      if (open) return;
      opener.current = button;
      setDestination(null);
      setDraft({ id, date: due, month, picking: false, pending: false });
      requestAnimationFrame(() => target?.querySelector<HTMLElement>(".plugin-schedule-edit__inline")?.focus({ preventScroll: true }));
    },
    close: () => { if (draft?.id === id && !pending) finish(draft.month); },
    startPicking: () => {
      if (draft?.id !== id || pending) return;
      setDraft({ ...draft, picking: !draft.picking });
      if (!draft.picking) requestAnimationFrame(() => {
        const calendar = opener.current?.closest(".plugin-calendar");
        const button = calendar?.querySelector<HTMLButtonElement>(`.todo-calendar__day[data-date="${draft.date}"]`)
          ?? calendar?.querySelector<HTMLButtonElement>(".todo-calendar__day");
        button?.focus({ preventScroll: true });
      });
    },
    setDate: (date) => setDraft((current) => current?.id === id && !current.pending ? { ...current, date } : current),
    setPending: (value) => setDraft((current) => current?.id === id ? { ...current, pending: value } : current),
    saved: (next) => { if (draft?.id === id) finish(draft.month, next); },
  });

  return {
    draft,
    entry,
    destination,
    clearDestination: () => setDestination(null),
    jump,
    target,
    setTarget,
    pick: (date: string) => setDraft((current) => current?.picking && !current.pending ? { ...current, date } : current),
    abandon: () => { if (draft) finish(draft.month); },
  };
}
