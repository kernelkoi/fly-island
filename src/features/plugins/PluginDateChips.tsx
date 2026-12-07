import type { Ref } from "react";
import { useTranslation } from "../../i18n";
import { PLUGIN_DATE_FILTERS, PLUGIN_DATE_WINDOWS, type PluginDateFilter } from "./pluginDateFilter";

/**
 * The date windows above a plugin's add box, as one row of chips. Each window toggles, and the
 * rows left match any picked window ("or"), then "and" with the list and priority filters like
 * every other window here. "Any date" clears the group.
 */
export function PluginDateChips({ selected, onChange, allButtonRef }: {
  selected: PluginDateFilter[];
  onChange: (filters: PluginDateFilter[]) => void;
  allButtonRef: Ref<HTMLButtonElement>;
}) {
  const t = useTranslation().plugins;
  const toggle = (filter: PluginDateFilter) => {
    if (filter === "all") {
      onChange([]);
      return;
    }
    const picked = selected.includes(filter)
      ? selected.filter((value) => value !== filter)
      : [...selected, filter];
    onChange(PLUGIN_DATE_WINDOWS.filter((value) => picked.includes(value)));
  };
  return (
    <div className="plugin-tasks__dates" role="group" aria-label={t.filterDates}>
      {PLUGIN_DATE_FILTERS.map((filter) => {
        const active = filter === "all" ? selected.length === 0 : selected.includes(filter);
        return (
          <button
            key={filter}
            ref={filter === "all" ? allButtonRef : undefined}
            className={`plugin-tasks__date${active ? " plugin-tasks__date--active" : ""}`}
            type="button"
            aria-pressed={active}
            onClick={() => toggle(filter)}
          >
            {t.dateFilters[filter]}
          </button>
        );
      })}
    </div>
  );
}
