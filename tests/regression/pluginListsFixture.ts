// Fixtures and IPC mocks for the list management regression page: one plugin publishes rows in
// two lists, an empty list and two folders (one empty), and answers every list and folder
// namespace it declares.
import { mockIPC } from "@tauri-apps/api/mocks";
import { LOCALE_STORAGE_KEY, TRANSLATIONS } from "../../src/i18n";

Object.assign(globalThis, { isTauri: true });
export const locale = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "zh-CN";
localStorage.setItem(LOCALE_STORAGE_KEY, locale);
export const t = TRANSLATIONS[locale].plugins;

const name = { "zh-CN": "滴答清单", en: "TickTick" };
type List = { id: string; name: string };
type Group = { id: string; name: string };
type GroupedList = { id: string; name: string; groupId: string; groupName: string };
type Row = {
  id: string; title: string; detail: null; kind: "task"; cwd: string | null; listId: string | null;
  due: null; repeat: false; repeatRule: null; repeatFrom: null; status: "running"; updatedAt: number;
  action: string; actionPrefixes: string[]; bucket: "future";
};
const row = (id: string, title: string, list: string, listName: string, updatedAt: number): Row => ({
  id, title, detail: null, kind: "task", cwd: listName, listId: list, due: null, repeat: false,
  repeatRule: null, repeatFrom: null, status: "running", updatedAt, action: `complete.${id.replace(":", ".")}`,
  actionPrefixes: [`complete.${id.replace(":", ".")}.`], bucket: "future",
});
const live = {
  dida365: {
    status: "running",
    stale: false,
    quota: [],
    sessions: [
      row("p1:a", "工作的活", "p1", "工作", 10),
      row("p1:b", "工作的另一件活", "p1", "工作", 20),
    ],
    notifications: [],
    composer: true,
    taskLists: [{ id: "p1", name: "工作" }, { id: "p2", name: "空清单" }] as List[],
    taskListActions: [
      "list.create.", "list.rename.", "list.delete.",
      "folder.create.", "folder.rename.", "folder.delete.", "list.group.",
    ] as string[],
    // "工作" sits in a folder; the empty folder is hidden in the menu and kept in the manager.
    taskGroups: [{ id: "g1", name: "公司" }, { id: "g2", name: "空文件夹" }] as Group[],
    groupedTaskLists: [{ id: "p1", name: "工作", groupId: "g1", groupName: "公司" }] as GroupedList[],
  },
};
const snapshot = {
  registry: {
    developerMode: true,
    indexUrl: "",
    installed: {
      dida365: {
        manifest: {
          id: "dida365", name, description: name, icon: "ticktick", version: "0.2.11", apiVersion: 1,
          runtime: { command: "dida365.exe" }, permissions: ["network", "quota", "sessions"],
          contributes: ["sessions"], settings: [], actions: [{ id: "sync", label: name }],
        },
        enabled: true, directory: "plugins/dida365", development: true, settings: {},
      },
    },
  },
  live,
};

export const ran: string[] = [];
/** The host's authorization rule, mirrored: an action needs a declared namespace, the composer's
 *  `create.`, or a row that publishes it. */
function declared(action: string) {
  return live.dida365.taskListActions.some((prefix) => action.startsWith(prefix))
    || (live.dida365.composer && action.startsWith("create."))
    || live.dida365.sessions.some((session) =>
      session.action === action || session.actionPrefixes.some((prefix) => action.startsWith(prefix)));
}
let created = 0;
mockIPC((command, payload) => {
  const args = (payload ?? {}) as Record<string, unknown>;
  if (command === "get_plugins") return JSON.parse(JSON.stringify(snapshot)) as typeof snapshot;
  if (command !== "run_plugin_action") return null;
  const action = String(args.action ?? "");
  ran.push(`${args.id}/${action}`);
  if (!declared(action)) throw "Unknown plugin action";
  // A successful write republishes, as the plugin would after its next poll.
  if (action.startsWith("list.create.")) {
    const listName = action.slice("list.create.".length);
    const id = `new${created += 1}`;
    live.dida365.taskLists.push({ id, name: listName });
    return { id, name: listName };
  }
  if (action.startsWith("list.rename.")) {
    const rest = action.slice("list.rename.".length);
    const id = rest.slice(0, rest.indexOf("."));
    const listName = rest.slice(id.length + 1);
    const list = live.dida365.taskLists.find((entry) => entry.id === id);
    if (!list) throw "List not found";
    list.name = listName;
    const groupedList = live.dida365.groupedTaskLists.find((entry) => entry.id === id);
    if (groupedList) groupedList.name = listName;
    for (const session of live.dida365.sessions) if (session.listId === id) session.cwd = listName;
    return true;
  }
  if (action.startsWith("list.delete.")) {
    const id = action.slice("list.delete.".length);
    live.dida365.taskLists = live.dida365.taskLists.filter((entry) => entry.id !== id);
    live.dida365.groupedTaskLists = live.dida365.groupedTaskLists.filter((entry) => entry.id !== id);
    live.dida365.sessions = live.dida365.sessions.filter((session) => session.listId !== id);
    return true;
  }
  if (action.startsWith("folder.create.")) {
    const groupName = action.slice("folder.create.".length);
    const id = `g${100 + (created += 1)}`;
    live.dida365.taskGroups.push({ id, name: groupName });
    return { id, name: groupName };
  }
  if (action.startsWith("folder.rename.")) {
    const rest = action.slice("folder.rename.".length);
    const id = rest.slice(0, rest.indexOf("."));
    const groupName = rest.slice(id.length + 1);
    const group = live.dida365.taskGroups.find((entry) => entry.id === id);
    if (!group) throw "Folder not found";
    group.name = groupName;
    for (const entry of live.dida365.groupedTaskLists) if (entry.groupId === id) entry.groupName = groupName;
    return true;
  }
  if (action.startsWith("folder.delete.")) {
    const id = action.slice("folder.delete.".length);
    live.dida365.taskGroups = live.dida365.taskGroups.filter((entry) => entry.id !== id);
    // The provider keeps the lists and makes them ungrouped.
    live.dida365.groupedTaskLists = live.dida365.groupedTaskLists.filter((entry) => entry.groupId !== id);
    return true;
  }
  if (action.startsWith("list.group.")) {
    const rest = action.slice("list.group.".length);
    const projectId = rest.slice(0, rest.indexOf("."));
    const groupId = rest.slice(projectId.length + 1);
    const group = live.dida365.taskGroups.find((entry) => entry.id === groupId);
    const list = live.dida365.taskLists.find((entry) => entry.id === projectId);
    if (!group || !list) throw "List or folder not found";
    live.dida365.groupedTaskLists = live.dida365.groupedTaskLists.filter((entry) => entry.id !== projectId);
    live.dida365.groupedTaskLists.push({ id: list.id, name: list.name, groupId, groupName: group.name });
    return true;
  }
  return true;
}, { shouldMockEvents: true });
