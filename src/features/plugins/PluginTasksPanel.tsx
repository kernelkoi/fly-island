import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { PluginQuotaRings } from "../agent-status/PluginQuotaRings";
import { TodoViewSwitch, type TodoView } from "../todos/TodoViewSwitch";
import { PluginCalendar } from "./PluginCalendar";
import { PluginDateChips } from "./PluginDateChips";
import { PluginPriorityChips } from "./PluginPriorityChips";
import { PluginTaskDetail } from "./PluginTaskDetail";
import { PluginTooltips } from "./PluginTooltips";
import { PluginTasksToolbar } from "./PluginTasksToolbar";
import { filterPluginTaskLists, selectPluginTaskRows } from "./pluginTaskViewRows";
import { PluginListFilter } from "./PluginListFilter";
import { PluginQuickAdd } from "./PluginQuickAdd";
import { PluginSortMenu } from "./PluginSortMenu";
import { TaskRow } from "./PluginTaskRow";
import type { PluginDateFilter } from "./pluginDateFilter";
import { sortModesFor, sortOpenSessions, type PluginSortMode } from "./pluginSort";
import { pluginPriority, type PluginPriority } from "./pluginPriority";
import { listLabel, pluginTaskLists, type PluginTaskList } from "./pluginTaskLists";
import { readViewDefault, sameViewDefault, writeViewDefault, type PluginViewDefault } from "./pluginViewDefault";
import { usePluginFocusOrNone } from "./PluginFocusContext";
import { usePluginSearch } from "./usePluginSearch";
import { usePluginTaskControls } from "./usePluginTaskControls";
import { useLocale, useTranslation } from "../../i18n";
import { getLocalDateString } from "../../utils/date";
import { type PluginQuota, type PluginSession, type Localized } from "./api";
import { usePlugins } from "./usePlugins";
import "./PluginTasksPanel.css";
import "./PluginTasksPanelSearch.css";

const NO_SESSIONS: PluginSession[] = [];
const NO_LISTS: PluginTaskList[] = [];
const NO_PRIORITIES: PluginPriority[] = [];
const VIEWS: TodoView[] = ["today", "calendar"];

/** One plugin block: its name, the todo/calendar switch, and the open view. */
function PluginBlock({ id, name, quota, composer, composerPriority, sessions, stale, configured, available }: { id: string; name: Localized; quota: PluginQuota[]; composer: boolean; composerPriority: boolean; sessions: PluginSession[]; stale: boolean; configured: boolean; available: boolean }) {
  const { locale } = useLocale();
  const pluginLocale = locale === "zh-CN" ? "zh-CN" : "en";
  const t = useTranslation();
  // The task being worked on, shared with the collapsed island.
  const focus = usePluginFocusOrNone();
  // The combination this page opens with: the saved default when there is one, the factory view
  // when not. It is read once — later changes are the user's, never re-applied underneath them.
  const controls = usePluginTaskControls(id);
  const knownLists = useMemo(() => pluginTaskLists(sessions, t.plugins.inbox), [sessions, t.plugins.inbox]);
  const [savedView, setSavedView] = useState<PluginViewDefault | null>(() => readViewDefault(id));
  const [pickedView, setView] = useState<TodoView>(() => controls.calendar ? savedView?.view ?? "today" : "today");
  const [pickedDate, setDateFilter] = useState<PluginDateFilter>(() => controls.dateFilter ? savedView?.dateFilter ?? "all" : "all");
  const [pickedPriorities, setPriorityFilter] = useState<PluginPriority[]>(() => controls.priorityFilter ? savedView?.priorities ?? NO_PRIORITIES : NO_PRIORITIES);
  // Keep a picked destination after the last visible task in it is gone.
  const [pickedLists, setPicked] = useState<PluginTaskList[]>(() => controls.listFilter ? (savedView?.lists ?? [])
    .map((key) => knownLists.get(key)).filter((entry): entry is PluginTaskList => Boolean(entry)) : NO_LISTS);
  const [sort, setSort] = useState<PluginSortMode>("due");
  const [detailFor, setDetailFor] = useState<PluginSession | null>(null);
  const detailOpener = useRef<HTMLButtonElement | null>(null);
  const openDetail = useCallback((session: PluginSession, opener: HTMLButtonElement) => {
    detailOpener.current = opener;
    setDetailFor(session);
  }, []);
  const closeDetail = useCallback(() => {
    setDetailFor(null);
    const opener = detailOpener.current;
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!controls.calendar) setView("today");
    if (!controls.listFilter) setPicked(NO_LISTS);
    if (!controls.dateFilter) setDateFilter("all");
    if (!controls.priorityFilter) setPriorityFilter(NO_PRIORITIES);
    if (!controls.sort) setSort("due");
    if (!controls.details) setDetailFor(null);
  }, [controls]);

  const view = controls.calendar ? pickedView : "today";
  const isCalendar = view === "calendar";
  const dateFilter = controls.dateFilter ? pickedDate : "all";
  const priorityFilter = controls.priorityFilter ? pickedPriorities : NO_PRIORITIES;
  const picks = controls.listFilter ? pickedLists : NO_LISTS;
  const selectedKeys = useMemo(() => picks.map((entry) => entry.key), [picks]);
  const byList = useMemo(() => {
    if (picks.every((entry) => knownLists.has(entry.key))) return knownLists;
    const kept = new Map(knownLists);
    for (const pick of picks) if (!kept.has(pick.key)) kept.set(pick.key, { ...pick, count: 0 });
    return kept;
  }, [knownLists, picks]);
  const lists = useMemo(() => controls.listFilter
    ? [...byList.values()].sort((a, b) => a.name.localeCompare(b.name, locale) || a.key.localeCompare(b.key))
    : NO_LISTS, [controls.listFilter, byList, locale]);
  const setListKeys = (keys: string[]) => setPicked(
    keys.map((key) => byList.get(key)).filter((entry): entry is PluginTaskList => Boolean(entry)),
  );
  const listName = (entry: PluginTaskList) => entry.id && lists.some((other) => other.key !== entry.key && other.name === entry.name)
    ? `${entry.name} (${entry.id})`
    : entry.name;
  const activeList = picks.length === 1 ? byList.get(picks[0].key) ?? picks[0] : null;
  const activeListName = activeList && listName(activeList);
  const addListId = activeList?.id ?? null;
  const addListName = addListId && activeListName ? activeListName : t.plugins.inbox;
  const addTarget = useMemo(() => ({ id: addListId, name: addListName }), [addListId, addListName]);
  const showListFilter = configured && controls.listFilter && (lists.length > 1 || picks.length > 0);
  const openTotal = useMemo(() => showListFilter ? sessions.reduce((count, row) => count + Number(row.status !== "completed"), 0) : 0, [sessions, showListFilter]);
  const inList = useMemo(() => filterPluginTaskLists(sessions, selectedKeys), [sessions, selectedKeys]);
  const today = getLocalDateString();
  const todayMillis = Date.parse(today);
  const allDatesButton = useRef<HTMLButtonElement>(null);
  const canSearchBodies = useMemo(() => controls.search && !isCalendar && configured && available
    && sessions.some((row) => row.actionPrefixes?.includes("search.")), [controls.search, isCalendar, configured, available, sessions]);
  // A new snapshot can change task bodies, so cached search matches must be recomputed. The key
  // uses only row identity and modification time: opening a popup or filtering locally is not new
  // data from the plugin, while a refresh that edits a body or removes a row is.
  const rowsKey = useMemo(() => sessions.map((row) => `${row.id}:${row.updatedAt}`).join("|"), [sessions]);
  const { query, setQuery, matched, searchOpen, scope, setScope, toggleSearch } = usePluginSearch(id, controls.search, canSearchBodies, rowsKey);
  const { shown, searching, emptyDateFilter } = useMemo(() => isCalendar || !configured
    ? { shown: NO_SESSIONS, searching: false, emptyDateFilter: false }
    : selectPluginTaskRows(sessions, inList, { date: dateFilter, priorities: priorityFilter }, { query: controls.search ? query : "", matched, scope }, today),
  [isCalendar, configured, sessions, inList, dateFilter, priorityFilter, controls.search, query, matched, scope, today]);
  const priorityShown = !isCalendar && controls.priorityFilter && (priorityFilter.length > 0 || sessions.some((session) => pluginPriority(session) !== "none"));
  const hasDateFilter = !isCalendar && controls.dateFilter && (dateFilter !== "all" || sessions.some((session) => session.due));
  const sortModes = sortModesFor(picks.length === 1 ? 1 : byList.size);
  const activeSort = controls.sort && sortModes.includes(sort) ? sort : "due";
  const showList = scope === "all" && searching || picks.length !== 1 && byList.size > 1;
  const emptySearch = searching && shown.length === 0;
  const { openRows, doneRows } = useMemo(() => {
    if (shown.length === 0) return { openRows: NO_SESSIONS, doneRows: NO_SESSIONS };
    const open: PluginSession[] = [];
    const done: PluginSession[] = [];
    for (const row of shown) (row.status === "completed" ? done : open).push(row);
    return {
      openRows: sortOpenSessions(open, activeSort, today, (row) => listLabel(row, t.plugins.inbox) ?? "", locale),
      doneRows: done.sort((a, b) => b.updatedAt - a.updatedAt),
    };
  }, [shown, activeSort, today, t.plugins.inbox, locale]);
  const done = doneRows.length;
  const showSort = controls.sort && openRows.length > 0;
  const showBookmark = controls.bookmark && configured && sessions.length > 0;
  const showSearch = controls.search && !isCalendar && configured && sessions.length > 0;
  const showSync = controls.sync && configured;
  const showToolbar = controls.calendar || quota.length > 0 || showBookmark || showSearch || showSync || showListFilter || showSort || done > 0;
  // The bookmark remembers exactly what is on screen: re-setting the same combination would be a
  // no-op, so it clears instead and the page goes back to the factory view on its next opening.
  const currentView: PluginViewDefault = {
    view,
    dateFilter,
    lists: selectedKeys,
    priorities: priorityFilter,
  };
  const isDefault = savedView !== null && sameViewDefault(currentView, savedView);
  return (
    <section className={`plugin-tasks__plugin${isCalendar ? " plugin-tasks__plugin--calendar" : ""}`} aria-label={name[pluginLocale]}>
      {showToolbar && <PluginTasksToolbar
        pluginId={id}
        viewSwitch={controls.calendar && <TodoViewSwitch pageMode={view} onSelect={setView} views={VIEWS} />}
        quota={quota.length > 0 ? <PluginQuotaRings items={quota} /> : null}
        showSync={showSync}
        available={available}
        bookmark={showBookmark ? {
          saved: isDefault,
          toggle: () => {
            const next = isDefault ? null : currentView;
            writeViewDefault(id, next);
            setSavedView(next);
          },
        } : undefined}
        search={showSearch ? { open: searchOpen, toggle: toggleSearch } : undefined}
      >
          {showListFilter && (
            <PluginListFilter
              lists={lists}
              listName={listName}
              total={openTotal}
              selected={selectedKeys}
              onChange={setListKeys}
            />
          )}
          {showSort && (
            <PluginSortMenu mode={activeSort} modes={sortModes} onChange={setSort} />
          )}
          {done > 0 && (
            <span className="plugin-tasks__progress">
              <progress value={done} max={shown.length} aria-label={t.notebook.doneOf(done, shown.length)} />
              <span aria-hidden="true">{done}/{shown.length}</span>
            </span>
          )}
      </PluginTasksToolbar>}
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
            <PluginCalendar pluginId={id} sessions={inList} composer={composer && controls.quickAdd} composerPriority={composerPriority}
              addTarget={addTarget} available={available} allowQuickAddPriority={controls.quickAddPriority}
              allowSchedule={controls.schedule} onOpenDetail={controls.details ? openDetail : undefined} />
          ) : (
            <>
              {/* The search narrows the rows below it like the date chips do, and composes with
                  them; the box rides the todo form's look. */}
              {controls.search && searchOpen && (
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
                    <button className="plugin-tasks__search-clear" type="button" aria-label={t.plugins.clearTaskSearch} data-tip={t.plugins.clearTaskSearch} onClick={() => setQuery("")}>
                      <X size={12} strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  )}
                  {/* The scope rides the same row as the input: where the keyword runs, when the
                      filters on screen may be hiding matches from other lists. */}
                  <div className="plugin-tasks__scope" role="group" aria-label={t.plugins.searchScope}>
                    {(["filtered", "all"] as const).map((option) => (
                      <button
                        key={option}
                        className={`plugin-tasks__scope-option${scope === option ? " plugin-tasks__scope-option--active" : ""}`}
                        type="button"
                        aria-pressed={scope === option}
                        onClick={() => setScope(option)}
                      >
                        {option === "filtered" ? t.plugins.searchScopeFiltered : t.plugins.searchScopeAll}
                      </button>
                    ))}
                  </div>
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
              {composer && controls.quickAdd && (
                <div className="plugin-tasks__add">
                  <PluginQuickAdd
                    pluginId={id}
                    target={addTarget}
                    explicitMetadata={composerPriority}
                    allowDate={controls.quickAddDate}
                    allowPriority={controls.quickAddPriority}
                    placeholder={t.plugins.addTaskFor(t.notebook.dayToday)}
                    disabled={!available}
                  />
                </div>
              )}
              {openRows.map((session) => (
                <TaskRow key={session.id} pluginId={id} session={session} locale={pluginLocale} showList={showList} todayMillis={todayMillis} focus={focus} controls={controls} onOpenDetail={openDetail} />
              ))}
              {emptySearch ? (
                <div className="plugin-tasks__filter-empty">
                  <p role="status">{t.plugins.noTaskMatch}</p>
                  <button className="plugin-tasks__clear-date" type="button" onClick={() => setQuery("")}>
                    {t.plugins.clearTaskSearch}
                  </button>
                  {/* Zero rows under "current filters" is ambiguous: nothing matches, or the filters
                      are hiding it. The second button widens the scope instead of clearing, so the
                      user can tell which one it was. */}
                  {scope === "filtered" && (
                    <button className="plugin-tasks__clear-date" type="button" onClick={() => setScope("all")}>
                      {t.plugins.searchInAllLists}
                    </button>
                  )}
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
                    <TaskRow key={session.id} pluginId={id} session={session} locale={pluginLocale} showList={showList} todayMillis={todayMillis} focus={focus} controls={controls} onOpenDetail={openDetail} />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
      {/* Keyed by the task: opening a different row remounts with clean state instead of
          showing the previous task's body until its fetch answers. */}
      {controls.details && detailFor && <PluginTaskDetail key={detailFor.id} pluginId={id} session={detailFor}
        allowEdit={controls.editBody} allowDelete={controls.deleteTask} onClose={closeDetail} />}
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
      return [{ id, name: p.manifest.name, quota: live.quota, composer: live.composer === true, composerPriority: live.composerPriority === true, sessions: live.sessions, stale: live.stale === true, configured: live.settingsConfigured !== false, available: live.status === "running" }];
    });
  return (
    <PluginTooltips>
      <div className="plugin-tasks">
        {plugins.length === 0
          ? <p className="plugin-tasks__empty">{t.empty}</p>
          : plugins.map((p) => <PluginBlock key={p.id} {...p} />)}
      </div>
    </PluginTooltips>
  );
}
