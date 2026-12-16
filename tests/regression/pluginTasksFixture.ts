// Fixtures and IPC mocks for the plugin-tasks regression page: the page file stays under the
// 400-line cap, and the data lives in one place instead of being rebuilt by each check.
import { mockIPC } from "@tauri-apps/api/mocks";
import { LOCALE_STORAGE_KEY, TRANSLATIONS } from "../../src/i18n";
import { refreshPlugins } from "../../src/features/plugins/usePlugins";

Object.assign(globalThis, { isTauri: true });
export const locale = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "zh-CN";
localStorage.setItem(LOCALE_STORAGE_KEY, locale);
export const t = TRANSLATIONS[locale].plugins;
export const todoText = TRANSLATIONS[locale].todo;
export const dayToday = TRANSLATIONS[locale].notebook.dayToday;
export const name = { "zh-CN": "滴答清单", en: "TickTick" };
type FixtureSetting = { key: string; label: typeof name; description?: typeof name; type: "secret"; default: string; options: never[] };
const secretSetting = (key: string, label: typeof name, description?: typeof name): FixtureSetting =>
  ({ key, label, description, type: "secret", default: "", options: [] });
const manifest = (id: string, contributes: string[], enabled = true, actions: string[] = [], settings: FixtureSetting[] = []) => ({
  manifest: { id, name, description: name, icon: id === "dida365" ? "ticktick" : null, version: "0.1.1", apiVersion: 1, runtime: { command: `${id}.exe` },
    permissions: ["network", "quota", "sessions"], contributes, settings,
    actions: actions.map((action) => ({ id: action, label: name })) },
  enabled, directory: `plugins/${id}`, development: true, settings: {},
});
export const dayFromNow = (offset: number) => {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const session = (id: string, title: string, detail: string | null, status: string, updatedAt: number, action: string | null, cwd: string | null = "工作", due: string | null = null, repeat = false) => {
  const ids = id.replace(":", ".");
  return ({ id, title, detail, kind: "task", cwd, listId: id.split(":")[0] || null, due, repeat,
    repeatRule: repeat ? "RRULE:FREQ=DAILY" : null,
    repeatFrom: repeat ? "0" : null,
    status, updatedAt, action,
    actionPrefixes: status === "completed"
      ? [`detail.${ids}.`, "search.", `delete.${ids}.`]
      : [`due.${ids}.`, `detail.${ids}.`, `save.${ids}.`, "search.", `repeat.${ids}.`, `time.${ids}.`, `delete.${ids}.`, `schedule.${ids}.`, `move.${ids}.`]
        .filter((prefix) => !(id === "p2:study" && prefix.startsWith("schedule."))
          && !(id === "inbox:quick" && /^(time|schedule)\./.test(prefix))),
    bucket: !due ? "future" : due < dayFromNow(0) ? "overdue" : due === dayFromNow(0) ? "today" : "future" });
};
// What the mock plugin answers for a row's `detail.fetch`. A CHECKLIST task describes itself in
// `desc` and lists its steps; the inbox row has no body at all.
const detailPayloads: Record<string, unknown> = {
  "p1:late": { title: "逾期的活", kind: "TEXT", content: "逾期任务的正文", desc: "", items: [] },
  // The timed and all-day examples below keep their fallback details so search fixtures stay independent.
  "p4:loop": { title: "重复的活", kind: "CHECKLIST", content: "不被清单展示", desc: "每天重复", items: [{ id: "i1", title: "第一步", status: 0 }, { id: "i2", title: "第二步", status: 1 }] },
  "inbox:quick": { title: "收件箱的活", kind: "TEXT", content: "", desc: "", items: [] },
  // A finished task with nothing written: the read-only popup says so instead of blank space.
  "p2:done2": { title: "刚完成的活", kind: "TEXT", content: "", desc: "", items: [] },
};
const live = {
  dida365: {
    status: "running",
    stale: false,
    quota: [{ id: "tasks", label: "TickTick", remainingPercent: 60, secondaryPercent: null, balance: "3 条", resetsAt: null, updatedAt: 1 }],
    sessions: [
      // Finished rows carry a reopen action, not a complete one: their check undoes the completion.
      session("p1:done", "已完成的活", null, "completed", 30, "reopen.p1.done", "工作", dayFromNow(0)),
      session("p2:done2", "刚完成的活", null, "completed", 80, "reopen.p2.done2", "学习", dayFromNow(0)),
      session("p1:late", "逾期的活", null, "running", 10, "complete.p1.late", "工作", dayFromNow(-1)),
      session("p1:today", "今天要做的活", null, "running", 20, "complete.p1.today", "工作", dayFromNow(0)),
      session("p2:study", "学习清单的活", null, "running", 40, "complete.p2.study", "学习", dayFromNow(1)),
      session("p3:life", "生活清单的活", null, "running", 5, "complete.p3.life", "生活", dayFromNow(3)),
      session("inbox:quick", "收件箱的活", null, "running", 50, "complete.inbox.quick", null, dayFromNow(1)),
      session("p4:loop", "重复的活", null, "running", 60, "complete.p4.loop", "重复", dayFromNow(-1), true),
    ],
    notifications: [],
    composer: true,
    composerPriority: true,
    composerUndated: true,
  },
  silent: { status: "running", quota: [], sessions: [], notifications: [] },
  emptyTodo: { status: "running", quota: [], sessions: [], notifications: [], composer: true },
  // An unconfigured plugin keeps its block to point at Settings instead of reading as "no tasks".
  unconfig: { status: "running", settingsConfigured: false, quota: [], sessions: [], notifications: [] },
  // A failed refresh keeps the last good rows and flags them, instead of wiping the list.
  staleTodo: { status: "running", stale: true, quota: [], notifications: [], sessions: [session("s1:old", "上次拉到的活", null, "running", 70, "complete.s1.old", "旧清单")] },
};
const snapshot = {
  registry: { developerMode: true, indexUrl: "", installed: {
    dida365: manifest("dida365", ["quota", "sessions", "notifications"], true, ["sync"]), silent: manifest("silent", ["sessions"]),
    disabled: manifest("disabled", ["sessions"], false), messagesOnly: manifest("messagesOnly", ["notifications"]),
    emptyTodo: manifest("emptyTodo", ["sessions"]),
    // Its token field carries a hint, so the unconfigured page's field list has something to show.
    unconfig: manifest("unconfig", ["sessions"], true, [], [secretSetting("token", { "zh-CN": "API 口令", en: "API token" }, { "zh-CN": "在网页版设置里获取。", en: "Find it in the web app's settings." })]),
    staleTodo: manifest("staleTodo", ["sessions"]),
  } },
  live,
};
/** Layout pages measure one plugin's block; drop the rest so their blocks cannot crowd it out. */
export async function setOnlyDidaLayoutPlugin() {
  const installed = snapshot.registry.installed as Record<string, unknown>;
  for (const id of Object.keys(installed)) if (id !== "dida365") delete installed[id];
  await refreshPlugins();
}
export async function setDidaLayoutRows(rows: { list: string; due: string | null; priority?: number }[]) {
  live.dida365.quota = [];
  live.dida365.sessions = rows.map(({ list, due, priority }, index) => ({
    ...session(`layout${index}:task`, `Task ${index + 1}`, null, "running", index, null, list, due), priority,
  }));
  await refreshPlugins();
}

export const setComposerPriority = async (supported: boolean) => {
  const liveData = live.dida365 as { composerPriority?: boolean };
  if (supported) liveData.composerPriority = true;
  else delete liveData.composerPriority;
  await refreshPlugins();
};
/** The v3 handshake: only a peer that asked for it may be sent `create.none.`. */
export const setComposerUndated = async (supported: boolean) => {
  const liveData = live.dida365 as { composerUndated?: boolean };
  if (supported) liveData.composerUndated = true;
  else delete liveData.composerUndated;
  await refreshPlugins();
};
/** Move the plugin through a supervisor restart, as the host would publish it. */
export async function setDidaStatus(status: string, stale: boolean) {
  live.dida365.status = status;
  live.dida365.stale = stale;
  await refreshPlugins();
}
/** Publish a new row as the plugin would after a refresh, so cached search matches must be redone. */
export async function setDidaSession(id: string, title: string | null) {
  const existing = live.dida365.sessions.find((row) => row.id === id);
  if (title === null) live.dida365.sessions = live.dida365.sessions.filter((row) => row.id !== id);
  else if (!existing) live.dida365.sessions.push(session(id, title, null, "running", 90, `complete.${id.replace(":", ".")}`));
  await refreshPlugins();
}
export // The page's search mirrors the plugin's memory search: a row matches by title, or by any text
// of a detail payload (the bodies of tasks opened before).
const payloadMatches = (payload: unknown, query: string) => {
  const p = (payload ?? {}) as { content?: string; desc?: string; items?: { title: string }[] };
  return [p.content ?? "", p.desc ?? "", ...(p.items ?? []).map((item) => item.title)]
    .some((text) => text.toLowerCase().includes(query));
};
export const ran: string[] = [];
/**
 * The host's authorization rule, mirrored so a malformed action id cannot slip past the page's
 * checks: an action runs only when a row declares it — as the row's own action, or as a namespace
 * prefix the row published. A prefix always ends at a dot, so `delete.p1.t1` is not covered by
 * `delete.p1.t1.` and the host refuses it. The manifest's own actions and the composer's
 * `create.` namespace count too.
 */
export function actionDeclared(action: string) {
  return snapshot.registry.installed.dida365.manifest.actions.some((entry) => entry.id === action)
    || (live.dida365.composer === true && action.startsWith("create."))
    || live.dida365.sessions.some((session) =>
      session.action === action || (session.actionPrefixes ?? []).some((prefix) => action.startsWith(prefix)));
}
mockIPC((command, payload) => {
  const args = (payload ?? {}) as Record<string, unknown>;
  // A fresh copy each read: the store compares reads, and a mutated shared object would hide
  // the change from it.
  if (command === "get_plugins") return JSON.parse(JSON.stringify(snapshot)) as typeof snapshot;
  if (command === "run_plugin_action") {
    const action = String(args.action ?? "");
    ran.push(`${args.id}/${action}`);
    if (!actionDeclared(action)) throw "Unknown plugin action";
    // One check, one undo, one due change and one quick add fail so the error paths can be verified.
    if (action === "complete.p1.late") throw "TickTick completion failed with status 401";
    if (action === "reopen.p2.done2") throw "TickTick reopen failed with status 404";
    if (action === "detail.p3.life.fetch") throw "TickTick detail lookup failed with status 401";
    // One failing save, so the popup's error path can be verified.
    if (action.startsWith("save.p2.study.")) throw "TickTick detail save failed with status 500";
    if (action.startsWith("save.")) {
      // A successful save updates what the next fetch reads, like the plugin's own detail cache.
      const rest = action.slice("save.".length);
      const payload = detailPayloads[rest.split(".").slice(0, 2).join(":")] as
        | { kind?: string; content?: string; desc?: string }
        | undefined;
      if (payload) payload[payload.kind === "CHECKLIST" ? "desc" : "content"] = rest.split(".").slice(2).join(".");
      return true;
    }
    if (action.startsWith("detail.") && action.endsWith(".fetch")) {
      const task = action.slice("detail.".length, -".fetch".length).replace(".", ":");
      // The timed row keeps 18:30; the inbox row is the legacy example with no time read back.
      const dueTime = task === "p1:today" ? "18:30" : task === "inbox:quick" ? undefined : "allday";
      const base = detailPayloads[task] ?? { title: task.split(":")[1], kind: "TEXT", content: `${task} 的正文`, desc: "", items: [] };
      return { ...base, dueTime };
    }
    if (action.startsWith("schedule.p1.today.")) throw "TickTick schedule update failed with status 401";
    if (action.startsWith("due.p1.today.")) throw "TickTick due date update failed with status 500";
    // One failing move, so the menu's write error path can be verified, and a confirmed one
    // re-keys the row into its destination list, as the plugin republishes it.
    if (action === "move.p4.loop.p2") throw "TickTick move failed with status 500";
    if (action.startsWith("move.")) {
      const [, from, task, to] = action.split(".");
      const names: Record<string, string> = { p1: "工作", p2: "学习", p3: "生活", p4: "重复" };
      const old = live.dida365.sessions.find((row) => row.id === `${from}:${task}`);
      if (old && to) {
        const next = session(`${to}:${task}`, old.title, old.detail, old.status, old.updatedAt,
          `complete.${to}.${task}`, names[to] ?? null, old.due, old.repeat === true);
        live.dida365.sessions = live.dida365.sessions.map((row) => row.id === old.id ? next : row);
        void refreshPlugins();
      }
      return true;
    }
    // One failing delete, so the row's and the popup's delete error paths can be verified.
    if (action === "delete.p1.today.remove") throw "TickTick deletion failed with status 401";
    // A confirmed delete republishes without the row, as the plugin would.
    if (action.startsWith("delete.") && action.endsWith(".remove")) {
      const id = action.slice("delete.".length, -".remove".length).replace(".", ":");
      live.dida365.sessions = live.dida365.sessions.filter((session) => session.id !== id);
      void refreshPlugins();
      return true;
    }
    // One failing time and one failing repeat write, so those editors' error paths are covered.
    if (action.startsWith("time.p1.today.")) throw "TickTick time update failed with status 500";
    if (action.startsWith("repeat.p1.today.")) throw "TickTick repeat update failed with status 500";
    if (action.startsWith("search.")) {
      const query = action.slice("search.".length).trim().toLowerCase();
      return live.dida365.sessions
        .filter((s) => s.title.toLowerCase().includes(query) || payloadMatches(detailPayloads[s.id], query))
        .map((s) => s.id);
    }
    if (action.includes("失败")) throw "TickTick create failed with status 500";
    if (action.endsWith(".未确认")) throw "plugin_action_unconfirmed";
    if (action.endsWith(".排队过期")) throw "plugin_action_expired";
    // The write lost its reply because the worker was restarting at that moment.
    if (action.endsWith(".重启未确认")) {
      void setDidaStatus("restarting", true);
      throw "plugin_action_unconfirmed";
    }
    return true;
  }
  return null;
}, { shouldMockEvents: true });
