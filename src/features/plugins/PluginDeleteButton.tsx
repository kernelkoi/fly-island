import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Check, Trash2 } from "lucide-react";
import { runPluginAction, type PluginSession } from "./api";
import { pluginFailureDetail } from "./errors";
import { deletePrefix } from "./pluginDetailPayload";
import { PluginTooltips } from "./PluginTooltips";
import { pickerPopoverPlacement } from "../todos/datePickerCalendar";
import { useTranslation } from "../../i18n";
import "./PluginDeleteButton.css";

const EDGE = 6;
const GAP = 6;

/** The island shape a confirmation must stay inside — past its rounded corners the stage is
 *  click-through, so a fixed panel there could be seen but not clicked. */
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
 * The row's delete button: unlike the check, which closes the task for today and keeps its row,
 * this one removes the task from the provider outright. Only rows that declared the `delete.`
 * namespace get it — an older plugin build keeps plain rows without a door to destruction.
 *
 * The first click only opens a small confirmation beside the button ("Click again to delete"):
 * a stray click cannot erase a task. Escape, a click away, the island collapsing or a window blur
 * cancels it. A failed delete keeps the row and says why inline.
 */
export function PluginDeleteButton({ pluginId, session, onError, onDeleted, tooltips = true, confirmationContainer }: {
  pluginId: string;
  session: PluginSession;
  onError: (error: string | null) => void;
  /** Runs once the provider confirmed: the popup closes itself, a row simply stops being published. */
  onDeleted?: () => void;
  /** The detail card has its own hover hint layer; stacking another one above the card covers it. */
  tooltips?: boolean;
  confirmationContainer?: RefObject<HTMLElement | null>;
}) {
  const t = useTranslation().plugins;
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  // A delete that came back with an error: the row stays, and the keyboard has to go back to
  // the button it came from once the button is clickable again.
  const [failed, setFailed] = useState(false);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const placed = place !== null;
  const id = useId();
  const prefix = deletePrefix(session);

  // The confirmation is portaled (the row list scrolls) and placed beside the button, inside the
  // island shape. Re-measured while open so a font-scale or layout change does not push it out.
  useLayoutEffect(() => {
    if (!confirming) { setPlace(null); return; }
    const button = buttonRef.current;
    const panel = panelRef.current;
    if (!button || !panel) return;
    const rect = button.getBoundingClientRect();
    setPlace(pickerPopoverPlacement(
      { top: rect.top, bottom: rect.bottom, right: rect.right },
      { width: panel.offsetWidth, height: panel.offsetHeight },
      islandBounds(button),
      GAP,
      EDGE,
    ));
  }, [confirming]);

  useLayoutEffect(() => {
    if (placed) cancelRef.current?.focus({ preventScroll: true });
  }, [placed]);

  // The button is disabled while the action runs, and a disabled button cannot take the focus.
  // Once the failure is on screen the button is clickable again, so the keyboard goes back to
  // the row it came from instead of falling to the document body.
  useLayoutEffect(() => {
    if (failed && !pending) buttonRef.current?.focus({ preventScroll: true });
  }, [failed, pending]);

  const cancel = () => {
    setConfirming(false);
    buttonRef.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (!confirming) return;
    const outside = (event: PointerEvent | FocusEvent) => {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) setConfirming(false);
    };
    const close = () => setConfirming(false);
    const island = buttonRef.current?.closest(".island");
    const observer = new MutationObserver(() => {
      if (!island?.classList.contains("island--expanded")) setConfirming(false);
    });
    if (island) observer.observe(island, { attributes: true, attributeFilter: ["class"] });
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      cancel();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    document.addEventListener("keydown", key, true);
    window.addEventListener("blur", close);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", close);
    };
  }, [confirming]);

  if (!prefix) return null;
  const run = () => {
    setConfirming(false);
    setPending(true);
    setFailed(false);
    onError(null);
    // The prefix ends at the row's ids, so the action is the prefix's own namespace plus its
    // verb. The host only authorizes an action that starts with a declared prefix, and a
    // prefix always ends at a dot — hence the verb instead of stopping at the task id.
    void runPluginAction(pluginId, `${prefix}remove`)
      .then(() => onDeleted?.())
      .catch((error) => {
        onError(pluginFailureDetail(error, t) ?? String(error));
        // The confirmation just unmounted; the effect above puts the keyboard back on the row
        // once the button is clickable again.
        setFailed(true);
      })
      .finally(() => setPending(false));
  };
  const label = confirming ? t.confirmDeleteTask(session.title) : t.deleteTask(session.title);
  const button = (
    <button
      ref={buttonRef}
      className={`plugin-tasks__delete${confirming ? " plugin-tasks__delete--confirming" : ""}`}
      type="button"
      disabled={pending}
      aria-label={label}
      data-tip={label}
      aria-expanded={confirming}
      aria-controls={confirming ? id : undefined}
      onClick={() => (confirming ? run() : setConfirming(true))}
    >
      {confirming ? <Check size={13} strokeWidth={2.2} aria-hidden="true" /> : <Trash2 size={13} strokeWidth={2.2} aria-hidden="true" />}
    </button>
  );
  return (
    <>
      {tooltips ? <PluginTooltips>{button}</PluginTooltips> : button}
      {confirming && createPortal(
        <div
          ref={panelRef}
          id={id}
          className="plugin-delete-confirm"
          role="group"
          aria-label={t.confirmDeleteTask(session.title)}
          style={{ top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? undefined : "hidden" }}
        >
          <span className="plugin-delete-confirm__hint">{t.confirmDeleteHint}</span>
          <span className="plugin-delete-confirm__actions">
            <button ref={cancelRef} type="button" className="plugin-delete-confirm__cancel" onClick={cancel}>{t.deleteConfirmCancel}</button>
            <button type="button" className="plugin-delete-confirm__ok" disabled={pending} onClick={run}>{t.deleteConfirmAction}</button>
          </span>
        </div>,
        confirmationContainer?.current ?? document.body,
      )}
    </>
  );
}
