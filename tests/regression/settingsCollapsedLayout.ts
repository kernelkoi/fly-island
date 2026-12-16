import { act } from "react";
import { setNativePluginInstalled } from "../../src/features/plugins/native";
import { refreshPlugins } from "../../src/features/plugins/usePlugins";
import { pluginMock } from "./settingsMocks";

const saved = () => JSON.parse(localStorage.getItem("fly-island-settings") ?? "{}") as { collapsedLayout?: string[]; collapsedHidden?: string[] };

const frames = () => act(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

function checkInside(check: (condition: unknown, message: string) => void, label: string, island: HTMLElement) {
  const box = island.getBoundingClientRect();
  const outside = [...island.children].filter((child) => {
    const rect = child.getBoundingClientRect();
    return rect.left < box.left - 0.5 || rect.right > box.right + 0.5 || rect.top < box.top - 0.5 || rect.bottom > box.bottom + 0.5;
  });
  check(outside.length === 0, `${label}${outside.length ? ` (${outside.map((child) => child.className).join("; ")})` : ""}`);
}

/** The editor ignores the width settings: it is as wide as its slots, and shrinks as a whole. */
async function checkArrangementFits(check: (condition: unknown, message: string) => void, island: () => HTMLElement, editor: HTMLElement) {
  const text = () => island().querySelector<HTMLElement>(".collapsed-layout__slot--text")!;
  const wholeText = () => text().offsetWidth >= 4 * parseFloat(getComputedStyle(text()).fontSize) && text().scrollWidth <= text().clientWidth;
  const natural = island().offsetWidth;
  // What automatic length 160–280 used to size the editor with (the midpoint).
  editor.style.setProperty("--preview-collapsed-width", "220");
  await frames();
  check(island().offsetWidth === natural, `The arrangement island does not follow the width setting (${island().offsetWidth} / ${natural}px)`);
  checkInside(check, "Every slot lies inside the arrangement island's background", island());
  check(wholeText(), `The text slot shows at least four CJK glyphs, uncut (${text().offsetWidth}px)`);
  editor.style.maxWidth = "220px";
  await frames();
  check(island().getBoundingClientRect().width <= editor.getBoundingClientRect().width + 0.5,
    `A narrow card shrinks the arrangement island to fit (${island().getBoundingClientRect().width}px)`);
  checkInside(check, "Shrunk, the slots stay inside the background", island());
  check(wholeText(), "Shrunk, the sample text is still whole");
  editor.style.removeProperty("max-width");
  await frames();
}

export async function checkCollapsedLayout(check: (condition: unknown, message: string) => void) {
  const island = () => document.querySelector<HTMLElement>(".collapsed-layout__island")!;
  const box = () => document.querySelector<HTMLElement>(".collapsed-layout__hidden")!;
  const preview = document.querySelector<HTMLElement>("figure.island-preview")!;
  const editor = island().parentElement!;
  await checkArrangementFits(check, island, editor);
  checkInside(check, "The top collapsed drawing's background holds its contents", preview.querySelector<HTMLElement>(".island-preview__island--collapsed")!);
  for (const name of ["--preview-fill", "--preview-text", "--preview-corner-shape", "--preview-radius-collapsed-px", "--preview-font-scale", "--preview-collapsed-scale"]) {
    check(getComputedStyle(editor).getPropertyValue(name) === getComputedStyle(preview).getPropertyValue(name),
      `Layout editor shares the appearance drawing's ${name}`);
  }
  const clockWeather = new URLSearchParams(location.search).has("clockWeather");
  check(island().querySelectorAll(".collapsed-layout__slot--clock, .collapsed-layout__slot--weather").length === (clockWeather ? 2 : 0),
    "Only an installed clock/weather plugin adds the two draggable slots");
  const order = () => [...island().children].map((node) => (node as HTMLElement).dataset.slot).join();
  const hiddenOrder = () => [...box().querySelectorAll<HTMLElement>("[data-slot]")].map((node) => node.dataset.slot).join();
  check(order().startsWith("pulse,todoIcon,text,mail") && !island().querySelector(".collapsed-layout__slot--text .collapsed-layout__pulse"),
    `The status light is its own slot, left of the text (${order()})`);
  check(hiddenOrder() === "" && box().textContent?.includes("拖到这里"), "The empty box under the island says what it is for");

  const slot = (name: string) => editor.querySelector<HTMLElement>(`[data-slot='${name}']`)!;
  const centre = (element: Element) => { const rect = element.getBoundingClientRect(); return [rect.left + rect.width / 2, rect.top + rect.height / 2]; };
  const pointer = (target: Element, type: string, x: number, y: number) => target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, button: 0, buttons: type === "pointerup" ? 0 : 1, pointerId: 71, clientX: x, clientY: y,
  }));
  const drag = async (name: string, [x, y]: number[], release = true) => {
    const [startX, startY] = centre(slot(name));
    await act(async () => { pointer(slot(name), "pointerdown", startX, startY); });
    await act(async () => { pointer(editor, "pointermove", startX + 6, startY); });
    await act(async () => { pointer(editor, "pointermove", x, y); });
    if (release) await act(async () => { pointer(editor, "pointerup", x, y); });
  };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Left to right in one move: the light passes every slot at once, not one step per drag.
  const islandBox = island().getBoundingClientRect();
  await drag("pulse", [islandBox.right - 2, islandBox.top + islandBox.height / 2], false);
  check(order().endsWith(",pulse") && slot("pulse").classList.contains("collapsed-layout__slot--placeholder")
    && editor.querySelector(".collapsed-layout__ghost"), `Dragged right, the slot passes several neighbours at once and a copy follows the pointer (${order()})`);
  check(reduced || slot("mail").getAnimations().length > 0, "Slots giving way slide to their new places");
  check(saved().collapsedLayout?.[0] !== "text", "Nothing is saved before the drop");
  await act(async () => { pointer(editor, "pointerup", islandBox.right - 2, islandBox.top + islandBox.height / 2); });
  // Saved with the slots the editor does not show (an uninstalled plugin's) in their old places.
  const savedShown = () => (saved().collapsedLayout ?? []).filter((name) => order().split(",").includes(name)).join();
  check(!editor.querySelector(".collapsed-layout__ghost") && order().endsWith(",pulse") && savedShown() === order(), "The drop saves the new order");

  // Right to left as well.
  await drag("pulse", [islandBox.left + 2, islandBox.top + islandBox.height / 2]);
  check(order().startsWith("pulse,"), `Dragged back left, it is first again (${order()})`);

  // Into the box: off the island; back out: on it again, where it is dropped.
  await drag("music", centre(box()));
  check(hiddenOrder() === "music" && !island().querySelector("[data-slot='music']") && saved().collapsedHidden?.join() === "music",
    "Dropped in the box, a slot is taken off the island and saved as hidden");
  check(box().textContent?.includes("不在岛上显示"), "The box is labelled once something is in it");
  await drag("text", centre(box()));
  check(island().querySelector("[data-slot='text']") && !hiddenOrder().includes("text"), "The text stays on the island");
  const shown = island().getBoundingClientRect();
  await drag("music", [shown.left + 2, shown.top + shown.height / 2]);
  check(hiddenOrder() === "" && order().indexOf("music") < order().indexOf("text") && (saved().collapsedHidden ?? []).length === 0,
    `Dragged back, the slot returns where it is dropped (${order()})`);

  // The keys do the same: down takes a slot off, up puts it back.
  await act(async () => { slot("agents").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
  check(hiddenOrder() === "agents" && document.activeElement === slot("agents"), "The down arrow takes a slot off the island and keeps it focused");
  await act(async () => { slot("agents").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })); });
  check(hiddenOrder() === "" && order().includes("agents"), "The up arrow puts it back on the island");

  const reset = editor.closest(".settings-group")!.querySelector<HTMLButtonElement>(".settings-link-button, .settings-link");
  await act(async () => { reset?.click(); });
  check(order().startsWith("pulse,todoIcon,text,mail") && hiddenOrder() === "", "Reset puts every slot back on the island in the default order");
  await drag("todoIcon", centre(box()));
  check(hiddenOrder() === "todoIcon" && saved().collapsedHidden?.includes("todoIcon")
    && island().querySelector("[data-slot='text']"), "The todo icon can be hidden independently of the text");
  const farRight = island().getBoundingClientRect();
  await drag("todoIcon", [farRight.right - 2, farRight.top + farRight.height / 2]);
  check(order().endsWith(",todoIcon") && !saved().collapsedHidden?.includes("todoIcon"), "The todo icon can be moved to the other side of the island");
  await act(async () => { reset?.click(); });
  // TickTick is a market plugin: its slot appears once the plugin is installed, and hiding it is
  // its own arrangement decision, separate from switching the plugin off.
  const dida365Manifest = {
    manifest: { id: "dida365", name: { "zh-CN": "滴答清单", en: "TickTick" }, description: { "zh-CN": "滴答清单", en: "TickTick" },
      icon: "ticktick", version: "0.2.7", apiVersion: 1, runtime: { command: "dida365.exe" },
      permissions: ["network", "sessions"], contributes: ["sessions"], settings: [], actions: [] },
    enabled: true, directory: "plugins/dida365", development: true, settings: {},
  };
  let dida365Installed = false;
  const previousPluginMock = pluginMock.handle;
  pluginMock.handle = (command, args) => {
    if (command === "get_plugins") return {
      registry: { developerMode: false, indexUrl: "", installed: dida365Installed ? { dida365: dida365Manifest } : {} },
      live: {},
    };
    return previousPluginMock?.(command, args);
  };
  const setPluginInstalled = async (installed: boolean) => {
    dida365Installed = installed;
    await act(async () => { await refreshPlugins(); });
    await frames();
  };
  await setPluginInstalled(false);
  check(!island().querySelector("[data-slot='dida365']"), "An uninstalled TickTick has no slot of its own");
  await setPluginInstalled(true);
  check(island().querySelector("[data-slot='dida365']") !== null, "The installed TickTick gets a slot of its own");
  await drag("dida365", centre(box()));
  check(hiddenOrder() === "dida365" && saved().collapsedHidden?.includes("dida365"),
    "Dragging TickTick to the hidden box saves only its layout visibility");
  await setPluginInstalled(false);
  check(island().querySelector("[data-slot='dida365']") === null && hiddenOrder() === ""
    && saved().collapsedHidden?.includes("dida365"),
    "Uninstalling the plugin hides its slot but keeps its saved hidden state");
  await setPluginInstalled(true);
  check(hiddenOrder() === "dida365" && island().querySelector("[data-slot='dida365']") === null,
    "The installed plugin comes back where it was left: hidden");
  const slotBox = island().getBoundingClientRect();
  await drag("dida365", [slotBox.left + 2, slotBox.top + slotBox.height / 2]);
  check(hiddenOrder() === "" && order().startsWith("dida365,"), `Dragged back, TickTick returns to the island (${order()})`);
  // The plugin leaves again: its slot goes off the island, and the rest keeps its places.
  await setPluginInstalled(false);
  check(order().startsWith("pulse,todoIcon,text") && !order().includes("dida365"), `With the plugin gone, the rest keeps its places (${order()})`);
  pluginMock.handle = previousPluginMock;
  // The hidden box is empty again, so the countdown check below starts from a clean slate.
  const resetAfterPlugin = editor.closest(".settings-group")!.querySelector<HTMLButtonElement>(".settings-link-button, .settings-link");
  await act(async () => { resetAfterPlugin?.click(); });
  check(hiddenOrder() === "" && order().startsWith("pulse,todoIcon,text,mail"), "The reset also takes the plugin's slot out of the hidden box");
  if (!clockWeather) return;
  await act(async () => { setNativePluginInstalled("offWorkCountdown", true); setNativePluginInstalled("centeredClock", true); });
  check(order().includes("centeredClock") && order().endsWith("offWorkCountdown"), "Installed countdown and centered clock get their own layout slots");
  await drag("offWorkCountdown", centre(box()));
  check(hiddenOrder() === "offWorkCountdown" && saved().collapsedHidden?.includes("offWorkCountdown"),
    "Dragging the countdown to the hidden box saves only its layout visibility");
  await act(async () => { setNativePluginInstalled("offWorkCountdown", false); setNativePluginInstalled("centeredClock", false); });
}
