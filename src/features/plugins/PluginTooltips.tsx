import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import "./PluginTooltips.css";

type Tip = { text: string; rect: DOMRect };

const EDGE = 6;
const GAP = 6;

/**
 * Hover hints for the plugin page. The browser's own `title` bubble waits on the system delay,
 * and the page's list scrolls, which would clip a hint placed inside it; this draws one fixed
 * hint instead, taken from `data-tip` on the element under the pointer. It is portaled to the
 * stage so the island's CSS variables (font scale, colours) apply.
 */
export function PluginTooltips({ children }: { children: ReactNode }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  // The element whose hint is up: crossing its own icon fires pointerover again for the same node.
  const shown = useRef<HTMLElement | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const [top, setTop] = useState(0);

  const hide = () => {
    shown.current = null;
    setLeft(null);
    setTip(null);
  };
  const show = (target: EventTarget | null) => {
    const node = target instanceof Element ? target.closest<HTMLElement>("[data-tip]") : null;
    const text = node?.dataset.tip;
    if (!node || !text) {
      hide();
      return;
    }
    if (shown.current === node) return;
    shown.current = node;
    setLeft(null);
    setTip({ text, rect: node.getBoundingClientRect() });
  };

  // Above the trigger, below it when the window's top is close, kept inside the window.
  useLayoutEffect(() => {
    const element = tipRef.current;
    if (!tip || !element) return;
    const size = element.getBoundingClientRect();
    const above = tip.rect.top - GAP - size.height;
    setLeft(Math.min(Math.max(tip.rect.left + tip.rect.width / 2 - size.width / 2, EDGE), window.innerWidth - size.width - EDGE));
    setTop(above >= EDGE ? above : tip.rect.bottom + GAP);
  }, [tip]);

  // A collapsed island or a hidden window takes the trigger away from under the hint.
  useEffect(() => {
    const drop = () => { shown.current = null; setLeft(null); setTip(null); };
    const island = document.querySelector(".island");
    const observer = island ? new MutationObserver(() => {
      if (!island.classList.contains("island--expanded")) drop();
    }) : null;
    if (island && observer) observer.observe(island, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("blur", drop);
    return () => {
      observer?.disconnect();
      window.removeEventListener("blur", drop);
    };
  }, []);

  const root = document.querySelector(".stage") ?? document.body;
  return (
    <>
      <div
        className="plugin-tooltips"
        onPointerOver={(event) => show(event.target)}
        onPointerLeave={hide}
        onPointerDown={hide}
        onWheel={hide}
        onFocus={(event) => {
          if (event.target instanceof Element && event.target.matches(":focus-visible")) show(event.target);
        }}
        onBlur={hide}
      >
        {children}
      </div>
      {tip && createPortal(
        <span
          ref={tipRef}
          className="plugin-tooltip"
          role="tooltip"
          style={{ left: left ?? 0, top, visibility: left === null ? "hidden" : undefined }}
        >
          {tip.text}
        </span>,
        root,
      )}
    </>
  );
}