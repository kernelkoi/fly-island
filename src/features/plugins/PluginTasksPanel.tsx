import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Search, X } from "lucide-react";
import { PluginQuotaRings } from "../agent-status/PluginQuotaRings";
import { TodoViewSwitch, type TodoView } from "../todos/TodoViewSwitch";
import { PluginCalendar } from "./PluginCalendar";
import { PluginDateChips } from "./PluginDateChips";
import { PluginDueDateEditor } from "./PluginDueDateEditor";
import { PluginFocusButton } from "./PluginFocusButton";
import { PluginListFilter } from "./PluginListFilter";
import { PluginQuickAdd } from "./PluginQuickAdd";
import { PluginSortMenu } from "./PluginSortMenu";
import { detailPrefix, PluginTaskDetail } from "./PluginTaskDetail";
import { matchesDateFilter, type PluginDateFilter } from "./pluginDateFilter";
import { sortModesFor, sortOpenSessions, type PluginSortMode } from "./pluginSort";
import { pluginPriority } from "./pluginPriority";
import { listKey, listLabel, pluginTaskLists, type PluginTaskList } from "./pluginTaskLists";
import { usePluginFocusOrNone } from "./PluginFocusContext";
import type { PluginFocusController } from "./pluginFocus";
import { useLocale, useTranslation } from "../../i18n";
import type { PluginPageText } from "../../i18n/sections/plugins";
import { getLocalDateString } from "../../utils/date";
import { runPluginAction, type PluginQuota, type PluginSession, type Localized } from "./api";
import { pluginFailureDetail } from "./errors";
import { usePlugins } from "./usePlugins";
import "../todos/TodoListItem.css";
import "./PluginTasksPanel.css";

/** The due wording of a task row. The plugin sends only the day and a repeat flag; saying them in
 *  the user's language is this side's job, so a plugin never ships localized detail text. */
function dueDetail(session: PluginSession, t: PluginPageText) {
  const { due, repeat } = session;
  if (!due) return null;
  const days = Math.round((Date.parse(due) - Date.parse(getLocalDateString())) / 86_400_000);
  // A repeat task's due date is only the anchor: a past one means it is due today, not overdue.
  if (repeat) return days <= 0 ? t.repeatsToday : t.repeatsSince(due);
  if (days < 0) return t.overdueDays(-days);
  if (days === 0) return t.dueToday;
  return t.dueOn(due);
}

/**
 * The line under a title. A task row says when it is due, and which list only while every list is
 * in view — the filter button already names the list once one is picked. An agent session keeps its
 * status word, which a to-do has no use for.
 */
function rowDetail(session: PluginSession, statusLabel: string, t: PluginPageText, showList: boolean) {
  const parts = session.kind === "task"
    ? [showList ? listLabel(session, t.inbox) : null, dueDetail(session, t)]
    : [statusLabel, session.detail, session.cwd];
  return parts.filter(Boolean).join(" · ");
}

/** One task row in the todo page's own item shape: a check on the left, title and detail. */
function TaskRow({ pluginId, session, locale, showList, focus, onOpenDetail }: {
  pluginId: string;
  session: PluginSession;
  locale: "zh-CN" | "en";
  showList: boolean;
  focus: PluginFocusController;
  onOpenDetail: () => void;
}) {
  const t = useTranslation().plugins;
  const [pending, setPending] = useState(false);
  const [editingDate, setEditingDate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const completed = session.status === "completed";
  const statusLabel = session.status === "waiting" ? t.waiting : session.status === "running" ? t.running : t.completed;
  const detail = rowDetail(session, statusLabel, t, showList);
  // The row being worked on; only one task can be the focus at a time.
  const isFocused = focus.focus?.pluginId === pluginId && focus.focus.taskId === session.id;
  // The provider's own importance; "none" is not drawn at all.
  const priority = pluginPriority(session);
  // Clicking the row's text opens its detail popup, but only when the row declares the
  // namespace for it: an older plugin build keeps plain, non-clickable rows.
  const hasDetail = Boolean(detailPrefix(session));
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
    <div className={`todo-item todo-item--readonly plugin-tasks__row plugin-tasks__row--focusable${completed ? " todo-item--done" : ""}${isFocused ? " todo-item--active" : ""}`} role="listitem">
      <button
        className="todo-check"
        type="button"
        aria-pressed={completed}
        disabled={pending || editingDate || !session.action}
        aria-label={completed ? t.reopenTask(session.title) : t.markComplete(session.title)}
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
          <button className="plugin-tasks__open" type="button" aria-label={t.taskDetail(session.title)} onClick={onOpenDetail}>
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
      {!completed && (
        <span className="plugin-tasks__actions">
          <PluginDueDateEditor
            pluginId={pluginId}
            session={session}
            onPendingChange={setEditingDate}
            onError={setError}
          />
          {/* Starting a task is this side's own act: the provider's task is not written to. */}
          <PluginFocusButton
            title={session.title}
            active={isFocused}
            timer={isFocused ? focus.timer : null}
            minutes={focus.minutesFor(pluginId, session.id)}
            onToggle={() => focus.toggle(pluginId, session.id, session.title)}
            onMinutesChange={(minutes) => focus.chooseMinutes(pluginId, session.id, minutes)}
            onStartRound={(minutes) => focus.startRound(pluginId, session.id, session.title, minutes)}
          />
        </span>
      )}
    </div>
  );
}

/** One plugin block: its name, the todo/calendar switch, and the open view. */
function PluginBlock({ id, name, quota, composer, sessions, stale, configured, available }: { id: string; name: Localized; quota: PluginQuota[]; composer: boolean; sessions: PluginSession[]; stale: boolean; configured: boolean; available: boolean }) {
  const { locale } = useLocale();
  const t = useTranslation();
  // The task being worked on, shared with the collapsed island.
  const focus = usePluginFocusOrNone();
  const [view, setView] = useState<TodoView>("today");
  const [list, setList] = useState<PluginTaskList | null>(null);
  const [dateFilter, setDateFilter] = useState<PluginDateFilter>("all");
  const [sort, setSort] = useState<PluginSortMode>("due");
  // The keyword narrowing the rows below. The plugin answers which ids match — titles, plus the
  // bodies of tasks opened before — without touching the provider; until its answer lands (and
  // for a plugin without a search namespace) the typed text still narrows the rows by title.
  const [query, setQuery] = useState("");
  const [matched, setMatched] = useState<{ q: string; keys: Set<string> } | null>(null);
  // Search is an occasional tool: the toolbar holds a toggle icon, and the input row appears
  // only while it is on. Toggling off drops the keyword so closing never leaves a hidden filter.
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    const q = query.trim();
    if (!q) { setMatched(null); return; }
    let alive = true;
    const timer = window.setTimeout(() => {
      runPluginAction(id, `search.${q}`)
        .then((payload) => {
          if (alive) setMatched(Array.isArray(payload) && payload.every((key) => typeof key === "string")
            ? { q, keys: new Set(payload as string[]) } : null);
        })
        .catch(() => { if (alive) setMatched(null); });
    }, 300);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [id, query]);
  // The task whose detail popup is open, if any; one popup per page at a time.
  const [detailFor, setDetailFor] = useState<PluginSession | null>(null);
  const allDatesButton = useRef<HTMLButtonElement>(null);
  const today = getLocalDateString();
  const byList = pluginTaskLists(sessions, t.plugins.inbox);
  // The last visible task can disappear while a draft is open. Keep the selected destination.
  if (list && !byList.has(list.key)) byList.set(list.key, { ...list, count: 0 });
  const lists = [...byList.values()].sort((a, b) => a.name.localeCompare(b.name, locale) || a.key.localeCompare(b.key));
  const activeList = list ? byList.get(list.key) ?? list : null;
  const listName = (entry: PluginTaskList) => entry.id && lists.some((other) => other.key !== entry.key && other.name === entry.name)
    ? `${entry.name} (${entry.id})`
    : entry.name;
  const activeListName = activeList ? listName(activeList) : null;
  const addTarget = activeList?.id ? { id: activeList.id, name: listName(activeList) } : { id: null, name: t.plugins.inbox };
  const openTotal = sessions.filter((session) => session.status !== "completed").length;
  const inList = activeList ? sessions.filter((session) => listKey(session) === activeList.key) : sessions;
  const visible = dateFilter === "all" ? inList : inList.filter((session) => matchesDateFilter(session, dateFilter, today));
  // The keyword narrows what the list and date filters left: by the plugin's id answer when it
  // has arrived for this exact query, by title alone until then.
  const keyword = query.trim().toLowerCase();
  const searching = keyword !== "";
  const shown = matched && matched.q === query.trim()
    ? visible.filter((session) => matched.keys.has(session.id))
    : searching ? visible.filter((session) => session.title.toLowerCase().includes(keyword)) : visible;
  const hasDateFilter = dateFilter !== "all" || sessions.some((session) => session.due);
  // Grouping by list only reorders rows while several lists are on screen; with one list picked it
  // would do nothing, so the menu leaves it out and a stale pick falls back to the default order.
  const sortModes = sortModesFor(activeList === null ? lists.length : 1);
  const activeSort = sortModes.includes(sort) ? sort : "due";
  // Rows name their list only while the list filter is off: once one list is picked, repeating its
  // name on every row is noise next to the filter button that already says it.
  const showList = activeList === null && lists.length > 1;
  const emptyDateFilter = dateFilter !== "all" && visible.length === 0;
  const emptySearch = searching && shown.length === 0;
  const done = shown.filter((session) => session.status === "completed").length;
  // Finished rows leave the open list but stay visible in a group of their own at the bottom, so a
  // mis-tap is one click away from being undone instead of a task silently vanishing.
  const openRows = sortOpenSessions(
    shown.filter((session) => session.status !== "completed"),
    activeSort,
    today,
    (session) => listLabel(session, t.plugins.inbox) ?? "",
    locale,
  );
  const doneRows = shown.filter((session) => session.status === "completed").sort((a, b) => b.updatedAt - a.updatedAt);
  const isCalendar = view === "calendar";
  return (
    <section className={`plugin-tasks__plugin${isCalendar ? " plugin-tasks__plugin--calendar" : ""}`} aria-label={name[locale]}>
      <div className="plugin-tasks__toolbar">
        <TodoViewSwitch pageMode={view} onSelect={setView} views={["today", "calendar"]} />
        <div className="plugin-tasks__aside">
          {quota.length > 0 && <PluginQuotaRings items={quota} />}
          {/* The list filter names the list in view and carries its open count, so the chips row
              and the per-row list name both had nothing left to say. */}
          {/* The search toggle sits between the view switch and the list filter; the input row
              appears under the toolbar only while it is on. */}
          {configured && sessions.length > 0 && (
            <button
              className="plugin-tasks__search-toggle"
              type="button"
              aria-pressed={searchOpen}
              aria-label={t.plugins.searchToggle}
              onClick={() => {
                if (searchOpen) setQuery("");
                setSearchOpen(!searchOpen);
              }}
            >
              <Search size={14} strokeWidth={2.2} aria-hidden="true" />
            </button>
          )}
          {configured && (lists.length > 1 || activeList) && (
            <PluginListFilter
              lists={lists}
              listName={listName}
              total={openTotal}
              value={activeList}
              onChange={setList}
            />
          )}
          {!isCalendar && openRows.length > 0 && (
            <PluginSortMenu mode={activeSort} modes={sortModes} onChange={setSort} />
          )}
          {!isCalendar && done > 0 && (
            <span className="plugin-tasks__progress">
              <progress value={done} max={shown.length} aria-label={t.notebook.doneOf(done, shown.length)} />
              <span aria-hidden="true">{done}/{shown.length}</span>
            </span>
          )}
        </div>
      </div>
      {!configured ? (
        // Secrets still unset: point the way to Settings instead of an empty task list.
        <p className="plugin-tasks__empty">{t.plugins.notConfigured}</p>
      ) : (
        <>
          {stale && (
            // One line, once: the rows below are the last good snapshot, not live data.
            <p className="plugin-tasks__stale" role="status">{t.plugins.refreshFailed}</p>
          )}
          {isCalendar ? (
            // The calendar follows the list filter so quick add lands in it too; the date chips
            // belong to the list — the month grid is already a view of every day.
            <PluginCalendar pluginId={id} sessions={inList} composer={composer} addTarget={addTarget} available={available} />
          ) : (
            <>
              {/* The search narrows the rows below it like the date chips do, and composes with
                  them; the box rides the todo form's look. */}
              {searchOpen && (
                <div className="todo-form plugin-tasks__search">
                  <Search size={16} strokeWidth={2.2} aria-hidden="true" />
                  <input
                    value={query}
                    placeholder={t.plugins.searchTasks}
                    aria-label={t.plugins.searchTasks}
                    spellCheck={false}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                  {query && (
                    <button className="plugin-tasks__search-clear" type="button" aria-label={t.plugins.clearTaskSearch} onClick={() => setQuery("")}>
                      <X size={12} strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
              {/* Right above the add box: the window narrows the rows below it, "and" with the
                  list filter in the toolbar. */}
              {hasDateFilter && <PluginDateChips value={dateFilter} onChange={setDateFilter} allButtonRef={allDatesButton} />}
              {/* Right under the view switch, in the page's flow: pinned to the bottom it covered
                  the last rows' text, and the list scrolls under it. */}
              {composer && (
                <div className="plugin-tasks__add">
                  <PluginQuickAdd
                    pluginId={id}
                    target={addTarget}
                    placeholder={t.plugins.addTaskFor(t.notebook.dayToday)}
                    disabled={!available}
                  />
                </div>
              )}
              {openRows.map((session) => (
                <TaskRow key={session.id} pluginId={id} session={session} locale={locale} showList={showList} focus={focus} onOpenDetail={() => setDetailFor(session)} />
              ))}
              {emptySearch ? (
                <div className="plugin-tasks__filter-empty">
                  <p role="status">{t.plugins.noTaskMatch}</p>
                  <button className="plugin-tasks__clear-date" type="button" onClick={() => setQuery("")}>
                    {t.plugins.clearTaskSearch}
                  </button>
                </div>
              ) : emptyDateFilter ? (
                <div className="plugin-tasks__filter-empty">
                  <p role="status">{t.plugins.noTasksForDate(t.plugins.dateFilters[dateFilter], activeListName)}</p>
                  <button className="plugin-tasks__clear-date" type="button" onClick={() => {
                    setDateFilter("all");
                    allDatesButton.current?.focus({ preventScroll: true });
                  }}>
                    {t.plugins.clearDateFilter}
                  </button>
                </div>
              ) : composer && openRows.length === 0 && <p className="plugin-tasks__none">{t.plugins.noTasks}</p>}
              {doneRows.length > 0 && (
                <div className="plugin-tasks__done" role="group" aria-label={t.plugins.completedGroup(doneRows.length)}>
                  <p className="plugin-tasks__done-head">{t.plugins.completedGroup(doneRows.length)}</p>
                  {doneRows.map((session) => (
                    <TaskRow key={session.id} pluginId={id} session={session} locale={locale} showList={showList} focus={focus} onOpenDetail={() => setDetailFor(session)} />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
      {/* Keyed by the task: opening a different row remounts with clean state instead of
          showing the previous task's body until its fetch answers. */}
      {detailFor && <PluginTaskDetail key={detailFor.id} pluginId={id} session={detailFor} onClose={() => setDetailFor(null)} />}
    </section>
  );
}

/**
 * The plugins page: each enabled plugin's quota rings and the tasks it published, laid out like
 * the todo page's own list and calendar — plugins never draw their own visuals.
 */
export function PluginTasksPanel(): ReactNode {
  const t = useTranslation().plugins;
  const snapshot = usePlugins();
  const plugins = Object.entries(snapshot.registry.installed)
    .filter(([, p]) => p.enabled && p.manifest.contributes.includes("sessions"))
    .flatMap(([id, p]) => {
      const live = snapshot.live[id];
      // An unconfigured or stale plugin keeps its block even with nothing to show: its state
      // line replaces the rows, instead of the page reading both as "no plugin published tasks".
      // A supervisor restart keeps it too, so a quick add awaiting its answer does not lose the
      // text and the check-before-retry note; a first start with nothing yet still stays hidden.
      const recovering = live?.status === "restarting" || live?.status === "failed";
      const booting = live?.status === "starting";
      if (!live || (live.status !== "running" && !recovering && !booting)) return [];
      const hasContent = live.sessions.length > 0 || live.quota.length > 0 || live.composer === true;
      if (!hasContent && (!live.stale || booting) && live.settingsConfigured !== false) return [];
      return [{ id, name: p.manifest.name, quota: live.quota, composer: live.composer === true, sessions: live.sessions, stale: live.stale === true, configured: live.settingsConfigured !== false, available: live.status === "running" }];
    });
  return (
    <div className="plugin-tasks">
      {plugins.length === 0
        ? <p className="plugin-tasks__empty">{t.empty}</p>
        : plugins.map((p) => <PluginBlock key={p.id} id={p.id} name={p.name} quota={p.quota} composer={p.composer} sessions={p.sessions} stale={p.stale} configured={p.configured} available={p.available} />)}
    </div>
  );
}
