import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsToggleRow } from "../../components/settings/SettingsToggleRow";
import type { PluginSession } from "../../features/plugins/api";
import { pluginTaskLists } from "../../features/plugins/pluginTaskLists";
import { PLUGIN_DATE_WINDOWS, type PluginDateFilter } from "../../features/plugins/pluginDateFilter";
import { PLUGIN_PRIORITY_FILTERS, type PluginPriority } from "../../features/plugins/pluginPriority";
import {
  setPluginIslandSlot, usePluginIslandSlot, type PluginIslandSlot,
} from "../../features/plugins/usePluginIslandSlot";
import { usePlugins } from "../../features/plugins/usePlugins";
import { useLocale, useTranslation } from "../../i18n";
import { holdIslandPicker } from "../../lib/islandPicker";
import "./PluginIslandSlotSettings.css";

type FilterChoice = { key: string; label: string; checked: boolean; toggle: (checked: boolean) => void };
type FilterGroup = { key: string; label: string; choices: FilterChoice[] };

function SlotFilters({ groups }: { groups: FilterGroup[] }) {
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

  return <div className="settings-row plugin-island-slot-filters" ref={container} onKeyDown={(event) => {
    if (!active || event.key !== "Escape") return;
    event.stopPropagation();
    document.getElementById(`${id}-${active.key}`)?.focus();
    setOpen(null);
  }}>
    <div className="plugin-island-slot-filters__bar">
      {groups.map(({ key, label, choices }) => {
        const summary = choices.filter((choice) => choice.checked).map((choice) => choice.label).join(separator);
        return <button key={key} id={`${id}-${key}`} type="button" disabled={!choices.length}
          aria-expanded={open === key} aria-controls={open === key ? id : undefined}
          title={summary || undefined} onClick={() => setOpen(open === key ? null : key)}>
          <span>{label}{summary && <small> {summary}</small>}</span>
          <ChevronDown size={13} aria-hidden="true" />
        </button>;
      })}
    </div>
    {active && <div className="plugin-island-slot-filters__choices" id={id} role="group" aria-labelledby={`${id}-${active.key}`}
      data-align={active.key === "list" ? "end" : "start"}>
      {active.choices.map((choice) => <label key={choice.key}>
        <input type="checkbox" checked={choice.checked} onChange={(event) => choice.toggle(event.target.checked)} />
        <span className="plugin-island-slot-filters__check" aria-hidden="true">
          {choice.checked && <Check size={12} strokeWidth={3} />}
        </span>
        <span className="plugin-island-slot-filters__name">{choice.label}</span>
      </label>)}
    </div>}
  </div>;
}

const NO_SESSIONS: PluginSession[] = [];

/**
 * A plugin's card on its own settings page for its collapsed-island slot: show it or not, and
 * which lists, date windows and priority levels it counts. Picks within a group are OR'ed and the
 * groups are AND'ed, matching the task page; an empty group means every value, so a group with
 * nothing picked needs no explanation beyond its hint. Lists come from the rows the plugin last
 * published plus any list metadata it sends, so an empty list is offered too; a chosen list keeps
 * its label while a sync has no rows for it.
 */
export function PluginIslandSlotSettings({ pluginId, onPreview }: { pluginId: string; onPreview?: () => void }) {
  const translation = useTranslation();
  const t = translation.settings.plugins.islandSlot;
  const plugins = translation.plugins;
  const slot = usePluginIslandSlot(pluginId);
  const live = usePlugins().live[pluginId];
  const sessions = live?.sessions ?? NO_SESSIONS;
  const lists = [...pluginTaskLists(sessions, plugins.inbox, live?.taskLists ?? []).values()];
  const listChoices = lists.flatMap((list) => list.id === null ? [] : [{ id: list.id, name: list.name }]);
  for (const picked of slot.lists) {
    if (!listChoices.some((choice) => choice.id === picked.id)) {
      listChoices.push({ id: picked.id, name: picked.name ?? picked.id });
    }
  }
  const update = (change: Partial<PluginIslandSlot>) => {
    setPluginIslandSlot(pluginId, { ...slot, ...change });
    onPreview?.();
  };
  const toggleList = (id: string, name: string, checked: boolean) => {
    const picked = checked ? [...slot.lists, { id, name }] : slot.lists.filter((list) => list.id !== id);
    const ids = new Set(picked.map((list) => list.id));
    // Keep the stored order canonical: two spellings of the same pick compare equal.
    update({ lists: listChoices.filter((choice) => ids.has(choice.id)).map((choice) => ({ id: choice.id, name: choice.name })) });
  };
  const toggleDate = (window: PluginDateFilter, checked: boolean) => {
    const picked = checked ? [...slot.dateFilters, window] : slot.dateFilters.filter((value) => value !== window);
    update({ dateFilters: PLUGIN_DATE_WINDOWS.filter((value) => picked.includes(value)) });
  };
  const togglePriority = (level: PluginPriority, checked: boolean) => {
    const priorities = checked
      ? [...slot.priorities, level]
      : slot.priorities.filter((picked) => picked !== level);
    update({ priorities: PLUGIN_PRIORITY_FILTERS.filter((candidate) => priorities.includes(candidate)) });
  };
  return <SettingsGroup title={t.title} footer={t.hint}>
    <SettingsToggleRow title={t.show} description={t.description} checked={slot.show}
      onChange={(show) => update({ show })} />
    {slot.show && <SlotFilters groups={[
      { key: "date", label: t.date, choices: PLUGIN_DATE_WINDOWS.map((window) => ({
        key: window, label: plugins.dateFilters[window], checked: slot.dateFilters.includes(window),
        toggle: (checked) => toggleDate(window, checked),
      })) },
      { key: "priority", label: t.priority, choices: PLUGIN_PRIORITY_FILTERS.map((level) => ({
        key: level, label: plugins.priorities[level], checked: slot.priorities.includes(level),
        toggle: (checked) => togglePriority(level, checked),
      })) },
      { key: "list", label: t.list, choices: listChoices.map(({ id, name }) => ({
        key: id, label: name, checked: slot.lists.some((picked) => picked.id === id),
        toggle: (checked) => toggleList(id, name, checked),
      })) },
    ]} />}
  </SettingsGroup>;
}
