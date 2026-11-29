// Task-detail popup checks (R25), split out of plugin-tasks.tsx to keep that page under the
// 400-line cap. The mock answers live in pluginTasksFixture.ts.
import type { PluginPageText } from "../../src/i18n/sections/plugins";

type Check = (condition: unknown, label: string) => void;

export async function verifyTaskDetail(
  check: Check,
  t: PluginPageText,
  ran: string[],
  rowOf: (title: string) => Element,
  act: (fn: () => unknown) => Promise<void>,
  wait: () => Promise<void>,
) {
  const openOf = (title: string) => rowOf(title).querySelector<HTMLButtonElement>(".plugin-tasks__open")!;
  check(document.querySelectorAll(".plugin-tasks__open").length === 9, "每行的文字都是详情入口");
  check(openOf("逾期的活").getAttribute("aria-label") === t.taskDetail("逾期的活"), "详情入口有无障碍名称");
  await act(async () => openOf("逾期的活").click());
  await wait();
  const card = document.querySelector(".plugin-detail");
  check(card?.getAttribute("role") === "dialog" && card?.getAttribute("aria-label") === t.detailTitle, "点行文字弹出详情框");
  check(ran.includes("dida365/detail.p1.late.fetch"), "打开详情向插件发 fetch 动作");
  check(card?.querySelector(".plugin-detail__text")?.textContent === "逾期任务的正文", "详情框显示任务正文");
  // A stray click outside must not throw away what the popup was opened to read.
  await act(async () => document.querySelector<HTMLElement>(".plugin-detail-overlay")!.click());
  await wait();
  check(Boolean(document.querySelector(".plugin-detail")), "点弹框外不关闭详情");
  await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await wait();
  check(!document.querySelector(".plugin-detail"), "Escape 收起详情");
  // A CHECKLIST task shows its steps; the finished step reads as done.
  await act(async () => openOf("重复的活").click());
  await wait();
  const items = [...document.querySelectorAll(".plugin-detail__item")];
  check(document.querySelector(".plugin-detail__items")?.getAttribute("aria-label") === t.checklistItems && items.length === 2,
    "清单任务显示子任务清单");
  check(items[1]?.querySelector(".plugin-detail__item-title")?.classList.contains("plugin-detail__item-title--done"),
    "已完成的子任务划线显示");
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-detail__close")!.click());
  await wait();
  // A task without body or steps says so instead of showing blank space.
  await act(async () => openOf("收件箱的活").click());
  await wait();
  check(document.querySelector(".plugin-detail__empty")?.textContent === t.detailEmpty, "没有内容的任务显示空态");
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-detail__close")!.click());
  await wait();
  // The plugin's own one-line error reaches the popup, like a row's inline error.
  await act(async () => openOf("生活清单的活").click());
  await wait();
  check(document.querySelector(".plugin-detail__failed")?.textContent === "TickTick detail lookup failed with status 401",
    "详情获取失败在弹框里说明原因");
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-detail__close")!.click());
  await wait();
  check(!document.querySelector(".plugin-detail"), "关闭后页面回到没有弹框的状态");
}
