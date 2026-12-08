// Task-detail popup checks (R25), split out of plugin-tasks.tsx to keep that page under the
// 400-line cap. The mock answers live in pluginTasksFixture.ts. This module also runs the
// todo-view search checks (R27) for the same reason.
import type { PluginPageText } from "../../src/i18n/sections/plugins";
import { actionDeclared } from "./pluginTasksFixture.ts";
import { verifyTaskSearch } from "./pluginSearchChecks";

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
  // A left click opens the detail popup; the right button copies the title instead.
  const openDetail = async (title: string) => {
    await act(async () => openOf(title).click());
    await wait();
  };
  const copyOf = async (title: string) => {
    await act(async () => openOf(title).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
    await wait();
  };
  check(document.querySelectorAll(".plugin-tasks__open").length === 9, "每行的文字都是详情入口");
  check(openOf("逾期的活").getAttribute("aria-label") === t.taskDetail("逾期的活"), "详情入口有无障碍名称");
  // A right-click copies the title and says so in place, without opening the popup.
  const copied: string[] = [];
  const realWrite = navigator.clipboard?.writeText;
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: async (text: string) => { copied.push(text); } },
  });
  await copyOf("逾期的活");
  check(copied.join("|") === "逾期的活" && !document.querySelector(".plugin-detail"), "右键复制标题，不弹详情");
  check(rowOf("逾期的活").querySelector(".plugin-tasks__copied")?.textContent === t.titleCopied
    && !rowOf("逾期的活").querySelector(".plugin-tasks__detail"), "复制后行内显示「已复制」，详情行让位");
  check(rowOf("今天要做的活").querySelector(".plugin-tasks__copied") === null, "只有被右键的那一行说已复制");
  // The hint clears itself; the row goes back to its detail line.
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1_900)); });
  check(!rowOf("逾期的活").querySelector(".plugin-tasks__copied") && rowOf("逾期的活").querySelector(".plugin-tasks__detail"),
    "「已复制」一两秒后自动消失，详情行回来");
  // The keyboard door: Shift+Enter copies too, as the context menu key does.
  await act(async () => openOf("逾期的活").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true })));
  await wait();
  check(copied.length === 2 && !document.querySelector(".plugin-detail") && rowOf("逾期的活").querySelector(".plugin-tasks__copied") !== null,
    "Shift+Enter 复制标题而不弹详情");
  if (realWrite) Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: realWrite } });
  else delete (navigator as { clipboard?: unknown }).clipboard;
  // Deleting (R37): every row declares the delete namespace, open and done alike; the door sits
  // in the row's ⋯ menu (R41) instead of a trash button on every row.
  const moreOf = (title: string) => rowOf(title).querySelector<HTMLButtonElement>(".plugin-tasks__more")!;
  const menu = () => document.querySelector<HTMLElement>(".plugin-task-menu")!;
  const openDelete = async (title: string) => {
    await act(async () => moreOf(title).click());
    await wait();
    await act(async () => menu().querySelector<HTMLButtonElement>('[data-menu-item="delete"]')!.click());
    await wait();
  };
  check(document.querySelectorAll(".plugin-tasks__more").length === 9, "未完成和已完成的行都有 ⋯ 更多菜单");
  check(moreOf("逾期的活").getAttribute("aria-label") === t.moreActions("逾期的活"), "更多按钮有无障碍名称");
  // The delete item only swaps the menu to its confirmation; the write waits for that view's button.
  await openDelete("今天要做的活");
  check(menu().querySelector(".plugin-task-menu__confirm")?.getAttribute("aria-label") === t.confirmDeleteTask("今天要做的活")
    && menu().querySelector(".plugin-task-menu__hint")?.textContent === t.confirmDeleteTask("今天要做的活")
    && menu().querySelector(".plugin-task-menu__note")?.textContent === t.confirmDeleteHint
    && !ran.includes("dida365/delete.p1.today.remove"), "删除项只打开确认视图，不发删除动作");
  // Escape closes the whole menu without deleting; so does the confirmation's Cancel button.
  await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await wait();
  check(!document.querySelector(".plugin-task-menu") && !ran.includes("dida365/delete.p1.today.remove"), "Escape 取消确认，任务还在");
  await openDelete("今天要做的活");
  await act(async () => menu().querySelector<HTMLButtonElement>(".plugin-task-menu__confirm-actions button")!.click());
  await wait();
  check(menu().querySelector('[data-menu-item="delete"]') !== null && !ran.includes("dida365/delete.p1.today.remove"),
    "取消按钮返回菜单项");
  await act(async () => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  await wait();
  check(!document.querySelector(".plugin-task-menu"), "点菜单外收起");
  // The confirm button is the real door, and a failed delete keeps the row with its reason.
  await openDelete("今天要做的活");
  await act(async () => menu().querySelector<HTMLButtonElement>(".plugin-task-menu__ok")!.click());
  await wait();
  check(ran.includes("dida365/delete.p1.today.remove") && !document.querySelector(".plugin-task-menu"),
    "确认按钮才把删除交给插件并收起菜单");
  // The host refuses an action no row declared. The delete id must therefore start with the
  // row's own published prefix, which always ends at a dot.
  check(actionDeclared("delete.p1.today.remove") && !actionDeclared("delete.p1.today"),
    "删除动作落在该行声明的命名空间里（宿主才认）");
  check(rowOf("今天要做的活").querySelector(".plugin-tasks__error")?.textContent === "TickTick deletion failed with status 401",
    "删除失败在行内显示原因");
  check(!moreOf("今天要做的活").hasAttribute("disabled"), "失败后更多按钮仍可点");
  // A rejected delete keeps the row and hands keyboard focus back to the menu's trigger, not to
  // a confirmation that just unmounted.
  await openDelete("今天要做的活");
  const failTrigger = moreOf("今天要做的活");
  await act(async () => {
    menu().querySelector<HTMLButtonElement>(".plugin-task-menu__ok")!.focus();
    menu().querySelector<HTMLButtonElement>(".plugin-task-menu__ok")!.click();
  });
  await wait();
  check(failTrigger.isConnected && document.activeElement === failTrigger, "删除失败后焦点回到更多按钮");
  await openDetail("逾期的活");
  const card = document.querySelector(".plugin-detail-overlay");
  check(card?.getAttribute("role") === "dialog" && card?.getAttribute("aria-label") === t.detailTitle, "点行文字弹出详情框");
  check(ran.includes("dida365/detail.p1.late.fetch"), "打开详情向插件发 fetch 动作");
  // The popup's own delete sits beside the close button: same door, clearer context.
  const popupDelete = card?.querySelector<HTMLButtonElement>(".plugin-detail__head .plugin-tasks__delete");
  check(popupDelete?.getAttribute("aria-label") === t.deleteTask("逾期的活"), "详情框头部也有删除按钮");
  // An open row's body arrives in the editor (it declared a save namespace); done rows show plain text.
  check((card?.querySelector(".plugin-detail__input") as HTMLTextAreaElement | null)?.value === "逾期任务的正文", "详情框显示任务正文");
  // A pointerdown outside the card hides it, like the page's other floating panels.
  await act(async () => document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })));
  await wait();
  check(!document.querySelector(".plugin-detail"), "点弹框外自动收起");
  check(document.activeElement === openOf("逾期的活"), "弹框收起后键盘焦点回到打开它的任务行");
  await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await wait();
  check(!document.querySelector(".plugin-detail"), "Escape 收起详情");
  // A CHECKLIST task shows its steps; the finished step reads as done.
  await openDetail("重复的活");
  const items = [...document.querySelectorAll(".plugin-detail__item")];
  check(document.querySelector(".plugin-detail__items")?.getAttribute("aria-label") === t.checklistItems && items.length === 2,
    "清单任务显示子任务清单");
  check(items[1]?.querySelector(".plugin-detail__item-title")?.classList.contains("plugin-detail__item-title--done"),
    "已完成的子任务划线显示");
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-detail__close")!.click());
  await wait();
  // A read-only popup without body or steps says so instead of showing blank space; an open row's
  // empty body is just an empty editor, ready to type in.
  await openDetail("刚完成的活");
  check(document.querySelector(".plugin-detail__empty")?.textContent === t.detailEmpty, "没有内容的任务显示空态");
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-detail__close")!.click());
  await wait();
  // The plugin's own one-line error reaches the popup, like a row's inline error.
  await openDetail("生活清单的活");
  check(document.querySelector(".plugin-detail__failed")?.textContent === "TickTick detail lookup failed with status 401",
    "详情获取失败在弹框里说明原因");
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-detail__close")!.click());
  await wait();
  check(!document.querySelector(".plugin-detail"), "关闭后页面回到没有弹框的状态");
  // Open rows edit their body here (R26): the textarea is the popup's body space.
  const textSetter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  const typeDraft = async (draft: string) => {
    await act(async () => {
      textSetter.call(document.querySelector<HTMLTextAreaElement>(".plugin-detail__input"), draft);
      document.querySelector<HTMLTextAreaElement>(".plugin-detail__input")!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await wait();
  };
  await openDetail("逾期的活");
  const input = () => document.querySelector<HTMLTextAreaElement>(".plugin-detail__input")!;
  check(input().getAttribute("aria-label") === t.editDetail("逾期的活") && input().value === "逾期任务的正文", "未完成行的详情框里正文可编辑");
  const saveButton = () => document.querySelector<HTMLButtonElement>(".plugin-detail__save")!;
  check(saveButton().disabled && document.querySelector(".plugin-detail__cancel")!.hasAttribute("disabled"), "没有改动时保存与取消不可点");
  await typeDraft("改好的正文.第二行");
  check(!saveButton().disabled, "改动后保存可以点");
  await act(async () => saveButton().click());
  await wait();
  check(ran.includes("dida365/save.p1.late.改好的正文.第二行"), "保存把整段正文交给插件（点号原样保留）");
  check(document.querySelector(".plugin-detail__saved")?.textContent === t.detailSaved, "保存成功在弹框里确认");
  await typeDraft("");
  await act(async () => saveButton().click());
  await wait();
  check(ran.includes("dida365/save.p1.late."), "清空正文保存把清除交给插件");
  check(input().value === "", "清除后弹框仍是空的");
  // Enter saves and closes; Shift+Enter and an IME-composing Enter stay in the editor.
  const pressEnter = (init: KeyboardEventInit) =>
    act(async () => input().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, ...init })));
  await typeDraft("回车保存的正文");
  await pressEnter({ isComposing: true });
  await wait();
  check(!ran.includes("dida365/save.p1.late.回车保存的正文"), "输入法组合中的回车不保存");
  await pressEnter({ shiftKey: true });
  await wait();
  check(document.querySelector(".plugin-detail") !== null, "Shift+Enter 留在弹框里");
  await pressEnter({});
  await wait();
  check(ran.includes("dida365/save.p1.late.回车保存的正文"), "Enter 把正文交给插件保存");
  check(!document.querySelector(".plugin-detail"), "Enter 保存后收起弹框");
  // Reopening after a save must open every time: the mock cache mirrors each save, and a cleared
  // body reads as an empty editor, never as a broken popup.
  await openDetail("逾期的活");
  check(input().value === "回车保存的正文", "保存后重开详情框显示已保存的正文");
  await typeDraft("");
  await act(async () => saveButton().click());
  await wait();
  check(input().value === "", "清空保存后编辑框为空");
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-detail__close")!.click());
  await wait();
  await openDetail("逾期的活");
  check(document.querySelector(".plugin-detail") !== null && input().value === "", "清空正文保存后重开，详情框照常打开且为空");
  // Put a body back, so the later detail-keyword search check has one to find.
  await typeDraft("逾期任务的正文");
  await act(async () => saveButton().click());
  await wait();
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-detail__close")!.click());
  await wait();
  // A failed save keeps the draft and says why, like every write on this page.
  await openDetail("学习清单的活");
  await typeDraft("保存失败的草稿");
  await act(async () => saveButton().click());
  await wait();
  check(document.querySelector(".plugin-detail__failed")?.textContent === "TickTick detail save failed with status 500",
    "保存失败显示插件错误原文");
  check(input().value === "保存失败的草稿", "保存失败后草稿保留");
  // Done rows read the detail but have no editor.
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-detail__close")!.click());
  await wait();
  await openDetail("已完成的活");
  check(document.querySelector(".plugin-detail__text")?.textContent === "p1:done 的正文" && !document.querySelector(".plugin-detail__input"),
    "已完成行的详情只读，没有编辑框");
  // A confirmed delete takes the row away: the mock drops it from the live snapshot, the way the
  // plugin forgets the task from every map it keeps. "已完成的活" is only asserted before this
  // module, so its disappearance breaks nothing that follows.
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-detail__head .plugin-tasks__delete")!.click());
  await wait();
  check(!ran.includes("dida365/delete.p1.done.remove"), "详情框第一次点也只弹确认，不立即删");
  const deleteInDetail = () => document.querySelector<HTMLButtonElement>(".plugin-detail__head .plugin-tasks__delete")!;
  const confirm = () => document.querySelector<HTMLDivElement>(".plugin-delete-confirm")!;
  const cancelButton = confirm().querySelector<HTMLButtonElement>(".plugin-delete-confirm__cancel")!;
  check(document.activeElement === cancelButton, "详情删除气泡打开后焦点先落在取消键");
  await act(async () => cancelButton.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await wait();
  check(!confirm() && document.activeElement === deleteInDetail(), "Escape 只关闭确认气泡并把焦点还给详情删除按钮");
  await act(async () => deleteInDetail().click());
  await wait();
  const confirmButton = confirm().querySelector<HTMLButtonElement>(".plugin-delete-confirm__ok")!;
  await act(async () => {
    confirmButton.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    confirmButton.focus();
  });
  check(confirmButton.isConnected && document.activeElement === confirmButton, "详情确认气泡接收鼠标和键盘焦点时详情保持打开");
  await act(async () => confirmButton.click());
  await wait();
  check(ran.includes("dida365/delete.p1.done.remove"), "详情框里的删除把动作交给插件");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
  check(!rowOf("已完成的活"), "删除成功后那一行从列表里消失");
  check(!document.querySelector(".plugin-detail"), "删除成功后详情框跟着收起");
  await verifyTaskSearch(check, t, ran, rowOf, act, wait);
}
