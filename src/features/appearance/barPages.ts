import { isBatteryFullForBar } from "../battery/fullCharge.ts";
import type { BatterySnapshot } from "../battery/snapshot";
import type { HeaderPage, IslandSettings } from "./types";
import type { BarPageRegistry } from "./barRegistry";

export type BarPageState = {
  /** Whether each feature supplies a page/action at all, separate from its bar visibility. */
  available: Partial<Record<HeaderPage, boolean>>;
  registry?: BarPageRegistry;
  translationShortcutAvailable: boolean;
  shelfCount: number;
  battery: BatterySnapshot | null;
  collapsedWeatherVisible: boolean;
  collapsedClockVisible?: boolean;
  /** An empty shelf stays reachable while it is open, including during a file drop. */
  activePage?: string;
};

/** The same visibility rules drive the actual header, wheel order and appearance preview. */
export function visibleBarPages(settings: IslandSettings, state: BarPageState, order: readonly HeaderPage[] = settings.pageOrder): HeaderPage[] {
  return order.filter((page) => {
    if (!state.available[page]) return false;
    switch (page) {
      case "translation":
        return settings.translationShowInBar || !state.translationShortcutAvailable;
      case "shelf":
        return settings.fileShelfBarMode === "always" || state.shelfCount > 0 || state.activePage === "shelf";
      case "battery":
        return !settings.batteryHideWhenFullInBar || !isBatteryFullForBar(state.battery);
      case "forecast":
        return settings.weatherShowInBar || !state.collapsedWeatherVisible;
      case "worldClock":
        return settings.worldClockShowInBar || state.collapsedClockVisible === false;
      default:
        return true;
    }
  });
}
