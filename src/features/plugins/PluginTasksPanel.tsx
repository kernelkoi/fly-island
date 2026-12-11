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
import { PluginSetupNotice } from "./PluginSetupNotice";
import { filterPluginTaskLists, selectPluginTaskRows } from "./pluginTaskViewRows";
import { PluginListFilter } from "./PluginListFilter";
import { PluginListManager } from "./PluginListManager";
import { createdList, listCreateAction, supportsListAction } from "./pluginListActions";
import { PluginQuickAdd } from "./PluginQuickAdd";
import { PluginSortMenu } from "./PluginSortMenu";
import { TaskRow } from "./PluginTaskRow";
import type { PluginDateFilter } from "./pluginDateFilter";
import { effectiveSortMode, sortModesFor, sortOpenSessions, type PluginSortMode } from "./pluginSort";
import { pluginPriority, type PluginPriority } from "./pluginPriority";
import { listLabel, pluginListSectionPair, pluginTaskLists, type PluginTaskList } from "./pluginTaskLists";
import { pluginMoveTargets } from "./pluginTaskMenuActions";
import { DEFAULT_PLUGIN_VIEW, readViewDefault, sameViewDefault, viewListKey, type PluginViewDefault, type PluginViewList } from "./pluginViewDefault";
import { readLastView, writeLastView } from "./pluginLastView";
import { usePluginViewDefault } from "./usePluginViewDefault";
import { usePluginFocusOrNone } from "./PluginFocusContext";
import { usePluginSearch } from "./usePluginSearch";
import { usePluginTaskControls } from "./usePluginTaskControls";
import { useLocale, useTranslation } from "../../i18n";
import { getLocalDateString } from "../../utils/date";
import { runPluginAction, type PluginGroupedTaskList, type PluginQuota, type PluginSession, type PluginSetting, type PluginTaskGroup, type PluginTaskListMeta, type Localized } from "./api";
import { refreshPlugins, usePlugins } from "./usePlugins";
import "./PluginTasksPanel.css";
import "./PluginTasksPanelSearch.css";

const NO_SESSIONS: PluginSession[] = [];
const NO_LISTS_META: PluginTaskListMeta[] = [];
const NO_TASK_GROUPS: PluginTaskGroup[] = []; const NO_GROUPED_LISTS: PluginGroupedTaskList[] = [];
const NO_LISTS: PluginTaskList[] = [];
const NO_DATES: PluginDateFilter[] = [];
const NO_PRIORITIES: PluginPriority[] = [];
const VIEWS: TodoView[] = ["today", "calendar"];

/** One plugin block: its name, the todo/calendar switch, and the open view. */
function PluginBlock({ id, name, quota, composer, composerPriority, composerUndated, sessions, stale, configured, available, taskLists, taskListActions, taskGroups, groupedTaskLists, hasSettings, setupFields, onOpenSettings }: { id: string; name: Localized; quota: PluginQuota[]; composer: boolean; composerPriority: boolean; composerUndated: boolean; sessions: PluginSession[]; stale: boolean; configured: boolean; available: boolean; taskLists?: PluginTaskListMeta[]; taskListActions?: string[]; taskGroups?: PluginTaskGroup[]; groupedTaskLists?: PluginGroupedTaskList[]; hasSettings: boolean; setupFields: readonly PluginSetting[]; onOpenSettings?: (pluginId: string) => void }) {
  const { locale } = useLocale();
  const pluginLocale = locale === "zh-CN" ? "zh-CN" : "en";
  const dateSeparator = locale === "zh-CN" || locale === "ja" ? "、" : ", ";
  const t = useTranslation();
  // The task being worked on, shared with the collapsed island.
  const focus = usePluginFocusOrNone();
  // The default view, shared with the collapsed island and edited in Settings. It seeds a first
  // launch and its default sort seeds every open; the page's own state (kept as the last view) is
  // what a later open continues from, so a settings edit never moves the page underneath them.
  const controls = usePluginTaskControls(id);
  const defaultView = usePluginViewDefault(id);
  const knownListsAll = useMemo(() => pluginTaskLists(sessions, t.plugins.inbox, taskLists ?? NO_LISTS_META, taskGroups ?? NO_TASK_GROUPS, groupedTaskLists ?? NO_GROUPED_LISTS), [sessions, t.plugins.inbox, taskLists, taskGroups, groupedTaskLists]);
  const knownLists = knownListsAll.lists;
  const moveTargets = useMemo(() => pluginMoveTargets([...knownLists.values()], t.plugins.inbox), [knownLists, t.plugins.inbox]);
  // Metadata is authoritative when the plugin publishes it: a list that vanished from it was
  // deleted, so a pick for it must not linger. An older plugin sends none; keep its old behavior.
  const listMetaKnown = Array.isArray(taskLists);
  const canCreateList = configured && supportsListAction(taskListActions, "create");
  const canManageLists = configured && supportsListAction(taskListActions, "rename") && supportsListAction(taskListActions, "delete");
  function listEntry(list: PluginViewList): PluginTaskList | null {
    const key = viewListKey(list);
    if (!key) return null;
    return knownLists.get(key) ?? { key, id: list.id, name: list.name ?? list.id ?? key, count: 0, groupId: null, groupName: null };
  }
  // Read once, at mount: a first launch opens with the default view from Settings, later opens
  // continue from the combination the page was last left in.
  const [initialView] = useState(() => readLastView(id) ?? readViewDefault(id) ?? DEFAULT_PLUGIN_VIEW);
  const [pickedView, setView] = useState<TodoView>(() => controls.calendar ? initialView.view : "today");
  const [pickedDates, setDateFilter] = useState<PluginDateFilter[]>(() => controls.dateFilter ? [...initialView.dateFilters] : NO_DATES);
  const [pickedPriorities, setPriorityFilter] = useState<PluginPriority[]>(() => controls.priorityFilter ? [...initialView.priorities] : NO_PRIORITIES);
  // Keep a picked destination after the last visible task in it is gone.
  const [pickedLists, setPicked] = useState<PluginTaskList[]>(() => controls.listFilter
    ? initialView.lists.map(listEntry).filter((entry): entry is PluginTaskList => entry !== null) : NO_LISTS);
  // Read storage directly: a remount must start from what is saved now, not a cached snapshot.
  const [sort, setSort] = useState<PluginSortMode>(() => readViewDefault(id)?.sort ?? "due");
  const [detailFor, setDetailFor] = useState<PluginSession | null>(null);
  const [managing, setManaging] = useState(false);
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
    if (!controls.listFilter) { setPicked(NO_LISTS); setManaging(false); }
    if (!controls.dateFilter) setDateFilter(NO_DATES);
    if (!controls.priorityFilter) setPriorityFilter(NO_PRIORITIES);
    if (!controls.details) setDetailFor(null);
  }, [controls]);
  // The plugin's list set is the truth once it publishes one: a deleted list drops its pick
  // instead of surviving as a zero-count destination.
  useEffect(() => {
    if (!listMetaKnown) return;
    setPicked((previous) => {
      const kept = previous.filter((entry) => knownLists.has(entry.key));
      return kept.length === previous.length ? previous : kept;
    });
  }, [knownLists, listMetaKnown]);

  const view = controls.calendar ? pickedView : "today";
  const isCalendar = view === "calendar";
  const dateFilters = controls.dateFilter ? pickedDates : NO_DATES;
  const dateLabel = dateFilters.map((filter) => t.plugins.dateFilters[filter]).join(dateSeparator);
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
  // Folder sections for the menu and the manager; picks for vanished lists stay ungrouped.
  const listGroups = useMemo(() => pluginListSectionPair(knownListsAll, byList, locale), [knownListsAll, byList, locale]);
  const setListKeys = (keys: string[]) => setPicked(
    keys.map((key) => byList.get(key)).filter((entry): entry is PluginTaskList => Boolean(entry)),
  );
  const createList = useCallback(async (name: string) => {
    const result = await runPluginAction(id, listCreateAction(name));
    await refreshPlugins();
    const created = createdList(result);
    // Select it at once, so the next quick add lands there; the refresh fills in its count.
    if (created) setPicked([{ key: `id:${created.id}`, id: created.id, name: created.name, count: 0, groupId: null, groupName: null }]);
  }, [id]);
  const listName = (entry: PluginTaskList) => entry.id && lists.some((other) => other.key !== entry.key && other.name === entry.name)
    ? `${entry.name} (${entry.id})`
    : entry.name;
  const activeList = picks.length === 1 ? byList.get(picks[0].key) ?? picks[0] : null;
  const activeListName = activeList && listName(activeList);
  const addListId = activeList?.id ?? null;
  const addListName = addListId && activeListName ? activeListName : t.plugins.inbox;
  const addTarget = useMemo(() => ({ id: addListId, name: addListName }), [addListId, addListName]);
  // The filter's menu also creates and manages lists, so it stays reachable with only one list.
  const showListFilter = configured && controls.listFilter && (lists.length > 1 || picks.length > 0 || canCreateList || canManageLists);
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
    : selectPluginTaskRows(sessions, inList, { dates: dateFilters, priorities: priorityFilter }, { query: controls.search ? query : "", matched, scope }, today),
  [isCalendar, configured, sessions, inList, dateFilters, priorityFilter, controls.search, query, matched, scope, today]);
  const priorityShown = !isCalendar && controls.priorityFilter && (priorityFilter.length > 0 || sessions.some((session) => pluginPriority(session) !== "none"));
  const hasDateFilter = !isCalendar && controls.dateFilter && (dateFilters.length > 0 || sessions.some((session) => session.due));
  const sortModes = sortModesFor(picks.length === 1 ? 1 : byList.size);
  const activeSort = effectiveSortMode(sort, sortModes, controls.sort);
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
  const showSort = controls.sort && openRows.length > 0;
  const showBookmark = controls.bookmark && configured && sessions.length > 0;
  const showSearch = controls.search && !isCalendar && configured && sessions.length > 0;
  const showSearchInput = configured && !isCalendar && controls.search && searchOpen;
  const showSync = controls.sync && configured;
  const showSettings = hasSettings && onOpenSettings !== undefined;
  const showToolbar = controls.calendar || quota.length > 0 || showBookmark || showSearch || showSync || showSort || showSettings;
  const showFilters = configured && (hasDateFilter || priorityShown || showListFilter);
  // The bookmark compares the page with the default view set in Settings and restores it; the
  // page keeps its own combination as the last view, so the two never drift apart.
  const currentView = useMemo<Pick<PluginViewDefault, "view" | "dateFilters" | "lists" | "priorities">>(() => ({
    view,
    dateFilters,
    lists: picks.map((entry) => ({ id: entry.id, name: entry.id ? null : entry.name })),
    priorities: priorityFilter,
  }), [view, dateFilters, picks, priorityFilter]);
  const isDefault = sameViewDefault(currentView, defaultView);
  // Keep what the page shows for the next open, the bookmark's restore included. A page left on
  // its seed writes nothing, so an untouched page still follows a later Settings edit.
  const keptLastView = useRef(false);
  useEffect(() => {
    if (!keptLastView.current && sameViewDefault(currentView, initialView)) return;
    keptLastView.current = true;
    writeLastView(id, currentView);
  }, [id, initialView, currentView]);
  return (
    <section className={`plugin-tasks__plugin${isCalendar ? " plugin-tasks__plugin--calendar" : ""}`} aria-label={name[pluginLocale]}>
      {(showToolbar || showSearchInput || showFilters) && <div className="plugin-tasks__header">
        {showToolbar && <PluginTasksToolbar
          pluginId={id}
          viewSwitch={controls.calendar && <TodoViewSwitch pageMode={view} onSelect={setView} views={VIEWS} />}
          quota={quota.length > 0 ? <PluginQuotaRings items={quota} /> : null}
          showSync={showSync}
          available={available}
          bookmark={showBookmark ? {
            saved: isDefault,
            restore: () => {
              setView(controls.calendar ? defaultView.view : "today");
              setDateFilter(controls.dateFilter ? [...defaultView.dateFilters] : NO_DATES);
              setPriorityFilter(controls.priorityFilter ? [...defaultView.priorities] : NO_PRIORITIES);
              setPicked(controls.listFilter
                ? defaultView.lists.map(listEntry).filter((entry): entry is PluginTaskList => entry !== null)
                : NO_LISTS);
            },
          } : undefined}
          search={showSearch ? { open: searchOpen, toggle: toggleSearch } : undefined}
          settings={showSettings ? () => onOpenSettings?.(id) : undefined}
        >
          {showSort && <PluginSortMenu mode={activeSort} modes={sortModes} onChange={setSort} />}
        </PluginTasksToolbar>}
        {showSearchInput && (
          <div className="todo-form plugin-tasks__search">
            <div className="plugin-tasks__search-field">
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
            </div>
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
        {showFilters && (
          <div className="plugin-tasks__windows">
            {hasDateFilter && <PluginDateChips selected={dateFilters} onChange={setDateFilter} allButtonRef={allDatesButton} />}
            {priorityShown && <PluginPriorityChips selected={priorityFilter} onChange={setPriorityFilter} />}
            {showListFilter && (
              <PluginListFilter
                lists={lists}
                listName={listName}
                total={openTotal}
                selected={selectedKeys}
                onChange={setListKeys}
                createList={canCreateList ? createList : undefined}
                manage={canManageLists ? () => setManaging(true) : undefined}
                groups={listGroups.menu.groups}
                ungrouped={listGroups.menu.ungrouped}
              />
            )}
          </div>
        )}
      </div>}
      {!configured ? (
        // Secrets still unset: the guide names the fields and leads into Settings, so the page
        // still says what to do instead of reading as an empty task list.
        <PluginSetupNotice name={name} fields={setupFields} onOpenSettings={showSettings ? () => onOpenSettings?.(id) : undefined} />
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
              composerUndated={composerUndated} addTarget={addTarget} available={available} allowQuickAddPriority={controls.quickAddPriority}
              allowSchedule={controls.schedule} onOpenDetail={controls.details ? openDetail : undefined} />
          ) : (
            <>
              {/* Right under the view switch, in the page's flow: pinned to the bottom it covered
                  the last rows' text, and the list scrolls under it. */}
              {composer && controls.quickAdd && (
                <div className="plugin-tasks__add">
                  <PluginQuickAdd
                    pluginId={id}
                    target={addTarget}
                    explicitMetadata={composerPriority}
                    undated={composerUndated}
                    allowDate={controls.quickAddDate}
                    allowPriority={controls.quickAddPriority}
                    placeholder={composerUndated ? t.plugins.addTask : t.plugins.addTaskFor(t.notebook.dayToday)}
                    disabled={!available}
                  />
                </div>
              )}
              {openRows.map((session) => (
                <TaskRow key={session.id} pluginId={id} session={session} locale={pluginLocale} showList={showList} todayMillis={todayMillis} focus={focus} controls={controls} moveTargets={moveTargets} onOpenDetail={openDetail} />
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
                  <p role="status">{t.plugins.noTasksForDate(dateLabel, activeListName)}</p>
                  <button className="plugin-tasks__clear-date" type="button" onClick={() => {
                    setDateFilter(NO_DATES);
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
                    <TaskRow key={session.id} pluginId={id} session={session} locale={pluginLocale} showList={showList} todayMillis={todayMillis} focus={focus} controls={controls} moveTargets={moveTargets} onOpenDetail={openDetail} />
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
      {managing && <PluginListManager pluginId={id} lists={lists} groups={listGroups.manager.groups} ungrouped={listGroups.manager.ungrouped} actions={taskListActions} onClose={() => setManaging(false)} />}
    </section>
  );
}

/**
 * The plugins page: each enabled plugin's quota rings and the tasks it published, laid out like
 * the todo page's own list and calendar — plugins never draw their own visuals.
 */
export function PluginTasksPanel({ onOpenSettings }: { onOpenSettings?: (pluginId: string) => void }): ReactNode {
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
      const hasContent = live.sessions.length > 0 || live.quota.length > 0 || live.composer === true || (live.taskLists?.length ?? 0) > 0;
      if (!hasContent && (!live.stale || booting) && live.settingsConfigured !== false) return [];
      return [{ id, name: p.manifest.name, quota: live.quota, composer: live.composer === true, composerPriority: live.composerPriority === true, composerUndated: live.composerUndated === true, sessions: live.sessions, stale: live.stale === true, configured: live.settingsConfigured !== false, available: live.status === "running", taskLists: live.taskLists, taskListActions: live.taskListActions, taskGroups: live.taskGroups, groupedTaskLists: live.groupedTaskLists, hasSettings: p.manifest.settings.length > 0, setupFields: p.manifest.settings.filter((setting) => setting.type === "secret"), onOpenSettings }];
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
