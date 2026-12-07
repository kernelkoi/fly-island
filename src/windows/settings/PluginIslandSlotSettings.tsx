import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsRow } from "../../components/settings/SettingsRow";
import { SettingsSelect } from "../../components/settings/SettingsSelect";
import { SettingsToggleRow } from "../../components/settings/SettingsToggleRow";
import type { PluginSession } from "../../features/plugins/api";
import { pluginTaskLists } from "../../features/plugins/pluginTaskLists";
import { PLUGIN_DATE_FILTERS } from "../../features/plugins/pluginDateFilter";
import { PLUGIN_PRIORITY_FILTERS, type PluginPriority } from "../../features/plugins/pluginPriority";
import {
  setPluginIslandSlot, usePluginIslandSlot, type PluginIslandSlot,
} from "../../features/plugins/usePluginIslandSlot";
import { usePlugins } from "../../features/plugins/usePlugins";
import { useTranslation } from "../../i18n";

/** The value the list select uses for "every list"; no provider list id looks like this. */
const ALL_LISTS = "*";
const NO_SESSIONS: PluginSession[] = [];

/**
 * A plugin's card on its own settings page for its collapsed-island slot: show it or not, and
 * which list, date window and priority levels it counts. The three filters stack, matching the
 * task page; an empty priority list means every level. Lists come from the rows the plugin last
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
  const options = [
    { value: ALL_LISTS, label: t.allLists },
    ...lists.flatMap((list) => list.id === null ? [] : [{ value: list.id, label: list.name }]),
  ];
  if (slot.listId !== null && !options.some((option) => option.value === slot.listId)) {
    options.push({ value: slot.listId, label: slot.listName ?? slot.listId });
  }
  const dateOptions = PLUGIN_DATE_FILTERS.map((value) => ({ value, label: plugins.dateFilters[value] }));
  const update = (change: Partial<PluginIslandSlot>) => {
    setPluginIslandSlot(pluginId, { ...slot, ...change });
    onPreview?.();
  };
  const togglePriority = (level: PluginPriority, checked: boolean) => {
    const priorities = checked
      ? [...slot.priorities, level]
      : slot.priorities.filter((picked) => picked !== level);
    // Keep the stored order canonical: two spellings of the same pick compare equal.
    update({ priorities: PLUGIN_PRIORITY_FILTERS.filter((candidate) => priorities.includes(candidate)) });
  };
  return <SettingsGroup title={t.title} footer={t.hint}>
    <SettingsToggleRow title={t.show} description={t.description} checked={slot.show}
      onChange={(show) => update({ show })} />
    {slot.show && <>
      <SettingsRow indent title={t.list} control={
        <SettingsSelect value={slot.listId ?? ALL_LISTS} ariaLabel={t.list} options={options}
          onChange={(value) => {
            const picked = options.find((option) => option.value === value);
            update(value === ALL_LISTS
              ? { listId: null, listName: null }
              : { listId: value, listName: picked?.label ?? null });
          }} />
      } />
      <SettingsRow indent title={t.date} control={
        <SettingsSelect value={slot.dateFilter} ariaLabel={t.date} options={dateOptions}
          onChange={(dateFilter) => update({ dateFilter })} />
      } />
      <SettingsRow indent title={t.priority} description={t.priorityHint} />
      {PLUGIN_PRIORITY_FILTERS.map((level) => (
        <SettingsToggleRow key={level} indent title={plugins.priorities[level]}
          checked={slot.priorities.includes(level)}
          onChange={(checked) => togglePriority(level, checked)} />
      ))}
    </>}
  </SettingsGroup>;
}
