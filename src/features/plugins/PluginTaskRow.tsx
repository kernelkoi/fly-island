import { memo, useEffect, useState } from "react";
import { Check } from "lucide-react";
import { PluginFocusButton } from "./PluginFocusButton";
import { detailPrefix } from "./PluginTaskDetail";
import { PluginTaskMenu } from "./PluginTaskMenu";
import { taskMenuActions, type PluginMoveTarget } from "./pluginTaskMenuActions";
import { pluginPriority } from "./pluginPriority";
import { parseRule, repeatSummary } from "./pluginRepeatRule";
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
    if (session.repeat === true) return withRepeatRule(t.repeatsOverdue(-days), session, t);
    return days < 0 ? t.overdueDays(-days) : t.overdueToday;
  }
  if (session.repeat === true) return withRepeatRule(days <= 0 ? t.repeatsToday : t.repeatsSince(due), session, t);
  if (days < 0) return t.overdueDays(-days);
  if (days === 0) return t.dueToday;
  return t.dueOn(due);
}

/** A repeating row also says which rule it follows, so the schedule is readable without opening
 *  the editor. Rules the presets cannot spell stay out of the row and show in the editor only. */
function withRepeatRule(text: string, session: PluginSession, t: PluginPageText) {
  const { fields, custom } = parseRule(session.repeatRule, session.due);
  const summary = custom ? null : repeatSummary(fields, t);
  return summary ? `${text} · ${summary}` : text;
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

/** How long the row keeps saying it copied. */
const COPIED_MS = 1_800;

/** One task row in the todo page's own item shape: a check on the left, title and detail. */
export const TaskRow = memo(function TaskRow({ pluginId, session, locale, showList, todayMillis, focus, controls, moveTargets, onOpenDetail }: {
  pluginId: string;
  session: PluginSession;
  locale: "zh-CN" | "en";
  showList: boolean;
  focus: PluginFocusController;
  todayMillis: number;
  controls: PluginTaskControls;
  moveTargets: PluginMoveTarget[];
  onOpenDetail: (session: PluginSession, opener: HTMLButtonElement) => void;
}) {
  const t = useTranslation().plugins;
  const [pending, setPending] = useState(false);
  const [menuPending, setMenuPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Right-clicking the title copies it; this is the row's own short-lived "copied" line.
  const [copied, setCopied] = useState(false);
  // A failed copy says so in the row, next to whatever the plugin's own actions reported.
  const [copyError, setCopyError] = useState<string | null>(null);
  const completed = session.status === "completed";
  const menu = taskMenuActions(session, controls, moveTargets);
  const showMenu = menu.schedule || menu.move || menu.remove;
  const showActions = showMenu || (!completed && controls.focus);
  const statusLabel = session.status === "waiting" ? t.waiting : session.status === "running" ? t.running : t.completed;
  const detail = rowDetail(session, statusLabel, t, showList, todayMillis);
  // The row being worked on; only one task can be the focus at a time.
  const isFocused = controls.focus && focus.focus?.pluginId === pluginId && focus.focus.taskId === session.id;
  // The provider's own importance; "none" is not drawn at all.
  const priority = pluginPriority(session);
  // The row's text is one button. A left click opens the detail popup, the gesture the row has
  // always answered; copying the title — the row's most wanted hand-off — sits on the right
  // button, which costs no popup. Only rows that declared the detail namespace get the button: an
  // older plugin build keeps plain, non-clickable rows.
  const hasDetail = controls.details && Boolean(detailPrefix(session));
  // Says "copied" for a moment, then the detail line comes back.
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), COPIED_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const copyTitle = () => {
    const clipboard = navigator.clipboard;
    if (!clipboard) {
      setCopyError(t.copyFailed);
      return;
    }
    setCopyError(null);
    void clipboard.writeText(session.title)
      .then(() => setCopied(true))
      .catch(() => setCopyError(t.copyFailed));
  };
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
    <div className={`todo-item todo-item--readonly plugin-tasks__row${showActions ? " plugin-tasks__row--actions" : ""}${completed ? " todo-item--done" : ""}${isFocused ? " todo-item--active" : ""}`} role="listitem">
      <button
        className="todo-check"
        type="button"
        aria-pressed={completed}
        disabled={pending || menuPending || !session.action}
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
          <button
            className="plugin-tasks__open"
            type="button"
            aria-label={t.taskDetail(session.title)}
            data-tip={copied ? t.titleCopied : t.copyTitleHint}
            onClick={(event) => onOpenDetail(session, event.currentTarget)}
            onContextMenu={(event) => {
              // The right button copies instead of opening the browser's menu, which has nothing
              // to offer a task row. The detail stays one left click away.
              event.preventDefault();
              copyTitle();
            }}
            onKeyDown={(event) => {
              // Enter and Space open the detail, as the button's own click does. The context-menu
              // key and Shift+Enter are the keyboard doors to a copy, since a right button is not
              // always at hand.
              if (event.key === "ContextMenu" || (event.key === "Enter" && event.shiftKey)) {
                event.preventDefault();
                copyTitle();
              }
            }}
          >
            <span className="todo-title" lang={locale}>{title}</span>
            {detail && !copied && <span className="plugin-tasks__detail" lang={locale}>{detail}</span>}
            {copied && <span className="plugin-tasks__copied" lang={locale} role="status">{t.titleCopied}</span>}
          </button>
        ) : (
          <>
            <span className="todo-title" lang={locale}>{title}</span>
            {detail && <span className="plugin-tasks__detail" lang={locale}>{detail}</span>}
          </>
        )}
        {error && <span className="plugin-tasks__error" role="alert">{error}</span>}
        {copyError && <span className="plugin-tasks__error" role="alert">{copyError}</span>}
      </div>
      {showActions && <span className="plugin-tasks__actions">
        {/* Starting a task is this side's own act: the provider's task is not written to, and
            it is the row's most frequent door, so it stays beside the title. */}
        {!completed && controls.focus && <PluginFocusButton
          title={session.title}
          active={isFocused}
          timer={isFocused ? focus.timer : null}
          minutes={focus.minutesFor(pluginId, session.id)}
          onToggle={() => focus.toggle(pluginId, session.id, session.title)}
          onFocusWithoutTimer={() => focus.startWithoutTimer(pluginId, session.id, session.title)}
          onMinutesChange={(minutes) => focus.chooseMinutes(pluginId, session.id, minutes)}
          onStartRound={(minutes) => focus.startRound(pluginId, session.id, session.title, minutes)}
        />}
        {/* Everything else — schedule, moving lists, deletion — folds into the ⋯ menu, which
            only lists the namespaces this row declared. */}
        {showMenu && <PluginTaskMenu
          pluginId={pluginId}
          session={session}
          controls={controls}
          moveTargets={moveTargets}
          onError={setError}
          onPendingChange={setMenuPending}
        />}
      </span>}
    </div>
  );
});
