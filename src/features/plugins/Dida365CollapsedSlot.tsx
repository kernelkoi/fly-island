import { useTranslation } from "../../i18n";
import { PluginIcon } from "./PluginIcon";
import "./Dida365CollapsedSlot.css";

/**
 * The TickTick (dida365) slot on the collapsed island: its brand mark and how many open tasks the
 * plugin published. The bar mounts it only while there is a count, so with nothing open the slot
 * takes no room. Clicking opens the plugins page, where the tasks are.
 */
export function Dida365CollapsedSlot({ count, listName, onOpen }: { count: number; listName: string | null; onOpen: () => void }) {
  const label = useTranslation().island.dida365Slot;
  return (
    <button className="dida365-slot" type="button" aria-label={label(count, listName)}
      title={listName ?? undefined} onClick={onOpen}>
      <PluginIcon icon="ticktick" size={14} />
      <span>{count}</span>
    </button>
  );
}
