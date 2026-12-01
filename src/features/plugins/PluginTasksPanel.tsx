import { useRef, useState, type ReactNode } from "react";
import { Bookmark, RefreshCw, Search, X } from "lucide-react";
import { PluginQuotaRings } from "../agent-status/PluginQuotaRings";
import { TodoViewSwitch, type TodoView } from "../todos/TodoViewSwitch";
import { PluginCalendar } from "./PluginCalendar";
import { PluginDateChips } from "./PluginDateChips";
import { PluginPriorityChips } from "./PluginPriorityChips";
import { PluginTaskDetail } from "./PluginTaskDetail";
import { PluginTooltips } from "./PluginTooltips";
import { PluginListFilter } from "./PluginListFilter";
import { PluginQuickAdd } from "./PluginQuickAdd";
import { PluginSortMenu } from "./PluginSortMenu";
import { TaskRow } from "./PluginTaskRow";
import { matchesDateFilter, type PluginDateFilter } from "./pluginDateFilter";
import { runPluginAction } from "./api";
import { sortModesFor, sortOpenSessions, type PluginSortMode } from "./pluginSort";
import { matchesPriorityFilter, pluginPriority, type PluginPriority } from "./pluginPriority";
import { listKey, listLabel, pluginTaskLists, type PluginTaskList } from "./pluginTaskLists";
import { readViewDefault, sameViewDefault, writeViewDefault, type PluginViewDefault } from "./pluginViewDefault";
import { usePluginFocusOrNone } from "./PluginFocusContext";
import { usePluginSearch } from "./usePluginSearch";
import { useLocale, useTranslation } from "../../i18n";
import { getLocalDateString } from "../../utils/date";
import { type PluginQuota, type PluginSession, type Localized } from "./api";
import { refreshPlugins, usePlugins } from "./usePlugins";
import "./PluginTasksPanel.css";
import "./PluginTasksPanelSearch.css";

/** One plugin block: its name, the todo/calendar switch, and the open view. */
function PluginBlock({ id, name, quota, composer, sessions, stale, configured, available }: { id: string; name: Localized; quota: PluginQuota[]; composer: boolean; sessions: PluginSession[]; stale: boolean; configured: boolean; available: boolean }) {
  const { locale } = useLocale();
  const pluginLocale = locale === "zh-CN" ? "zh-CN" : "en";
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
  // The keyword, its scope and the plugin's id answer, kept by their own hook.
  const { query, setQuery, matched, searchOpen, scope, setScope, toggleSearch } = usePluginSearch(id);
  // The task whose detail popup is open, and the row that opened it, so closing the popup can
  // return the keyboard there. One popup per page at a time.
  const [detailFor, setDetailFor] = useState<PluginSession | null>(null);
  const detailOpener = useRef<HTMLButtonElement | null>(null);
  const openDetail = (session: PluginSession, opener: HTMLButtonElement) => {
    detailOpener.current = opener;
    setDetailFor(session);
  };
  // A manual refresh in flight: the toolbar button spins and stays disabled until the plugin's
  // fresh snapshot arrives, instead of firing overlapping full polls.
  const [syncing, setSyncing] = useState(false);
  const sync = async () => {
    if (syncing || !available) return;
    setSyncing(true);
    try {
      await runPluginAction(id, "sync");
      await refreshPlugins();
    } catch { /* The action's error reaches the row level; here a failed sync keeps the rows. */ }
    finally { setSyncing(false); }
  };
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
  // when it has arrived for this exact query, by title alone until then. The "all lists" scope
  // drops the filters from the chain instead, so a match outside the picked lists stays on screen.
  const keyword = query.trim().toLowerCase();
  const searching = keyword !== "";
  const searchBase = scope === "all" ? sessions : inPriority;
  const shown = matched && matched.q === query.trim()
    ? searchBase.filter((session) => matched.keys.has(session.id))
    : searching ? searchBase.filter((session) => session.title.toLowerCase().includes(keyword)) : searchBase;
  const hasDateFilter = dateFilter !== "all" || sessions.some((session) => session.due);
  // Grouping by list only reorders rows while several lists are on screen; with one list picked it
  // would do nothing, so the menu leaves it out and a stale pick falls back to the default order.
  const sortModes = sortModesFor(picked.length === 1 ? 1 : lists.length);
  const activeSort = sortModes.includes(sort) ? sort : "due";
  // Rows name their list only while more than one is in view: once exactly one list is picked,
  // repeating its name on every row is noise next to the filter button that already says it. An
  // all-lists search is that case's opposite: every row must say where it came from.
  const showList = scope === "all" && searching || picked.length !== 1 && lists.length > 1;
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
    <section className={`plugin-tasks__plugin${isCalendar ? " plugin-tasks__plugin--calendar" : ""}`} aria-label={name[pluginLocale]}>
      <div className="plugin-tasks__toolbar">
        <TodoViewSwitch pageMode={view} onSelect={setView} views={["today", "calendar"]} />
        <div className="plugin-tasks__aside">
          {quota.length > 0 && <PluginQuotaRings items={quota} />}
          {/* A manual pull: the full refresh runs at once instead of waiting out the interval.
              Edits made here already POST straight through, so this button is for bringing in
              changes made on other devices. */}
          {configured && (
            <button
              className="plugin-tasks__sync"
              type="button"
              disabled={!available || syncing}
              aria-label={syncing ? t.plugins.syncingNow : t.plugins.syncNow}
              data-tip={syncing ? t.plugins.syncingNow : t.plugins.syncNow}
              onClick={() => { void sync(); }}
            >
              <RefreshCw size={14} strokeWidth={2.2} aria-hidden="true" className={syncing ? "plugin-tasks__sync-icon--spin" : undefined} />
            </button>
          )}
          {/* The bookmark turns the filters on screen — view, date, lists, priorities — into what
              this page opens with; clicking again clears it and restores the factory view. */}
          {configured && sessions.length > 0 && (
            <button
              className="plugin-tasks__view-default"
              type="button"
              aria-pressed={isDefault}
              aria-label={isDefault ? t.plugins.savedViewDefault : t.plugins.saveViewDefault}
              data-tip={isDefault ? t.plugins.savedViewDefault : t.plugins.saveViewDefault}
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
              data-tip={t.plugins.searchToggle}
              onClick={toggleSearch}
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
            <PluginCalendar pluginId={id} sessions={inList} composer={composer} addTarget={addTarget} available={available} onOpenDetail={openDetail} />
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
                <TaskRow key={session.id} pluginId={id} session={session} locale={pluginLocale} showList={showList} focus={focus} onOpenDetail={(opener) => openDetail(session, opener)} />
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
                    <TaskRow key={session.id} pluginId={id} session={session} locale={pluginLocale} showList={showList} focus={focus} onOpenDetail={(opener) => openDetail(session, opener)} />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
      {/* Keyed by the task: opening a different row remounts with clean state instead of
          showing the previous task's body until its fetch answers. */}
      {detailFor && <PluginTaskDetail key={detailFor.id} pluginId={id} session={detailFor} onClose={() => {
        setDetailFor(null);
        // Put the keyboard back on the row that opened the popup, if it is still on screen.
        const opener = detailOpener.current;
        if (opener?.isConnected) opener.focus({ preventScroll: true });
      }} />}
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
    <PluginTooltips>
      <div className="plugin-tasks">
        {plugins.length === 0
          ? <p className="plugin-tasks__empty">{t.empty}</p>
          : plugins.map((p) => <PluginBlock key={p.id} id={p.id} name={p.name} quota={p.quota} composer={p.composer} sessions={p.sessions} stale={p.stale} configured={p.configured} available={p.available} />)}
      </div>
    </PluginTooltips>
  );
}
