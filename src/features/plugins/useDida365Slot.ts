import { useTranslation } from "../../i18n";
import { getLocalDateString } from "../../utils/date.ts";
import { usePlugins } from "./usePlugins.ts";
import { usePluginIslandSlot } from "./usePluginIslandSlot.ts";
import { dida365OpenCount, dida365SlotListName } from "./dida365SlotCount.ts";

const DIDA365 = "dida365";

export type Dida365SlotState = { count: number; listName: string | null };

/** The dida365 (TickTick) slot on the collapsed island; null while it takes no room. */
export function useDida365Slot(): Dida365SlotState | null {
  const snapshot = usePlugins();
  const slot = usePluginIslandSlot(DIDA365);
  const inbox = useTranslation().plugins.inbox;
  const count = dida365OpenCount(snapshot, getLocalDateString(), slot);
  return count === null ? null : { count, listName: dida365SlotListName(snapshot, slot, inbox) };
}
