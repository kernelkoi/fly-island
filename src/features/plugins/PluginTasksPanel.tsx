import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bookmark, Search, X } from "lucide-react";
import { PluginQuotaRings } from "../agent-status/PluginQuotaRings";
import { TodoViewSwitch, type TodoView } from "../todos/TodoViewSwitch";
import { PluginCalendar } from "./PluginCalendar";
import { PluginDateChips } from "./PluginDateChips";
import { PluginPriorityChips } from "./PluginPriorityChips";
import { PluginTaskDetail } from "./PluginTaskDetail";
import { PluginListFilter } from "./PluginListFilter";
import { PluginQuickAdd } from "./PluginQuickAdd";
import { PluginSortMenu } from "./PluginSortMenu";
import { TaskRow } from "./PluginTaskRow";
import { matchesDateFilter, type PluginDateFilter } from "./pluginDateFilter";
import { sortModesFor, sortOpenSessions, type PluginSortMode } from "./pluginSort";
import { matchesPriorityFilter, pluginPriority, type PluginPriority } from "./pluginPriority";
import { listKey, listLabel, pluginTaskLists, type PluginTaskList } from "./pluginTaskLists";
import { readViewDefault, sameViewDefault, writeViewDefault, type PluginViewDefault } from "./pluginViewDefault";
import { usePluginFocusOrNone } from "./PluginFocusContext";
import { useLocale, useTranslation } from "../../i18n";
import { getLocalDateString } from "../../utils/date";
import { runPluginAction, type PluginQuota, type PluginSession, type Localized } from "./api";
import { usePlugins } from "./usePlugins";
import "./PluginTasksPanel.css";

/** One plugin block: its name, the todo/calendar switch, and the open view. */
function PluginBlock({ id, name, quota, composer, sessions, stale, configured, available }: { id: string; name: Localized; quota: PluginQuota[]; composer: boolean; sessions: PluginSession[]; stale: boolean; configured: boolean; available: boolean }) {
  const { locale } = useLocale();
  const t = useTranslation();
  // The task being worked on, shared with the collapsed island.
  const focus = usePluginFocusOrNone();
  // The combination this page opens with: the saved default when there is one, the factory view
  // when not. It is read once — later changes are the user's, never re-applied underneath them.
  const [savedView, setSavedView] = useState<PluginViewDefault | null>(() => readViewDefault(id));
  const [view, setView] = useState<TodoView>(() => savedView?.view ?? "today");
  const [dateFilter, setDateFilter] = useState<PluginDateFilter>(() => savedView?.dateFilter ?? "all");
  const [priorityFilter, setPriorityFilter] = useState<PluginPriority[]>(() => savedView?.priorities ?? []);
  // The lists in view, as full entries rather than keys: a list whose last task vanishes while a
  // draft is open keeps its name here, so quick add still lands in the right place.
  const [pickedState, setPicked] = useState<PluginTaskList[]>(() => {
    const keys = savedView?.lists ?? [];
    if (keys.length === 0) return [];
    const all = pluginTaskLists(sessions, t.plugins.inbox);
    return keys.map((key) => all.get(key)).filter((entry): entry is PluginTaskList => Boolean(entry));
  });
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
  // The last visible task can disappear while a draft is open. Keep the picked destinations.
  for (const pick of pickedState) if (!byList.has(pick.key)) byList.set(pick.key, { ...pick, count: 0 });
  const lists = [...byList.values()].sort((a, b) => a.name.localeCompare(b.name, locale) || a.key.localeCompare(b.key));
  const picked = pickedState.map((pick) => byList.get(pick.key) ?? pick);
  const setListKeys = (keys: string[]) => setPicked(
    keys.map((key) => byList.get(key)).filter((entry): entry is PluginTaskList => Boolean(entry)),
  );
  const listName = (entry: PluginTaskList) => entry.id && lists.some((other) => other.key !== entry.key && other.name === entry.name)
    ? `${entry.name} (${entry.id})`
    : entry.name;
  const activeList = picked.length === 1 ? picked[0] : null;
  const activeListName = activeList ? listName(activeList) : null;
  const addTarget = activeList?.id ? { id: activeList.id, name: listName(activeList) } : { id: null, name: t.plugins.inbox };
  const openTotal = sessions.filter((session) => session.status !== "completed").length;
  const inList = picked.length === 0 ? sessions : sessions.filter((session) => picked.some((pick) => listKey(session) === pick.key));
  const visible = dateFilter === "all" ? inList : inList.filter((session) => matchesDateFilter(session, dateFilter, today));
  // The priority windows sit beside the date chips: a row passes when its level is any of the
  // picked ones, and the whole chain "and"s with the list and date windows as before.
  const inPriority = priorityFilter.length === 0
    ? visible
    : visible.filter((session) => matchesPriorityFilter(session, priorityFilter));
  // The chips only carry weight when tasks have priorities; a plugin without any keeps them out.
  const priorityShown = sessions.some((session) => pluginPriority(session) !== "none") || priorityFilter.length > 0;
  // The keyword narrows what the list, date and priority filters left: by the plugin's id answer
  // when it has arrived for this exact query, by title alone until then.
  const keyword = query.trim().toLowerCase();
  const searching = keyword !== "";
  const shown = matched && matched.q === query.trim()
    ? inPriority.filter((session) => matched.keys.has(session.id))
    : searching ? inPriority.filter((session) => session.title.toLowerCase().includes(keyword)) : inPriority;
  const hasDateFilter = dateFilter !== "all" || sessions.some((session) => session.due);
  // Grouping by list only reorders rows while several lists are on screen; with one list picked it
  // would do nothing, so the menu leaves it out and a stale pick falls back to the default order.
  const sortModes = sortModesFor(picked.length === 1 ? 1 : lists.length);
  const activeSort = sortModes.includes(sort) ? sort : "due";
  // Rows name their list only while more than one is in view: once exactly one list is picked,
  // repeating its name on every row is noise next to the filter button that already says it.
  const showList = picked.length !== 1 && lists.length > 1;
  const emptyDateFilter = dateFilter !== "all" && inPriority.length === 0;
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
  // The bookmark remembers exactly what is on screen: re-setting the same combination would be a
  // no-op, so it clears instead and the page goes back to the factory view on its next opening.
  const currentView: PluginViewDefault = {
    view,
    dateFilter,
    lists: pickedState.map((pick) => pick.key),
    priorities: priorityFilter,
  };
  const isDefault = savedView !== null && sameViewDefault(currentView, savedView);
  return (
    <section className={`plugin-tasks__plugin${isCalendar ? " plugin-tasks__plugin--calendar" : ""}`} aria-label={name[locale]}>
      <div className="plugin-tasks__toolbar">
        <TodoViewSwitch pageMode={view} onSelect={setView} views={["today", "calendar"]} />
        <div className="plugin-tasks__aside">
          {quota.length > 0 && <PluginQuotaRings items={quota} />}
          {/* The bookmark turns the filters on screen — view, date, lists, priorities — into what
              this page opens with; clicking again clears it and restores the factory view. */}
          {configured && sessions.length > 0 && (
            <button
              className="plugin-tasks__view-default"
              type="button"
              aria-pressed={isDefault}
              aria-label={isDefault ? t.plugins.savedViewDefault : t.plugins.saveViewDefault}
              title={isDefault ? t.plugins.savedViewDefault : t.plugins.saveViewDefault}
              onClick={() => {
                const next = isDefault ? null : currentView;
                writeViewDefault(id, next);
                setSavedView(next);
              }}
            >
              <Bookmark size={14} strokeWidth={2.2} fill={isDefault ? "currentColor" : "none"} aria-hidden="true" />
            </button>
          )}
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
          {configured && (lists.length > 1 || pickedState.length > 0) && (
            <PluginListFilter
              lists={lists}
              listName={listName}
              total={openTotal}
              selected={pickedState.map((pick) => pick.key)}
              onChange={setListKeys}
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
              {/* Right above the add box: the windows narrow the rows below it, "and" with the
                  list filter in the toolbar. The priority chips ride the same row as the date
                  chips, wrapping below them as a whole on the island's narrowest width. */}
              {(hasDateFilter || priorityShown) && (
                <div className="plugin-tasks__windows">
                  {hasDateFilter && <PluginDateChips value={dateFilter} onChange={setDateFilter} allButtonRef={allDatesButton} />}
                  {priorityShown && <PluginPriorityChips selected={priorityFilter} onChange={setPriorityFilter} />}
                </div>
              )}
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
