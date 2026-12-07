import { memo, useState } from "react";
import { Check } from "lucide-react";
import { PluginDeleteButton } from "./PluginDeleteButton";
import { PluginFocusButton } from "./PluginFocusButton";
import { PluginScheduleEditor } from "./PluginScheduleEditor";
import { detailPrefix } from "./PluginTaskDetail";
import { pluginPriority } from "./pluginPriority";
import { listLabel } from "./pluginTaskLists";
import { useTranslation } from "../../i18n";
import type { PluginPageText } from "../../i18n/sections/plugins";
import type { PluginTaskControls } from "./usePluginTaskControls";
import { runPluginAction, type PluginSession } from "./api";
import { pluginFailureDetail } from "./errors";
import type { PluginFocusController } from "./pluginFocus";
import "../todos/TodoListItem.css";

/** The due wording of a task row. The plugin sends only the day, repeat flag and bucket; saying
 *  them in the user's language is this side's job, so a plugin never ships localized detail text. */
function dueDetail(session: PluginSession, t: PluginPageText, todayMillis: number) {
  const { due } = session;
  if (!due) return null;
  const days = Math.round((Date.parse(due) - todayMillis) / 86_400_000);
  // The plugin's bucket is the authority on overdue: it also knows a timed task's clock, which
  // the row's day cannot carry. Older snapshots without a bucket fall back to the day alone.
  const overdue = session.bucket === "overdue" || (session.bucket == null && days < 0);
  if (overdue) {
    if (session.repeat === true) return t.repeatsOverdue(-days);
    return days < 0 ? t.overdueDays(-days) : t.overdueToday;
  }
  if (session.repeat === true) return days <= 0 ? t.repeatsToday : t.repeatsSince(due);
  if (days < 0) return t.overdueDays(-days);
  if (days === 0) return t.dueToday;
  return t.dueOn(due);
}

/**
 * The line under a title. A task row says when it is due, and which list only while every list is
 * in view — the filter button already names the list once one is picked. An agent session keeps its
 * status word, which a to-do has no use for.
 */
function rowDetail(session: PluginSession, statusLabel: string, t: PluginPageText, showList: boolean, todayMillis: number) {
  const parts = session.kind === "task"
    ? [showList ? listLabel(session, t.inbox) : null, dueDetail(session, t, todayMillis)]
    : [statusLabel, session.detail, session.cwd];
  return parts.filter(Boolean).join(" · ");
}

/** One task row in the todo page's own item shape: a check on the left, title and detail. */
export const TaskRow = memo(function TaskRow({ pluginId, session, locale, showList, todayMillis, focus, controls, onOpenDetail }: {
  pluginId: string;
  session: PluginSession;
  locale: "zh-CN" | "en";
  showList: boolean;
  focus: PluginFocusController;
  todayMillis: number;
  controls: PluginTaskControls;
  onOpenDetail: (session: PluginSession, opener: HTMLButtonElement) => void;
}) {
  const t = useTranslation().plugins;
  const [pending, setPending] = useState(false);
  const [editingDate, setEditingDate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const completed = session.status === "completed";
  const showActions = controls.deleteTask || (!completed && (controls.schedule || controls.focus));
  const statusLabel = session.status === "waiting" ? t.waiting : session.status === "running" ? t.running : t.completed;
  const detail = rowDetail(session, statusLabel, t, showList, todayMillis);
  // The row being worked on; only one task can be the focus at a time.
  const isFocused = controls.focus && focus.focus?.pluginId === pluginId && focus.focus.taskId === session.id;
  // The provider's own importance; "none" is not drawn at all.
  const priority = pluginPriority(session);
  // Clicking the row's text opens its detail popup, but only when the row declares the
  // namespace for it: an older plugin build keeps plain, non-clickable rows.
  const hasDetail = controls.details && Boolean(detailPrefix(session));
  const title = (
    <>
      {priority !== "none" && (
        <span
          className={`plugin-tasks__priority plugin-tasks__priority--${priority}`}
          aria-label={t.priorityLabel(t.priorities[priority], session.title)}
        >
          {t.priorities[priority]}
        </span>
      )}
      {session.title}
    </>
  );
  return (
    <div className={`todo-item todo-item--readonly plugin-tasks__row${showActions ? " plugin-tasks__row--focusable" : ""}${completed ? " todo-item--done" : ""}${isFocused ? " todo-item--active" : ""}`} role="listitem">
      <button
        className="todo-check"
        type="button"
        aria-pressed={completed}
        disabled={pending || editingDate || !session.action}
        aria-label={completed ? t.reopenTask(session.title) : t.markComplete(session.title)}
        data-tip={completed ? t.reopenTask(session.title) : t.markComplete(session.title)}
        onClick={() => {
          if (!session.action || pending) return;
          setPending(true);
          setError(null);
          // Completing moves the row into the done group, undoing moves it back out. Either way
          // the plugin republishes; on failure the row stays here and says why.
          void runPluginAction(pluginId, session.action)
            .catch((actionError) => setError(pluginFailureDetail(actionError, t) ?? String(actionError)))
            .finally(() => setPending(false));
        }}
      >
        {completed && <Check size={14} strokeWidth={2.5} aria-hidden="true" />}
      </button>
      <div className="plugin-tasks__text">
        {hasDetail ? (
          <button className="plugin-tasks__open" type="button" aria-label={t.taskDetail(session.title)} onClick={(event) => onOpenDetail(session, event.currentTarget)}>
            <span className="todo-title" lang={locale}>{title}</span>
            {detail && <span className="plugin-tasks__detail" lang={locale}>{detail}</span>}
          </button>
        ) : (
          <>
            <span className="todo-title" lang={locale}>{title}</span>
            {detail && <span className="plugin-tasks__detail" lang={locale}>{detail}</span>}
          </>
        )}
        {error && <span className="plugin-tasks__error" role="alert">{error}</span>}
      </div>
      {showActions && <span className="plugin-tasks__actions">
        {/* Deleting removes the task outright, unlike the check that closes it for today; a row
            without the namespace (an older plugin build) keeps no door to destruction. */}
        {controls.deleteTask && <PluginDeleteButton pluginId={pluginId} session={session} onError={setError} />}
        {!completed && (
          <>
            {/* The schedule editor writes through the row's day / time / repeat namespaces; a row
                without any of them (an older plugin build) simply does not draw the button. */}
            {controls.schedule && <PluginScheduleEditor
              pluginId={pluginId}
              session={session}
              onPendingChange={setEditingDate}
              onError={setError}
            />}
            {/* Starting a task is this side's own act: the provider's task is not written to. */}
            {controls.focus && <PluginFocusButton
              title={session.title}
              active={isFocused}
              timer={isFocused ? focus.timer : null}
              minutes={focus.minutesFor(pluginId, session.id)}
              onToggle={() => focus.toggle(pluginId, session.id, session.title)}
              onMinutesChange={(minutes) => focus.chooseMinutes(pluginId, session.id, minutes)}
              onStartRound={(minutes) => focus.startRound(pluginId, session.id, session.title, minutes)}
            />}
          </>
        )}
      </span>}
    </div>
  );
});
