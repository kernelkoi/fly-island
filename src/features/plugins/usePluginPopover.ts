// Popover plumbing shared by the plugin page's row editors: the sort menu predates this and
// keeps its own copy; new editors plug into the one contract here.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { holdIslandPicker } from "../../lib/islandPicker";

const GAP = 6;
const EDGE = 6;

/**
 * Fixed placement under the editor's button (above it when the page bottom is close), kept
 * inside the window, and the close contract the page's floating panels follow: a pointer or
 * focus landing outside, Escape, window blur, or the island collapsing. The list scrolls, so
 * the popover is portal-ed to `document.body` by the caller.
 */
export function usePopover<T extends HTMLElement = HTMLButtonElement>(open: boolean, onClose: () => void) {
  const buttonRef = useRef<T | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPlace(null);
      return;
    }
    const button = buttonRef.current;
    const popover = popoverRef.current;
    if (!button || !popover) return;
    const rect = button.getBoundingClientRect();
    const size = popover.getBoundingClientRect();
    const left = Math.min(Math.max(rect.right - size.width, EDGE), window.innerWidth - size.width - EDGE);
    const below = rect.bottom + GAP + size.height <= window.innerHeight - EDGE;
    setPlace({ top: Math.max(EDGE, below ? rect.bottom + GAP : rect.top - GAP - size.height), left });
  }, [open]);

  // Keep the island open while the popover is: it is a short-lived interaction, like the date picker.
  useLayoutEffect(() => (open ? holdIslandPicker() : undefined), [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent | FocusEvent) => {
      const target = event.target as Node;
      if (!popoverRef.current?.contains(target) && !buttonRef.current?.contains(target)) closeRef.current();
    };
    // The plugins page stays mounted while collapsed; close when the island is no longer expanded.
    const island = buttonRef.current?.closest(".island");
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
  }, [open]);

  return { buttonRef, popoverRef, place };
}
