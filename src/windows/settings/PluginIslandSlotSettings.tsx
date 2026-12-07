import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsRow } from "../../components/settings/SettingsRow";
import { SettingsSelect } from "../../components/settings/SettingsSelect";
import { SettingsToggleRow } from "../../components/settings/SettingsToggleRow";
import type { PluginSession } from "../../features/plugins/api";
import { pluginTaskLists } from "../../features/plugins/pluginTaskLists";
import { setPluginIslandSlot, usePluginIslandSlot } from "../../features/plugins/usePluginIslandSlot";
import { usePlugins } from "../../features/plugins/usePlugins";
import { useTranslation } from "../../i18n";

/** The value the list select uses for "every list"; no provider list id looks like this. */
const ALL_LISTS = "*";
const NO_SESSIONS: PluginSession[] = [];

/**
 * A plugin's card on its own settings page for its collapsed-island slot: show it or not, and
 * which list it counts. Lists come from the rows the plugin last published, so a list without
 * any task is not offered; a chosen list keeps its label while a sync has no rows for it.
 */
export function PluginIslandSlotSettings({ pluginId, onPreview }: { pluginId: string; onPreview?: () => void }) {
  const t = useTranslation().settings.plugins.islandSlot;
  const inbox = useTranslation().plugins.inbox;
  const slot = usePluginIslandSlot(pluginId);
  const sessions = usePlugins().live[pluginId]?.sessions ?? NO_SESSIONS;
  const lists = [...pluginTaskLists(sessions, inbox).values()];
  const options = [
    { value: ALL_LISTS, label: t.allLists },
    ...lists.flatMap((list) => list.id === null ? [] : [{ value: list.id, label: list.name }]),
  ];
  if (slot.listId !== null && !options.some((option) => option.value === slot.listId)) {
    options.push({ value: slot.listId, label: slot.listName ?? slot.listId });
  }
  const update = (change: Partial<{ show: boolean; listId: string | null; listName: string | null }>) => {
    setPluginIslandSlot(pluginId, { ...slot, ...change });
    onPreview?.();
  };
  return <SettingsGroup title={t.title} footer={t.hint}>
    <SettingsToggleRow title={t.show} description={t.description} checked={slot.show}
      onChange={(show) => update({ show })} />
    {slot.show && <SettingsRow indent title={t.list} control={
      <SettingsSelect value={slot.listId ?? ALL_LISTS} ariaLabel={t.list} options={options}
        onChange={(value) => {
          const picked = options.find((option) => option.value === value);
          update(value === ALL_LISTS
            ? { listId: null, listName: null }
            : { listId: value, listName: picked?.label ?? null });
        }} />
    } />}
  </SettingsGroup>;
}
