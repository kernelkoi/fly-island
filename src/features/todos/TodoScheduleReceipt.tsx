import { dayHeading } from "./calendar";
import { useTranslation } from "../../i18n";
import type { ScheduledTodo } from "./types";
import "./TodoScheduleReceipt.css";

export function TodoScheduleReceipt({ todo, today, onView }: {
  todo: ScheduledTodo;
  today: string;
  onView: () => void;
}) {
  const t = useTranslation();
  const date = dayHeading(todo.date, today, t.notebook);
  const time = todo.remindAt === undefined ? "" : new Intl.DateTimeFormat(t.localeTag, {
    hour: "numeric", minute: "2-digit",
  }).format(todo.remindAt);
  return (
    <div className="todo-schedule-receipt">
      <span role="status">{t.notebook.scheduleSaved(time ? `${date} ${time}` : date)}</span>
      <button type="button" onClick={onView}>{t.notebook.viewSchedule}</button>
    </div>
  );
}
