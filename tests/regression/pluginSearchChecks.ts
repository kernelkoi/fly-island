// Todo-view search checks (R27), run from the detail-check module because the page file itself
// sits at the 400-line cap. The mock answers live in pluginTasksFixture.ts.
import type { PluginPageText } from "../../src/i18n/sections/plugins";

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
  check(document.querySelector(".plugin-tasks__toolbar")?.nextElementSibling?.classList.contains("plugin-tasks__search")
    && document.querySelector(".plugin-tasks__search")?.nextElementSibling?.classList.contains("plugin-tasks__windows"),
    "搜索框在工具栏下方、筛选标签上方");
  // A title keyword keeps only the matching rows, answered through the search namespace.
  await typeQuery("逾期");
  await wait();
  check(ran.some((id) => id.startsWith("dida365/search.逾期")), "关键词发给插件的搜索命名空间");
  check(titles().join("|") === "逾期的活", "标题关键词只留下匹配的行");
  // A keyword that no title carries but a cached body does still finds its row.
  await typeQuery("正文");
  check(titles().join("|") === "逾期的活", "详情正文里的关键词也能找到那一行");
  check(rowOf("逾期的活").querySelector(".plugin-tasks__open") !== null, "搜索结果里的行仍是详情入口");
  // Nothing matches: the page says so and hands back the clear.
  await typeQuery("不存在的词");
  check(titles().length === 0 && document.querySelector(".plugin-tasks__filter-empty p")?.textContent === t.noTaskMatch,
    "没有匹配时给出提示");
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-tasks__filter-empty button")!.click());
  await wait();
  check(titles().length === 8, "清除搜索恢复全部行");
  // The box's own clear button does the same.
  await typeQuery("逾期");
  await act(async () => document.querySelector<HTMLButtonElement>(".plugin-tasks__search-clear")!.click());
  await wait();
  check(titles().length === 8 && input().value === "", "输入框的清除按钮也恢复全部行");
  // Toggling the icon off folds the box away.
  await act(async () => toggle().click());
  await wait();
  check(!document.querySelector(".plugin-tasks__search") && toggle().getAttribute("aria-pressed") === "false",
    "再点图标收起搜索框");
}
