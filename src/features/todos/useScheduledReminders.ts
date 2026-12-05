import { useEffect } from "react";
import { pendingReminders, takeDueReminders } from "./scheduledReminder";
import { updateTodoStorage } from "./storage";
import type { TodoItem } from "./types";

export function useScheduledReminders(
  todos: TodoItem[],
  enabled: boolean,
  notify: (titles: string[]) => void,
) {
  useEffect(() => {
    if (!enabled || !todos.some((todo) => todo.remindAt !== undefined && !todo.completed)) return;
    let timer: number | undefined;
    let disposed = false;
    const check = () => {
      let titles: string[] = [];
      const saved = updateTodoStorage(({ todos: latest }) => {
        if (disposed) return;
        window.clearTimeout(timer);
        const now = Date.now();
        const due = takeDueReminders(latest, now);
        titles = due.titles;
        const next = pendingReminders(due.todos).reduce((earliest, { at }) => Math.min(earliest, at), Infinity);
        if (Number.isFinite(next)) timer = window.setTimeout(check, Math.min(60_000, next - now));
        return titles.length ? { todos: due.todos } : undefined;
      });
      if (saved && titles.length) notify(titles);
    };
    check();
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [enabled, notify, todos]);
}
