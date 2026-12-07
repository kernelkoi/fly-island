import { useTranslation } from "../../i18n";
import { getLocalDateString } from "../../utils/date.ts";
import { usePlugins } from "./usePlugins.ts";
import { usePluginViewDefault } from "./usePluginViewDefault.ts";
import { dida365OpenCount, dida365SlotListName } from "./dida365SlotCount.ts";

const DIDA365 = "dida365";

export type Dida365SlotState = { count: number; listName: string | null };

/** The dida365 (TickTick) slot on the collapsed island; null while it takes no room. */
export function useDida365Slot(): Dida365SlotState | null {
  const snapshot = usePlugins();
  const view = usePluginViewDefault(DIDA365);
  const inbox = useTranslation().plugins.inbox;
  const count = dida365OpenCount(snapshot, getLocalDateString(), view);
  return count === null ? null : { count, listName: dida365SlotListName(snapshot, view, inbox) };
}
