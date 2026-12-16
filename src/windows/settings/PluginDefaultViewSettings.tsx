import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { SettingsChoice } from "../../components/settings/SettingsChoice";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsRow } from "../../components/settings/SettingsRow";
import type { PluginSession } from "../../features/plugins/api";
import { pluginTaskLists } from "../../features/plugins/pluginTaskLists";
import { PLUGIN_DATE_WINDOWS, toggleDateWindow, type PluginDateFilter } from "../../features/plugins/pluginDateFilter";
import { PLUGIN_PRIORITY_FILTERS, type PluginPriority } from "../../features/plugins/pluginPriority";
import { setPluginViewDefault, usePluginViewDefault } from "../../features/plugins/usePluginViewDefault";
import { viewListKey, type PluginViewDefault, type PluginViewList } from "../../features/plugins/pluginViewDefault";
import { usePlugins } from "../../features/plugins/usePlugins";
import { useLocale, useTranslation } from "../../i18n";
import { holdIslandPicker } from "../../lib/islandPicker";
import "./PluginDefaultViewSettings.css";

type FilterChoice = { key: string; label: string; checked: boolean; toggle: (checked: boolean) => void; /** A choice that means "no narrowing", kept out of the collapsed summary. */ summary?: boolean };
type FilterGroup = { key: string; label: string; choices: FilterChoice[] };
type ListChoice = { key: string; list: PluginViewList; label: string };

function ViewFilters({ groups }: { groups: FilterGroup[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const id = useId();
  const { locale } = useLocale();
  const separator = locale === "zh-CN" || locale === "ja" ? "、" : ", ";
  const active = groups.find((group) => group.key === open);
  const isOpen = active !== undefined;
  useEffect(() => {
    if (!isOpen) return;
    const release = holdIslandPicker();
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(null);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => { document.removeEventListener("pointerdown", outside, true); release(); };
  }, [isOpen]);

  return <div className="settings-row plugin-default-view-filters" ref={container} onKeyDown={(event) => {
    if (!active || event.key !== "Escape") return;
    event.stopPropagation();
    document.getElementById(`${id}-${active.key}`)?.focus();
    setOpen(null);
  }}>
    <div className="plugin-default-view-filters__bar">
      {groups.map(({ key, label, choices }) => {
        const summary = choices.filter((choice) => choice.checked && choice.summary !== false)
          .map((choice) => choice.label).join(separator);
        return <button key={key} id={`${id}-${key}`} type="button" disabled={!choices.length}
          aria-expanded={open === key} aria-controls={open === key ? id : undefined}
          title={summary || undefined} onClick={() => setOpen(open === key ? null : key)}>
          <span>{label}{summary && <small> {summary}</small>}</span>
          <ChevronDown size={13} aria-hidden="true" />
        </button>;
      })}
    </div>
    {active && <div className="plugin-default-view-filters__choices" id={id} role="group" aria-labelledby={`${id}-${active.key}`}
      data-align={active.key === "list" ? "end" : "start"}>
      {active.choices.map((choice) => <label key={choice.key}>
        <input type="checkbox" checked={choice.checked} onChange={(event) => choice.toggle(event.target.checked)} />
        <span className="plugin-default-view-filters__check" aria-hidden="true">
          {choice.checked && <Check size={12} strokeWidth={3} />}
        </span>
        <span className="plugin-default-view-filters__name">{choice.label}</span>
      </label>)}
    </div>}
  </div>;
}

const NO_SESSIONS: PluginSession[] = [];

/**
 * A plugin's default view, shared by its task page and its collapsed-island slot: the view the
 * page opens with, and the lists, date windows and priority levels both show. Picks within a
 * group are OR'ed and the groups are AND'ed, matching the task page; an empty group means every
 * value, so a group with nothing picked needs no explanation beyond the footer. Lists come from
 * the rows the plugin last published plus any list metadata it sends; a chosen list keeps its
 * label while a sync has no rows for it.
 */
export function PluginDefaultViewSettings({ pluginId, onPreview }: { pluginId: string; onPreview?: () => void }) {
  const translation = useTranslation();
  const t = translation.settings.plugins.defaultView;
  const plugins = translation.plugins;
  const view = usePluginViewDefault(pluginId);
  const live = usePlugins().live[pluginId];
  const sessions = live?.sessions ?? NO_SESSIONS;
  const lists = [...pluginTaskLists(sessions, plugins.inbox, live?.taskLists ?? [], live?.taskGroups ?? [], live?.groupedTaskLists ?? []).lists.values()];
  const listChoices: ListChoice[] = lists.flatMap((list) => {
    const key = viewListKey({ id: list.id, name: list.name });
    return key ? [{ key, list: { id: list.id, name: list.name }, label: list.name }] : [];
  });
  for (const picked of view.lists) {
    const key = viewListKey(picked);
    if (key && !listChoices.some((choice) => choice.key === key)) {
      listChoices.push({ key, list: picked, label: picked.name ?? picked.id ?? key });
    }
  }
  const update = (change: Partial<PluginViewDefault>) => {
    setPluginViewDefault(pluginId, { ...view, ...change });
    onPreview?.();
  };
  const toggleList = (choice: ListChoice, checked: boolean) => {
    const keys = new Set(view.lists.map(viewListKey));
    if (checked) keys.add(choice.key);
    else keys.delete(choice.key);
    // Keep the stored order canonical: two spellings of the same pick compare equal.
    update({ lists: listChoices.filter((item) => keys.has(item.key)).map((item) => item.list) });
  };
  const toggleDate = (window: PluginDateFilter, checked: boolean) => {
    update({ dateFilters: toggleDateWindow(view.dateFilters, window, checked) });
  };
  const togglePriority = (level: PluginPriority, checked: boolean) => {
    const priorities = checked ? [...view.priorities, level] : view.priorities.filter((picked) => picked !== level);
    update({ priorities: PLUGIN_PRIORITY_FILTERS.filter((candidate) => priorities.includes(candidate)) });
  };
  return <SettingsGroup title={t.title} footer={t.hint}>
    <SettingsRow title={t.view} control={
      <SettingsChoice value={view.view} ariaLabel={t.view} options={[
        { value: "today", label: t.views.today },
        { value: "calendar", label: t.views.calendar },
      ]} onChange={(next) => update({ view: next })} />
    } />
    <ViewFilters groups={[
      { key: "date", label: t.date, choices: [
        // "Any date" is the empty pick, so it stays checked until a window is chosen; clicking it
        // while specific windows are picked clears them.
        { key: "all", label: plugins.dateFilters.all, checked: view.dateFilters.length === 0,
          summary: false, toggle: () => update({ dateFilters: [] }) },
        ...PLUGIN_DATE_WINDOWS.map((window) => ({
          key: window, label: plugins.dateFilters[window], checked: view.dateFilters.includes(window),
          toggle: (checked: boolean) => toggleDate(window, checked),
        })),
      ] },
      { key: "priority", label: t.priority, choices: PLUGIN_PRIORITY_FILTERS.map((level) => ({
        key: level, label: plugins.priorities[level], checked: view.priorities.includes(level),
        toggle: (checked) => togglePriority(level, checked),
      })) },
      { key: "list", label: t.list, choices: listChoices.map((choice) => ({
        key: choice.key, label: choice.label, checked: view.lists.some((picked) => viewListKey(picked) === choice.key),
        toggle: (checked) => toggleList(choice, checked),
      })) },
    ]} />
  </SettingsGroup>;
}
