import { useCallback, useEffect, useMemo, useState } from "react";
import { usePlugins, type PluginNotification } from "../plugins";
import type { MessagePreview } from "./messagePreview";
import { isBatteryReceiptNotice } from "./pluginNoticeReceipt";

export type OwnedNotification = PluginNotification & { pluginId: string };
export function usePluginNotifications(): OwnedNotification[] {
  const snapshot = usePlugins();
  return useMemo(() => Object.entries(snapshot.live)
    .flatMap(([id, live]) => snapshot.registry.installed[id]?.enabled && live.status === "running"
      ? live.notifications.map((notice) => ({ ...notice, pluginId: id })) : [])
    .sort((a, b) => b.receivedAt - a.receivedAt), [snapshot]);
}
export function usePluginPreview(items: readonly OwnedNotification[], enabled: boolean, seconds = 8): { preview: MessagePreview | null; dismiss: () => void } {
  const newest = items.find((notice) => !isBatteryReceiptNotice(notice));
  const timestamp = newest?.receivedAt ?? 0;
  const [expired, setExpired] = useState(0);
  useEffect(() => {
    if (timestamp <= 0) return;
    const timer = window.setTimeout(() => setExpired(timestamp), Math.max(0, timestamp + seconds * 1000 - Date.now()));
    return () => window.clearTimeout(timer);
  }, [seconds, timestamp]);
  // Closing hides this notification only; a newer one still pops up.
  const dismiss = useCallback(() => { if (timestamp > 0) setExpired(timestamp); }, [timestamp]);
  return {
    preview: enabled && newest && timestamp > expired && timestamp > Date.now() - seconds * 1000
      ? { source: "plugin", title: newest.title || newest.appName, body: newest.body, receivedAt: timestamp } : null,
    dismiss,
  };
}
