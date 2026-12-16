// Todo-view search checks (R27), run from the detail-check module because the page file itself
// sits at the 400-line cap. The mock answers live in pluginTasksFixture.ts.
import type { PluginPageText } from "../../src/i18n/sections/plugins";
import { setDidaSession } from "./pluginTasksFixture.ts";

type Check = (condition: unknown, label: string) => void;

export async function verifyTaskSearch(
  check: Check,
  t: PluginPageText,
  ran: string[],
  rowOf: (title: string) => Element,
  act: (fn: () => unknown) => Promise<void>,
  wait: () => Promise<void>,
) {
  // The page renders several plugin blocks; only the one with the search box is under test, and
  // its own row titles are what the keyword narrows.
  const block = () => document.querySelector(".plugin-tasks__search")!.closest(".plugin-tasks__plugin")!;
  const titles = () => [...block().querySelectorAll(".plugin-tasks__row .todo-title")].map((el) => el.textContent);
  const input = () => document.querySelector<HTMLInputElement>(".plugin-tasks__search input")!;
  const typeQuery = async (text: string) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(input(), text);
      input().dispatchEvent(new Event("input", { bubbles: true }));
    });
    await wait();
    // The plugin's answer is debounced past the page's normal 30ms wait.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)); });
  };
  // Search is a toolbar toggle: the icon button opens the input row, and nothing is on screen
  // until it is clicked.
  const toggle = () => document.querySelector<HTMLButtonElement>(".plugin-tasks__search-toggle")!;
  check(toggle()?.getAttribute("aria-label") === t.searchToggle && toggle()?.getAttribute("aria-pressed") === "false",
    "搜索是工具栏里一个可切换的图标按钮");
  check(!document.querySelector(".plugin-tasks__search"), "默认不显示搜索框");
  await act(async () => toggle().click());
  await wait();
  check(toggle().getAttribute("aria-pressed") === "true" && input().getAttribute("aria-label") === t.searchTasks,
    "点图标后出现搜索框");
  // The box rides the todo form's look and sits between the toolbar and the filter chips row.
  const searchBox = document.querySelector(".plugin-tasks__search")!.getBoundingClientRect();
  check(document.querySelector(".plugin-tasks__toolbar")!.getBoundingClientRect().bottom <= searchBox.top
    && searchBox.bottom <= document.querySelector(".plugin-tasks__dates")!.getBoundingClientRect().top,
    "搜索框在工具栏下方、筛选标签上方");
  // A title keyword keeps only the matching rows, answered through the search namespace.
  await typeQuery("逾期");
  await wait();
  check(ran.some((id) => id.startsWith("dida365/search.逾期")), "关键词发给插件的搜索命名空间");
  check(titles().join("|") === "逾期的活", "标题关键词只留下匹配的行");
  // A keyword that no title carries but a cached body does still finds its row.
  await typeQuery("正文");
  check(titles().join("|") === "逾期的活", "详情正文里的关键词也能找到那一行");
  check(rowOf("逾期的活").querySelector(".plugin-tasks__open") !== null, "搜索结果里的行仍可点标题看详情、右键复制");
  // Nothing matches: the page says so and hands back the clear.
  await typeQuery("不存在的词");
  check(titles().length === 0 && document.querySelector(".plugin-tasks__filter-empty p")?.textContent === t.noTaskMatch,
    "没有匹配时给出提示");
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-tasks__filter-empty button")!.click());
  await wait();
  check(titles().length === 7, "清除搜索恢复全部行（删除一条后的七行）");
  // The box's own clear button does the same.
  await typeQuery("逾期");
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-tasks__search-clear")!.click());
  await wait();
  check(titles().length === 7 && input().value === "", "输入框的清除按钮也恢复全部行");
  // Toggling the icon off folds the box away.
  await act(async () => toggle().click());
  await wait();
  check(!document.querySelector(".plugin-tasks__search") && toggle().getAttribute("aria-pressed") === "false",
    "再点图标收起搜索框");
  // The scope switch (R31): "current filters" is the default, and "all lists" widens the keyword
  // past the list / date / priority chain on screen.
  await act(async () => toggle().click());
  await wait();
  const scopes = () => [...document.querySelectorAll<HTMLButtonElement>(".plugin-tasks__scope-option")];
  check(scopes().length === 2
    && scopes()[0].textContent === t.searchScopeFiltered && scopes()[1].textContent === t.searchScopeAll,
    "搜索框旁有当前筛选和全部清单两个作用域选项");
  check(scopes()[0].getAttribute("aria-pressed") === "true" && scopes()[1].getAttribute("aria-pressed") === "false",
    "默认作用域是当前筛选");
  check(document.querySelector(".plugin-tasks__scope")?.getAttribute("aria-label") === t.searchScope,
    "作用域组有无障碍名");
  // Narrow to one list, then a keyword that only another list carries: "current filters" hides it.
  const listButton = () => document.querySelector<HTMLButtonElement>(".plugin-tasks__list")!;
  await act(async () => listButton().click());
  await wait();
  await act(async () => [...document.querySelectorAll<HTMLButtonElement>(".plugin-list-menu__item")]
    .find((item) => item.querySelector(".plugin-list-menu__name")?.textContent === "工作")!.click());
  await wait();
  // The pick keeps the menu open; Escape folds it without touching the pick.
  await act(async () => listButton().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await wait();
  check(!document.querySelector(".plugin-list-menu"), "Escape 收起清单菜单，筛选保持不变");
  check(titles().join("|") === "逾期的活|今天要做的活", "筛选到工作清单后只显示该清单的行");
  await typeQuery("生活");
  check(titles().join("|") === "", "当前筛选作用域下搜不到别的清单的任务");
  // The empty state offers the widening instead of leaving "nothing" ambiguous.
  const emptyButtons = [...document.querySelectorAll<HTMLButtonElement>(".plugin-tasks__filter-empty button")];
  check(emptyButtons.length === 2 && emptyButtons[1].textContent === t.searchInAllLists,
    "空结果时在清除搜索之外还有「在全部清单中搜索」");
  await act(async () => emptyButtons[1].click());
  await wait();
  check(scopes()[1].getAttribute("aria-pressed") === "true", "点放宽按钮切到全部清单作用域");
  check(input().value === "生活", "放宽时保留当前关键词");
  check(titles().join("|") === "生活清单的活", "全部清单作用域能搜到当前清单之外的任务");
  check(rowOf("生活清单的活").querySelector(".plugin-tasks__detail")?.textContent?.startsWith("生活"),
    "全部清单作用域下行内强制显示清单名");
  // A refresh that adds a matching row must re-run the body search; the old cached answer would
  // hide the new row until the user retyped the keyword.
  await typeQuery("刷新后新加的活");
  check(titles().length === 0, "新任务出现前搜索无结果");
  await act(async () => { await setDidaSession("p5:fresh", "刷新后新加的活"); });
  await wait();
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)); });
  check(titles().join("|") === "刷新后新加的活", "快照刷新后搜索结果自动重算");
  await act(async () => { await setDidaSession("p5:fresh", null); });
  await wait();
  await typeQuery("生活");
  // Switching back narrows again, and the plain scope option does the same both ways.
  await act(async () => scopes()[0].click());
  await wait();
  check(titles().join("|") === "" && scopes()[0].getAttribute("aria-pressed") === "true",
    "切回当前筛选择按当前筛选收窄");
  await act(async () => scopes()[1].click());
  await wait();
  check(titles().join("|") === "生活清单的活", "直接点作用域选项也能切换搜索范围");
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-tasks__search-clear")!.click());
  await wait();
  check(titles().join("|") === "逾期的活|今天要做的活", "清空全部清单搜索的关键词后恢复当前清单筛选");
  // Closing the search resets the scope with the keyword, so reopening starts filtered.
  await act(async () => toggle().click());
  await wait();
  await act(async () => toggle().click());
  await wait();
  check(scopes()[0].getAttribute("aria-pressed") === "true" && input().value === "",
    "关闭再打开搜索后作用域重置回当前筛选");
  // Back to all lists, so the checks that follow see the full row set.
  await act(async () => listButton().click());
  await wait();
  await act(async () => [...document.querySelectorAll<HTMLButtonElement>(".plugin-list-menu__item")]
    .find((item) => item.querySelector(".plugin-list-menu__name")?.textContent === t.allLists)!.click());
  await wait();
  check(titles().length === 7, "回到全部清单后恢复全部行");
}
