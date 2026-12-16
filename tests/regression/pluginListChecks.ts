// The list filter's button and multi-select menu checks (R28), split out of plugin-tasks.tsx to
// keep that page under the 400-line cap. The mock answers live in pluginTasksFixture.ts.
import type { PluginPageText } from "../../src/i18n/sections/plugins";
import { setComposerPriority, setComposerUndated } from "./pluginTasksFixture.ts";

type Check = (condition: unknown, label: string) => void;

export async function verifyListMenu(
  check: Check,
  t: PluginPageText,
  ran: string[],
  act: (fn: () => unknown) => Promise<void>,
  wait: () => Promise<void>,
  ctx: {
    titles: () => (string | null | undefined)[];
    type: (input: HTMLInputElement | null, text: string) => void;
    dayFromNow: (offset: number) => string;
  },
) {
  // Re-queried each time: the button unmounts while the calendar view is showing.
  const listButton = () => document.querySelector<HTMLButtonElement>(".plugin-tasks__list")!;
  check(listButton()?.getAttribute("aria-haspopup") === "menu", "清单筛选收进工具栏的一个菜单按钮");
  check(listButton().querySelector(".plugin-tasks__list-name")?.textContent === t.allLists
    && listButton().querySelector("b")?.textContent === "6", "按钮显示当前清单和未完成数");
  check(!document.querySelector(".plugin-tasks__filters") && !document.querySelector(".plugin-tasks__filter"),
    "不再有单独的清单胶囊行");
  const openListMenu = async () => {
    await act(async () => listButton().click()); await wait();
    return document.querySelector<HTMLDivElement>(".plugin-list-menu")!;
  };
  const listItem = (label: string) => [...document.querySelectorAll<HTMLButtonElement>(".plugin-list-menu__item")]
    .find((item) => item.querySelector(".plugin-list-menu__name")?.textContent === label)!;
  const itemCount = (label: string) => listItem(label).querySelector(".plugin-list-menu__count")?.textContent;
  // A list pick toggles and keeps the menu open, so more picks can follow; 全部清单 resets and
  // closes the menu by itself, and needs no extra close.
  const pickList = async (label: string) => {
    await openListMenu();
    await act(async () => listItem(label).click()); await wait();
    if (label !== t.allLists) {
      await act(async () => document.querySelector(".plugin-list-menu")!
        .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
      await wait();
    }
  };
  const menu = await openListMenu();
  check(menu.getAttribute("role") === "menu" && menu.getAttribute("aria-label") === t.filterLists,
    "清单菜单有无障碍名");
  const items = [...menu.querySelectorAll<HTMLButtonElement>(".plugin-list-menu__item")];
  check(items.length === 6 && items[0].querySelector(".plugin-list-menu__name")?.textContent === t.allLists, "菜单列出全部和五个清单");
  check(items.every((item) => item.getAttribute("role") === "menuitemcheckbox"), "菜单项是可多选的勾选项");
  check(items[0].getAttribute("aria-checked") === "true" && items.slice(1).every((item) => item.getAttribute("aria-checked") === "false"),
    "全部清单默认打勾，各清单未选");
  check(itemCount(t.allLists) === "6" && itemCount("工作") === "2" && itemCount("学习") === "1"
    && itemCount("生活") === "1" && itemCount("重复") === "1" && itemCount(t.inbox) === "1",
    "每个清单显示自己的未完成数（已完成的不计入）");
  // Picking a list keeps the menu open and narrows the rows at once.
  await act(async () => listItem("工作").click());
  await wait();
  check(document.querySelector(".plugin-list-menu") !== null, "点选清单后菜单保持打开，可以再选");
  check(ctx.titles().join("|") === "逾期的活|今天要做的活|已完成的活|上次拉到的活", "筛选工作后仍按状态和时间排序");
  check(listButton().querySelector(".plugin-tasks__list-name")?.textContent === "工作"
    && listButton().querySelector("b")?.textContent === "2", "按钮换成选中的清单和它的未完成数");
  check(document.querySelector(".plugin-tasks__row .plugin-tasks__detail")?.textContent === t.overdueDays(1), "选中清单后行内不再重复清单名");
  // A second pick joins the first; the button reports the two lists together.
  await act(async () => listItem("学习").click());
  await wait();
  check(listButton().querySelector(".plugin-tasks__list-name")?.textContent === t.listsSelected(2)
    && listButton().querySelector("b")?.textContent === "3", "再选一个清单后按钮报两个清单的合计");
  check(ctx.titles().join("|") === "逾期的活|今天要做的活|学习清单的活|刚完成的活|已完成的活|上次拉到的活", "多选时两个清单的行都在");
  // Toggling a pick off narrows to the rest, still without closing the menu.
  await act(async () => listItem("工作").click());
  await wait();
  check(listButton().querySelector(".plugin-tasks__list-name")?.textContent === "学习"
    && ctx.titles().join("|") === "学习清单的活|刚完成的活|上次拉到的活", "取消一个清单后只剩另一个");
  check(itemCount(t.allLists) === "6" && itemCount("学习") === "1", "选中某些清单后，各清单计数不变");
  // Escape closes the menu without touching the picks: 学习 stays in view.
  await act(async () => document.querySelector(".plugin-list-menu")!
    .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await wait();
  // With exactly one list in view the quick add follows it.
  const typeAndEnter = async (input: HTMLInputElement | null, text: string) => {
    await act(async () => {
      ctx.type(input, text);
      input!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await wait();
  };
  const filterAdd = document.querySelector<HTMLInputElement>(".plugin-tasks__add input");
  await typeAndEnter(filterAdd, "整理周报");
  check(ran.includes("dida365/create.none.p:0.list:p2.整理周报"), "筛选清单后添加目标跟随该清单，默认无日期");
  // The calendar's quick add follows the same list filter as the rows.
  await act(async () => document.querySelector<HTMLButtonElement>('.todo-view-switch__segment[data-view="calendar"]')!.click()); await wait();
  const calendarAdd = document.querySelector<HTMLInputElement>(".plugin-quick-add--calendar input");
  await typeAndEnter(calendarAdd, "整理日历项");
  check(ran.includes(`dida365/create.${ctx.dayFromNow(0)}.p:0.list:p2.整理日历项`), "日历右栏快速添加也跟随清单筛选");
  await act(async () => document.querySelector<HTMLButtonElement>('.todo-view-switch__segment[data-view="today"]')!.click()); await wait();
  await pickList(t.allLists);
  check(ctx.titles().length === 9, "回到全部后恢复所有行");
  // A legacy composer that predates both handshakes still gets the R35 flag menu and the old
  // format: it reads `p:` and `list:` in that order and cannot take an undated day, so the box
  // sends today again.
  await setComposerPriority(false);
  await setComposerUndated(false);
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-tasks__add .plugin-quick-add__priority-button")!.click());
  await wait();
  await act(async () => [...document.querySelectorAll<HTMLElement>(".plugin-quick-add__priority-menu .plugin-sort-menu__item")]
    .find((button) => button.querySelector(".plugin-sort-menu__label")?.textContent === t.priorities.low)!.click());
  await wait();
  await typeAndEnter(document.querySelector<HTMLInputElement>(".plugin-tasks__add input"), "旧版插件的活");
  check(ran.includes(`dida365/create.${ctx.dayFromNow(0)}.p:1.旧版插件的活`), "旧插件仍收到带档位的原格式快添动作，并回落到今天");
  await setComposerPriority(true);
  await setComposerUndated(true);
  await act(async () => document.querySelector<HTMLInputElement>(".plugin-tasks__add input")!.dispatchEvent(new Event("input", { bubbles: true })));
  await wait();
  return pickList;
}
