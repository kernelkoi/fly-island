import { SettingsGroup } from "../../components/settings/SettingsGroup";
import { SettingsToggleRow } from "../../components/settings/SettingsToggleRow";
import { PLUGIN_FILTER_SORT_CONTROLS, PLUGIN_TASK_CONTROL_KEYS, type PluginTaskControl } from "../../features/plugins/task-controls/storage";
import { setPluginTaskControl, usePluginTaskControls } from "../../features/plugins/usePluginTaskControls";
import { useTranslation } from "../../i18n";

const parents: Partial<Record<PluginTaskControl, PluginTaskControl>> = {
  quickAddDate: "quickAdd",
  quickAddPriority: "quickAdd",
  editBody: "details",
};

export function PluginTaskControlsSettings({ pluginId, hideFilterSort = false }: { pluginId: string; hideFilterSort?: boolean }) {
  const t = useTranslation().settings.plugins.taskControls;
  const controls = usePluginTaskControls(pluginId);
  const keys = hideFilterSort
    ? PLUGIN_TASK_CONTROL_KEYS.filter((control) => !PLUGIN_FILTER_SORT_CONTROLS.includes(control))
    : PLUGIN_TASK_CONTROL_KEYS;
  return <SettingsGroup title={t.title} footer={t.hint}>
    {keys.map((control) => {
      const parent = parents[control];
      return <SettingsToggleRow key={control} title={t.labels[control]} checked={controls[control]}
        indent={Boolean(parent)} disabled={parent !== undefined && !controls[parent]}
        onChange={(enabled) => setPluginTaskControl(pluginId, control, enabled)} />;
    })}
  </SettingsGroup>;
}
