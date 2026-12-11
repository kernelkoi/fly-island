import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { I18nProvider } from "../../src/i18n";
import { PluginTasksPanel } from "../../src/features/plugins/PluginTasksPanel";
import { PluginFocusProvider } from "../../src/features/plugins/PluginFocusContext";
import { PLUGIN_RUNTIME_ENABLED } from "../../src/features/releaseFlags.ts";
import { PLUGIN_LAST_VIEW_STORAGE_KEY } from "../../src/features/plugins/pluginLastView.ts";
import { ran, t } from "./pluginListsFixture.ts";
import "../../src/styles/tokens.css";
import "../../src/styles/base.css";
import "../../src/features/plugins/PluginTasksPanel.css";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
// Pages in one worker share localStorage; the page keeps its own last view, so start clean.
localStorage.removeItem(PLUGIN_LAST_VIEW_STORAGE_KEY);
const messages: string[] = [];
function check(condition: unknown, label: string) {
  if (!condition) throw new Error(label);
  messages.push(`PASS ${label}`);
}
const wait = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
const setValue = async (input: HTMLInputElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await wait();
};
const listButton = () => document.querySelector<HTMLButtonElement>(".plugin-tasks__list")!;
const menu = () => document.querySelector<HTMLDivElement>(".plugin-list-menu");
const menuItem = (label: string) => [...document.querySelectorAll<HTMLButtonElement>(".plugin-list-menu__item")]
  .find((entry) => entry.querySelector(".plugin-list-menu__name")?.textContent === label);
const menuAction = (label: string) => [...document.querySelectorAll<HTMLButtonElement>(".plugin-list-menu__action")]
  .find((entry) => entry.textContent === label);
const managerRow = (label: string) => [...document.querySelectorAll<HTMLElement>(".plugin-list-manager__row")]
  .find((entry) => entry.querySelector(".plugin-list-manager__name")?.textContent === label);
const managerButton = (label: string) =>
  document.querySelector<HTMLButtonElement>(`.plugin-list-manager [aria-label="${label}"]`);
const openMenu = async () => {
  if (menu()) return;
  await act(async () => listButton().click());
  await wait();
};

const root = createRoot(document.getElementById("fixture")!);
try {
  await act(async () => root.render(
    <StrictMode><I18nProvider><PluginFocusProvider><PluginTasksPanel /></PluginFocusProvider></I18nProvider></StrictMode>,
  ));
  await wait();
  await wait();
  if (!PLUGIN_RUNTIME_ENABLED) {
    check(!document.querySelector(".plugin-tasks__row"), "关闭时没有任务行");
  } else {
    check(listButton()?.querySelector(".plugin-tasks__list-name")?.textContent === t.allLists
      && listButton().querySelector("b")?.textContent === "2", "清单按钮显示全部和未完成数");

    // A list the plugin publishes without rows still shows up, so an empty list is reachable.
    await openMenu();
    check(menu() !== null && menuAction(t.newList) && menuAction(t.manageLists),
      "清单菜单底部有新建和管理入口");
    check(menuItem("空清单")?.querySelector(".plugin-list-menu__count")?.textContent === "0",
      "没有任务的空清单也列在筛选里");
    // Folders group their lists; a folder with no lists is dropped instead of drawn empty.
    check(document.querySelector(".plugin-list-menu__folder")?.textContent === "公司",
      "有文件夹时菜单按文件夹分节");
    check([...document.querySelectorAll(".plugin-list-menu__section")].some((section) =>
      section.querySelector(".plugin-list-menu__folder")?.textContent === "公司"
      && [...section.querySelectorAll(".plugin-list-menu__name")].some((entry) => entry.textContent === "工作")),
      "清单排在它所属的文件夹下");
    check(![...document.querySelectorAll(".plugin-list-menu__folder")].some((entry) => entry.textContent === "空文件夹"),
      "空文件夹不画出来");

    await act(async () => menuAction(t.newList)!.click());
    await wait();
    const createInput = document.querySelector<HTMLInputElement>(".plugin-list-menu__create input")!;
    check(createInput !== null, "点新建清单摊开名称输入框");
    await setValue(createInput, "学习");
    await act(async () => createInput.closest("form")!.requestSubmit());
    await wait();
    await wait();
    check(ran.includes("dida365/list.create.学习"), "提交后按声明的命名空间新建清单");
    check(menu() === null, "创建成功后菜单收起");
    check(listButton().querySelector(".plugin-tasks__list-name")?.textContent === "学习",
      "新建后自动选中新清单，下一次添加落在那里");
    check(document.querySelector(".plugin-tasks__none")?.textContent === t.noTasks,
      "新清单没有任务时显示空状态");
    check(document.querySelectorAll(".plugin-tasks__row").length === 0, "新清单下没有任务行");

    await openMenu();
    check(menuItem("学习")?.querySelector(".plugin-list-menu__count")?.textContent === "0",
      "刷新的清单元数据让新清单留在菜单里");

    // Managing lives one step from the list menu, next to the place tasks are added.
    await act(async () => menuAction(t.manageLists)!.click());
    await wait();
    check(document.querySelector(".plugin-list-manager")?.getAttribute("role") === "dialog",
      "管理清单打开对话框");
    check(["工作", "空清单", "学习"].every((label) => managerRow(label)),
      "对话框列出插件发布的全部清单");
    // The manager groups its rows the same way, so names line up with the filter's sections.
    check(document.querySelector(".plugin-list-manager__folder")?.textContent === "公司",
      "管理器也按文件夹分节");

    await act(async () => managerButton(t.renameList("工作"))!.click());
    await wait();
    const renameInput = document.querySelector<HTMLInputElement>(".plugin-list-manager__edit input");
    check(renameInput?.value === "工作", "重命名输入框带出原名");
    await setValue(renameInput!, "工作台");
    const beforeRename = ran.length;
    await act(async () => renameInput!.closest("form")!.requestSubmit());
    await wait();
    await wait();
    check(ran.slice(beforeRename).includes("dida365/list.rename.p1.工作台"),
      "提交后按清单 id 重命名");
    check(managerRow("工作台") !== undefined && managerRow("工作") === undefined,
      "对话框里的名字立即更新");

    await act(async () => managerButton(t.deleteList("空清单"))!.click());
    await wait();
    check(document.querySelector(".plugin-list-manager__confirm")?.textContent
      ?.includes(t.confirmDeleteList("空清单", 0)), "删除前先确认，并说明会删掉清单里的任务");
    check(!ran.some((entry) => entry.endsWith("/list.delete.p2")), "确认前不发出删除动作");
    const beforeDelete = ran.length;
    await act(async () => document.querySelector<HTMLButtonElement>(".plugin-list-manager__confirm-ok")!.click());
    await wait();
    await wait();
    check(ran.slice(beforeDelete).includes("dida365/list.delete.p2"), "确认后删除清单");
    check(managerRow("空清单") === undefined, "删除后对话框里不再有它");

    await act(async () => managerButton(t.closeListManager)!.click());
    await wait();
    check(document.querySelector(".plugin-list-manager") === null, "关闭按钮收起对话框");
    await openMenu();
    check(menuItem("空清单") === undefined, "删除的清单不再出现在筛选里");
    check(menuItem("工作台") !== null, "重命名后的清单留在筛选里");
    await act(async () => menuItem("工作台")!.click());
    await wait();
    check(document.querySelectorAll(".plugin-tasks__row").length === 2, "重命名后的清单仍能筛出它的任务");
  }
  document.documentElement.dataset.testResult = "passed";
} catch (error) {
  messages.push(`FAIL ${String(error)}`);
  document.documentElement.dataset.testResult = "failed";
}
document.getElementById("results")!.textContent = messages.join("\n");
