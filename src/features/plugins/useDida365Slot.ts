import { usePlugins } from "./usePlugins.ts";
import { dida365OpenCount } from "./dida365SlotCount.ts";

/** The dida365 (TickTick) slot's count for the collapsed island; see dida365OpenCount. */
export function useDida365Slot() {
  return dida365OpenCount(usePlugins());
}
