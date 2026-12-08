// Popover plumbing shared by the plugin page's row editors: the sort menu predates this and
// keeps its own copy; new editors plug into the one contract here.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { pickerPopoverPlacement } from "../todos/datePickerCalendar";
import { holdIslandPicker } from "../../lib/islandPicker";

const GAP = 6;
const EDGE = 6;

/** The island shape a popover must stay inside: past it the stage is click-through, so a panel
 *  there would be visible but unclickable (and hovering it would collapse the island). The
 *  rounded corners are kept clear the way the todo date picker does. */
function islandBounds(anchor: HTMLElement | null) {
  const island = anchor?.closest<HTMLElement>(".island");
  const rect = island?.getBoundingClientRect();
  const style = island ? getComputedStyle(island) : null;
  if (!rect || !style) return { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth };
  const px = (length: string) => Number.parseFloat(length) || 0;
  return {
    top: rect.top + Math.max(px(style.borderTopLeftRadius), px(style.borderTopRightRadius)),
    bottom: rect.bottom - Math.max(px(style.borderBottomLeftRadius), px(style.borderBottomRightRadius)),
    left: rect.left,
    right: rect.right,
  };
}

/**
 * Fixed placement beside the editor's button, kept inside the island shape and inside the
 * window (above it when the page bottom is close), and the close contract the page's floating
 * panels follow: a pointer or focus landing outside, Escape, window blur, or the island
 * collapsing. The list scrolls, so the popover is portal-ed to `document.body` by the caller,
 * which also bounds its height (see PluginScheduleEditor.css) so a tall panel scrolls instead
 * of running past the island.
 */
export function usePopover<T extends HTMLElement = HTMLButtonElement>(open: boolean, onClose: () => void, anchor?: RefObject<HTMLElement | null>) {
  const buttonRef = useRef<T | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  // A controlled editor (the row menu's schedule panel) has no trigger of its own; it borrows
  // the button that opened it, for placement and for the click-away test.
  const anchorOf = useCallback(() => anchor?.current ?? buttonRef.current, [anchor]);

  const placeNow = useCallback(() => {
    const button = anchorOf();
    const popover = popoverRef.current;
    if (!button || !popover) return;
    const rect = button.getBoundingClientRect();
    // The layout size, not the animated rect: the opening scale would measure it undersized.
    setPlace(pickerPopoverPlacement(
      { top: rect.top, bottom: rect.bottom, right: rect.right },
      { width: popover.offsetWidth, height: popover.offsetHeight },
      islandBounds(button),
      GAP,
      EDGE,
    ));
  }, [anchorOf]);

  useLayoutEffect(() => {
    if (!open) {
      setPlace(null);
      return;
    }
    placeNow();
  }, [open, placeNow]);

  // The panel's height changes with the repeat preset (the week view is the tallest), so the
  // placement is measured again whenever the panel resizes.
  useEffect(() => {
    if (!open) return;
    const popover = popoverRef.current;
    if (!popover) return;
    const observer = new ResizeObserver(() => placeNow());
    observer.observe(popover);
    return () => observer.disconnect();
  }, [open, placeNow]);

  // Keep the island open while the popover is: it is a short-lived interaction, like the date picker.
  useLayoutEffect(() => (open ? holdIslandPicker() : undefined), [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent | FocusEvent) => {
      const node = event.target as Node;
      const source = anchorOf();
      if (!popoverRef.current?.contains(node) && !source?.contains(node)) closeRef.current();
    };
    // The plugins page stays mounted while collapsed; close when the island is no longer expanded.
    const island = anchorOf()?.closest(".island");
    const observer = new MutationObserver(() => {
      if (!island?.classList.contains("island--expanded")) closeRef.current();
    });
    if (island) observer.observe(island, { attributes: true, attributeFilter: ["class"] });
    const blur = () => closeRef.current();
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    window.addEventListener("blur", blur);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      window.removeEventListener("blur", blur);
    };
  }, [open, anchorOf]);

  return { buttonRef, popoverRef, place };
}