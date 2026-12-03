import { useState, type ReactNode } from "react";
import { useTranslation } from "../../i18n";
import { TodoDayRow } from "../todos/TodoDayRow";
import { PluginScheduleEditor } from "./PluginScheduleEditor";
import { detailPrefix } from "./PluginTaskDetail";
import { pluginPriority } from "./pluginPriority";
import type { PluginSession } from "./api";
import type { CalendarScheduleEntry } from "./usePluginCalendarSchedule";

type PluginsText = ReturnType<typeof useTranslation>["plugins"];

/** The provider's importance, in the same short badge the list view draws before the title. */
function priorityBadge(session: PluginSession, t: PluginsText): ReactNode {
  const level = pluginPriority(session);
  if (level === "none") return null;
  return (
    <span
      className={`plugin-tasks__priority plugin-tasks__priority--${level}`}
      aria-label={t.priorityLabel(t.priorities[level], session.title)}
    >
      {t.priorities[level]}
    </span>
  );
}

/**
 * One task on the calendar's chosen day: the same check, title and detail entry as the list
 * view, plus the schedule editor, so a task moves to another day without leaving the calendar.
 * The editor writes through the row's own day / time / repeat namespaces; a row without them
 * (an older plugin build) simply does not draw the button, and a finished row is reopened
 * rather than rescheduled, like in the list.
 *
 * A failed write stays on this row and says why, the way the list's rows do. The row's own
 * check keeps going through the page's shared action state, so the two never fight.
 */
export function PluginCalendarRow({ pluginId, session, completed, checkPending, onCheck, allowSchedule, onOpenDetail, schedule }: {
  pluginId: string;
  session: PluginSession;
  completed: boolean;
  /** The page's shared complete / reopen action is in flight. */
  checkPending: boolean;
  onCheck: () => void;
  allowSchedule: boolean;
  schedule: CalendarScheduleEntry;
  onOpenDetail?: (session: PluginSession, opener: HTMLButtonElement) => void;
}) {
  const t = useTranslation().plugins;
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const action = session.action;
  // A row opens its detail popup only when the plugin declared the namespace for it; an older
  // plugin build keeps the plain text row.
  const opens = onOpenDetail && detailPrefix(session);
  return (
    <TodoDayRow
      title={session.title}
      completed={completed}
      beforeTitle={priorityBadge(session, t)}
      error={error}
      onTitleClick={opens && onOpenDetail ? {
        label: t.taskDetail(session.title),
        onClick: (opener) => onOpenDetail(session, opener),
      } : undefined}
      toggle={action ? {
        label: completed ? t.reopenTask(session.title) : t.markComplete(session.title),
        // A write in flight elsewhere on the row blocks the check, like the list's rows.
        pending: checkPending || writing,
        onClick: onCheck,
      } : undefined}
      action={allowSchedule && !completed ? (
        <PluginScheduleEditor
          pluginId={pluginId}
          session={session}
          calendar={schedule}
          onPendingChange={setWriting}
          onError={setError}
        />
      ) : undefined}
    />
  );
}