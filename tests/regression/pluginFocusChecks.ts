import { act } from "react";
import type { TodoText } from "../../src/i18n/sections/todo";
import type { PluginPageText } from "../../src/i18n/sections/plugins";
import { ran } from "./pluginTasksFixture.ts";

type Check = (condition: unknown, label: string) => void;

/**
 * The row's focus control: the left half starts and stops the focus without a countdown, and the
 * right menu picks a length — no timer, 15 or 25 minutes, or the picker's own length — starting
 * the round at once. Starting a task is this side's own act: it runs no plugin action and writes
 * nothing back to the provider.
 */
export async function verifyTaskFocus(
  check: Check,
  t: PluginPageText,
  todoText: TodoText,
  rowOf: (title: string) => Element,
  wait: () => Promise<void>,
) {
  const startOf = (title: string) => rowOf(title).querySelector<HTMLButtonElement>(".plugin-tasks__focus")!;
  const lengthOf = (title: string) => rowOf(title).querySelector<HTMLButtonElement>(".plugin-focus__more")!;
  const clickNode = async (node: HTMLElement | null, label: string) => {
    if (!node) throw new Error(`Missing ${label}`);
    await act(async () => node.click());
    await wait();
  };
  const timerMinutes = () => JSON.parse(localStorage.getItem("fly-island-plugin-focus") ?? "null")?.focus?.timer?.durationMinutes;

  check(document.querySelectorAll(".plugin-tasks__focus").length === 7, "只有未完成的行有开始按钮，已完成的行没有");
  check(startOf("逾期的活").getAttribute("aria-label") === todoText.actionOnTask(todoText.start, "逾期的活"), "开始按钮有无障碍名称");
  const ranBeforeStart = ran.length;
  await clickNode(startOf("逾期的活"), "逾期的活 的开始按钮");
  check(ran.length === ranBeforeStart, "开始任务不调用插件动作，不改滴答里的数据");
  check(startOf("逾期的活").getAttribute("aria-pressed") === "true" && rowOf("逾期的活").classList.contains("todo-item--active") && !startOf("逾期的活").querySelector(".todo-countdown"), "开始后这一行标为正在做，不自动开计时");
  check(startOf("今天要做的活").getAttribute("aria-pressed") === "false", "别的行没有同时被标为正在做");
  await clickNode(startOf("今天要做的活"), "今天要做的活 的开始按钮");
  check(startOf("今天要做的活").getAttribute("aria-pressed") === "true" && startOf("逾期的活").getAttribute("aria-pressed") === "false", "同一时间只有一条正在做，点另一条就切过去");
  await clickNode(lengthOf("今天要做的活"), "今天要做的活 的时长菜单");
  const choices = [...document.querySelectorAll<HTMLButtonElement>(".plugin-focus-menu [data-focus-minutes]")];
  check(choices.map((choice) => choice.textContent).join("|") === `${t.focusNoTimer}|${todoText.minutes(15)}|${todoText.minutes(25)}|${t.focusCustom}`, "时长菜单列出不计时、15 分钟、25 分钟和自定义");
  await clickNode(choices[1], "15 分钟");
  check(!document.querySelector(".plugin-focus-menu"), "选完时长菜单关闭");
  check(startOf("今天要做的活").getAttribute("aria-pressed") === "true" && !!startOf("今天要做的活").querySelector(".todo-countdown"), "选 15 分钟立即开始并显示倒计时");
  check(timerMinutes() === 15, "这一轮的时长写进本地焦点");
  await clickNode(lengthOf("今天要做的活"), "今天要做的活 的时长菜单");
  await clickNode(document.querySelector<HTMLButtonElement>('[data-focus-minutes="none"]'), "不计时");
  check(startOf("今天要做的活").getAttribute("aria-pressed") === "true" && !startOf("今天要做的活").querySelector(".todo-countdown"), "选不计时保持正在做并清掉倒计时");
  await clickNode(lengthOf("今天要做的活"), "今天要做的活 的时长菜单");
  await clickNode(document.querySelector<HTMLButtonElement>('[data-focus-minutes="25"]'), "25 分钟");
  check(timerMinutes() === 25, "选 25 分钟按该时长开始");
  await clickNode(lengthOf("今天要做的活"), "今天要做的活 的时长菜单");
  await clickNode(document.querySelector<HTMLButtonElement>('[data-focus-minutes="custom"]'), "自定义时长");
  const picker = document.querySelector<HTMLFormElement>(".todo-duration-picker");
  check(picker !== null && picker.querySelector("input")?.value === "25", "自定义时长沿用上一次的 25 分钟");
  await clickNode(picker!.querySelector<HTMLButtonElement>(".todo-duration-picker__start"), "自定义时长里的开始");
  check(!document.querySelector(".todo-duration-picker") && timerMinutes() === 25, "自定义时长里的开始关闭卡片并按该时长开始");
  await clickNode(startOf("今天要做的活"), "今天要做的活 的停止按钮");
  check(startOf("今天要做的活").getAttribute("aria-pressed") === "false" && !startOf("今天要做的活").querySelector(".todo-countdown"), "再点一次停止，倒计时一起消失");
}
