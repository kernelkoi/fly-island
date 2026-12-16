import { useTranslation } from "../../i18n";
import { PLUGIN_PRIORITY_FILTERS, type PluginPriority } from "./pluginPriority";

/**
 * The priority windows above a plugin's add box, next to the date chips: each chip toggles its
 * level, and the rows left are the ones matching any picked level ("or"), then "and"ed with the
 * list and date filters like every other window here.
 */
export function PluginPriorityChips({ selected, onChange }: {
  selected: PluginPriority[];
  onChange: (levels: PluginPriority[]) => void;
}) {
  const t = useTranslation().plugins;
  const toggle = (level: PluginPriority) =>
    onChange(selected.includes(level) ? selected.filter((picked) => picked !== level) : [...selected, level]);
  return (
    <div className="plugin-tasks__dates" role="group" aria-label={t.filterPriorities}>
      {PLUGIN_PRIORITY_FILTERS.map((level) => {
        const active = selected.includes(level);
        return (
          <button
            key={level}
            className={`plugin-tasks__date${active ? " plugin-tasks__date--active" : ""}`}
            type="button"
            aria-pressed={active}
            onClick={() => toggle(level)}
          >
            {t.priorities[level]}
          </button>
        );
      })}
    </div>
  );
}
