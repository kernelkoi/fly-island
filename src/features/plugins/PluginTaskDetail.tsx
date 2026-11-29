import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, X } from "lucide-react";
import { useTranslation } from "../../i18n";
import { holdIslandPicker } from "../../lib/islandPicker";
import { runPluginAction, type PluginSession } from "./api";
import { pluginFailureDetail } from "./errors";
import { detailBody, isChecklistDetail, parseTaskDetail, type PluginTaskDetail } from "./pluginDetailPayload";
import "./PluginTaskDetail.css";

/** The namespace a row declared for its detail popup; the fetch id is `<prefix>fetch`. */
export function detailPrefix(session: PluginSession) {
  return session.actionPrefixes?.find((prefix) => prefix === `detail.${session.id.replace(":", ".")}.`);
}

/**
 * One task's detail popup, opened by clicking the row's text. Opening sends the row's
 * `detail.fetch` action and the plugin answers with the provider's own one-task GET, so the
 * popup always shows what the provider holds now — not a copy from the last poll.
 *
 * The card closes on Escape, the close button, or the island collapsing, like the page's other
 * floating panels. It does not close on a click outside: a stray click must not throw away what
 * the user opened this popup to read.
 */
export function PluginTaskDetail({ pluginId, session, onClose }: {
  pluginId: string;
  session: PluginSession;
  onClose: () => void;
}) {
  const t = useTranslation().plugins;
  const [detail, setDetail] = useState<PluginTaskDetail | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const prefix = detailPrefix(session);

  useEffect(() => {
    if (!prefix) { setFailed(t.detailUnavailable); return; }
    let alive = true;
    runPluginAction(pluginId, `${prefix}fetch`)
      .then((payload) => {
        if (!alive) return;
        const parsed = parseTaskDetail(payload);
        if (parsed) setDetail(parsed); else setFailed(t.detailUnavailable);
      })
      .catch((error) => {
        if (alive) setFailed(pluginFailureDetail(error, t) ?? t.detailUnavailable);
      });
    return () => { alive = false; };
    // The popup is built for one open task; a mount means one fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pluginId, session.id]);

  // Keep the island open while the popup is, like the page's other floating panels.
  useLayoutEffect(() => holdIslandPicker(), []);
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    // The card is portaled to the document body, so it must find the island from the document.
    const island = document.querySelector(".island");
    const observer = new MutationObserver(() => {
      if (!island?.classList.contains("island--expanded")) onClose();
    });
    if (island) observer.observe(island, { attributes: true, attributeFilter: ["class"] });
    const blur = () => onClose();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("blur", blur);
    document.addEventListener("keydown", key, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("blur", blur);
      document.removeEventListener("keydown", key, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const items = detail ? detail.items : [];
  return createPortal(
    <div className="plugin-detail-overlay" ref={cardRef}>
      <div className="plugin-detail" role="dialog" aria-modal="true" aria-label={t.detailTitle} aria-describedby={id}>
        <div className="plugin-detail__head">
          <span className="plugin-detail__title">{session.title}</span>
          <button ref={closeRef} className="plugin-detail__close" type="button" aria-label={t.detailClose} onClick={onClose}>
            <X size={14} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
        {failed ? (
          <p className="plugin-detail__failed" role="alert">{failed}</p>
        ) : !detail ? (
          <p className="plugin-detail__loading" role="status">{t.detailLoading}</p>
        ) : (
          <div className="plugin-detail__body" id={id}>
            {/* Whitespace preserved: the provider's body is plain text with newlines. */}
            {detailBody(detail) && <p className="plugin-detail__text">{detailBody(detail)}</p>}
            {isChecklistDetail(detail) && items.length > 0 && (
              <ul className="plugin-detail__items" aria-label={t.checklistItems}>
                {items.map((item) => (
                  <li key={item.id || item.title} className="plugin-detail__item" aria-label={item.title}>
                    <span className="plugin-detail__item-check" aria-hidden="true">
                      {item.status === 1 && <Check size={12} strokeWidth={2.5} />}
                    </span>
                    <span className={`plugin-detail__item-title${item.status === 1 ? " plugin-detail__item-title--done" : ""}`}>{item.title}</span>
                  </li>
                ))}
              </ul>
            )}
            {!detailBody(detail) && (!isChecklistDetail(detail) || items.length === 0) && (
              <p className="plugin-detail__empty" role="status">{t.detailEmpty}</p>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
