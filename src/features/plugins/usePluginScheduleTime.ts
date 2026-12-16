import { useEffect, useState } from "react";
import { runPluginAction, type PluginSession } from "./api";

export type ScheduleTime = string | null;

function readDueTime(payload: unknown): ScheduleTime {
  if (!payload || typeof payload !== "object" || !("dueTime" in payload)) return null;
  const value = payload.dueTime;
  return typeof value === "string" && (value === "allday" || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) ? value : null;
}

/** Old workers and failed detail reads leave the time unknown, never implicitly all-day. */
export function usePluginScheduleTime(pluginId: string, session: PluginSession, enabled: boolean) {
  const prefix = `detail.${session.id.replace(":", ".")}.`;
  const action = enabled && session.due && session.actionPrefixes?.includes(prefix) ? `${prefix}fetch` : null;
  const [result, setResult] = useState<{ time: ScheduleTime } | null>(null);
  useEffect(() => {
    if (!action) return;
    let alive = true;
    void runPluginAction(pluginId, action).then(
      (payload) => { if (alive) setResult({ time: readDueTime(payload) }); },
      () => { if (alive) setResult({ time: null }); },
    );
    return () => { alive = false; };
  }, [pluginId, action]);
  return { time: result?.time ?? null, loading: action !== null && result === null };
}
