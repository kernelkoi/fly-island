import { useForecast, useRainAlert } from "../../features/weather";
import type { WeatherLocation } from "../../features/weather/model";
import type { IslandMode, IslandPage } from "./types";

/**
 * The weather forecast the island needs: the 15-day page while it is open, and the rain alert on
 * the collapsed island while alerts are on. The caller passes the weather plugin's own settings,
 * because the rain alert may only pop up once the battery alert is known.
 */
export function useIslandForecast({ mode, page, location, rainAlertsEnabled, canAlert }: {
  mode: IslandMode;
  page: IslandPage;
  /** The clock/weather plugin's location, or null while it is not installed or not showing weather. */
  location: WeatherLocation | null;
  rainAlertsEnabled: boolean;
  canAlert: boolean;
}) {
  const forecast = useForecast((mode === "expanded" && page === "forecast") || rainAlertsEnabled, location);
  const rainAlert = useRainAlert(rainAlertsEnabled ? forecast : null, location, canAlert);
  return { forecast, rainAlert };
}
