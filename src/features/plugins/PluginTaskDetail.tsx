import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Pencil, X } from "lucide-react";
import { useTranslation } from "../../i18n";
import { holdIslandPicker } from "../../lib/islandPicker";
import { runPluginAction, type PluginSession } from "./api";
import { pluginFailureDetail } from "./errors";
import { detailBody, isChecklistDetail, parseTaskDetail, type PluginTaskDetail } from "./pluginDetailPayload";
import { PluginDeleteButton } from "./PluginDeleteButton";
import { PluginTooltips } from "./PluginTooltips";
import "./PluginTaskDetail.css";

/** The namespaces a row declared for its detail popup; a fetch is `<prefix>fetch`, a save is
 *  `<savePrefix><new body>`. Only rows that declared a save namespace show an editor. */
export function detailPrefix(session: PluginSession) {
  return session.actionPrefixes?.find((prefix) => prefix === `detail.${session.id.replace(":", ".")}.`);
}
function savePrefixOf(session: PluginSession) {
  return session.actionPrefixes?.find((prefix) => prefix === `save.${session.id.replace(":", ".")}.`);
}
/** Rows that declared the tenth namespace get a title editor; the new title is the action's tail. */
function renamePrefixOf(session: PluginSession) {
  return session.actionPrefixes?.find((prefix) => prefix === `name.${session.id.replace(":", ".")}.`);
}

/** The body cap, matching the dida365 plugin's `BODY_MAX_CHARS`; the textarea stops at it. */
const BODY_MAX_CHARS = 20_000;

/**
 * One task's detail popup, opened by clicking the row's text. Opening sends the row's
 * `detail.fetch` action and the plugin answers with the provider's own one-task GET, so the
 * popup always shows what the provider holds now — not a copy from the last poll.
 *
 * A row that also declared a `save.` namespace edits its body here: the plugin writes the right
 * field back (content, or desc for a checklist task) and republishes, so the row's sort position
 * follows. A failed save keeps the text for a retry, like every other write on this page.
 *
 * The card closes on Escape, the close button, a click outside it, or the island collapsing,
 * like the page's other floating panels. In the editor, Enter saves and closes (Shift+Enter
 * keeps a newline; an IME-composing Enter never saves). Opening a task again answers from the
 * plugin's cache when the task is unchanged, so a reopen does not wait on the provider.
 */
export function PluginTaskDetail({ pluginId, session, allowEdit, allowDelete, onClose }: {
  pluginId: string;
  session: PluginSession;
  allowEdit: boolean;
  allowDelete: boolean;
  onClose: () => void;
}) {
  const t = useTranslation().plugins;
  const [detail, setDetail] = useState<PluginTaskDetail | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renameSaved, setRenameSaved] = useState(false);
  const [renameSaving, setRenameSaving] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const prefix = detailPrefix(session);
  const savePrefix = allowEdit ? savePrefixOf(session) : undefined;
  const renamePrefix = allowEdit ? renamePrefixOf(session) : undefined;

  useEffect(() => {
    if (!prefix) { setFailed(t.detailUnavailable); return; }
    let alive = true;
    runPluginAction(pluginId, `${prefix}fetch`)
      .then((payload) => {
        if (!alive) return;
        const parsed = parseTaskDetail(payload);
        if (parsed) {
          setDetail(parsed);
          setDraft(detailBody(parsed));
        } else {
          setFailed(t.detailUnavailable);
        }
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
    // A pointerdown or focus landing outside the card hides the popup, like the page's other
    // floating panels. The overlay lets clicks through, so the underlying row still acts on it.
    const outside = (event: PointerEvent | FocusEvent) => {
      if (!cardRef.current?.contains(event.target as Node)) onClose();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !cardRef.current?.querySelector(".plugin-delete-confirm")) {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("blur", blur);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    document.addEventListener("keydown", key, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("blur", blur);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      document.removeEventListener("keydown", key, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Resolves true only when the write reached the plugin; the popup's fate follows it.
  const save = async (): Promise<boolean> => {
    if (!savePrefix || !detail || saving) return false;
    setSaving(true);
    setSaveError(null);
    try {
      // An empty body clears the provider's text; the plugin picks content or desc by the task's
      // own kind, so the id carries nothing but the new body.
      await runPluginAction(pluginId, `${savePrefix}${draft}`);
      const field = isChecklistDetail(detail) ? "desc" : "content";
      setDetail({ ...detail, [field]: draft });
      setSaved(true);
      return true;
    } catch (error) {
      setSaveError(pluginFailureDetail(error, t) ?? t.detailUnavailable);
      return false;
    } finally {
      setSaving(false);
    }
  };

  // Resolves true only when the write reached the plugin; on success the row republishes
  // with its new name, so the popup closes and the island already shows it.
  const rename = async (): Promise<boolean> => {
    if (!renamePrefix || renameSaving) return false;
    const title = renameDraft.trim();
    if (!title) { setRenameError(t.renameEmpty); return false; }
    setRenameSaving(true);
    setRenameError(null);
    try {
      await runPluginAction(pluginId, `${renamePrefix}${title}`);
      setRenameSaved(true);
      return true;
    } catch (error) {
      setRenameError(pluginFailureDetail(error, t) ?? t.renameFailed);
      return false;
    } finally {
      setRenameSaving(false);
    }
  };

  const body = detail ? detailBody(detail) : "";
  const items = detail ? detail.items : [];
  const dirty = savePrefix !== undefined && draft !== body;
  return createPortal(
    <div className="plugin-detail-overlay" ref={cardRef} role="dialog" aria-modal="true" aria-label={t.detailTitle} aria-describedby={id}>
      <div className="plugin-detail">
        <div className="plugin-detail__head">
          {renaming && renamePrefix ? (
            <input
              className="plugin-detail__rename"
              value={renameDraft}
              maxLength={200}
              aria-label={t.renameTask}
              autoFocus
              onChange={(event) => {
                setRenameDraft(event.target.value);
                setRenameSaved(false);
                setRenameError(null);
              }}
              onKeyDown={(event) => {
                // Enter saves, Escape cancels; the IME's own Enter never acts on the text.
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Enter") {
                  event.preventDefault();
                  void rename().then((ok) => { if (ok) onClose(); });
                } else if (event.key === "Escape") {
                  event.stopPropagation();
                  setRenaming(false);
                  setRenameDraft(session.title);
                  setRenameError(null);
                  setRenameSaved(false);
                }
              }}
            />
          ) : (
            <>
              <span className="plugin-detail__title">{session.title}</span>
              {renamePrefix && (
                <PluginTooltips>
                  <button
                    className="plugin-detail__rename-btn"
                    type="button"
                    aria-label={t.renameTask}
                    data-tip={t.renameTask}
                    onClick={() => {
                      setRenameDraft(session.title);
                      setRenaming(true);
                      setRenameError(null);
                      setRenameSaved(false);
                    }}
                  >
                    <Pencil size={13} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                </PluginTooltips>
              )}
            </>
          )}
          {/* Deleting from the detail is the clearer door: the user is looking at the task itself.
              A confirmed delete republishes and the row is gone, so the popup closes with it. */}
          {allowDelete && <PluginDeleteButton pluginId={pluginId} session={session} onError={setDeleteError} onDeleted={onClose} tooltips={false} confirmationContainer={cardRef} />}
          <PluginTooltips>
            <button ref={closeRef} className="plugin-detail__close" type="button" aria-label={t.detailClose} data-tip={t.detailClose} onClick={onClose}>
              <X size={14} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </PluginTooltips>
        </div>
        {deleteError && <p className="plugin-detail__failed" role="alert">{deleteError}</p>}
        {renameError && <p className="plugin-detail__failed" role="alert">{renameError}</p>}
        {failed ? (
          <p className="plugin-detail__failed" role="alert">{failed}</p>
        ) : !detail ? (
          <p className="plugin-detail__loading" role="status">{t.detailLoading}</p>
        ) : (
          <div className="plugin-detail__body" id={id}>
            {savePrefix ? (
              <textarea
                className="plugin-detail__input"
                value={draft}
                maxLength={BODY_MAX_CHARS}
                aria-label={t.editDetail(session.title)}
                onChange={(event) => {
                  setDraft(event.target.value);
                  setSaved(false);
                }}
                onKeyDown={(event) => {
                  // Enter saves and closes; Shift+Enter keeps a newline. The IME's own Enter
                  // picks a candidate, so composing keys never save.
                  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  if (!dirty) { onClose(); return; }
                  void save().then((saved) => { if (saved) onClose(); });
                }}
              />
            ) : (
              // Whitespace preserved: the provider's body is plain text with newlines.
              body && <p className="plugin-detail__text">{body}</p>
            )}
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
            {!savePrefix && !body && (!isChecklistDetail(detail) || items.length === 0) && (
              <p className="plugin-detail__empty" role="status">{t.detailEmpty}</p>
            )}
            {renaming && renamePrefix && (
              <div className="plugin-detail__foot">
                <button className="plugin-detail__save" type="button" disabled={renameSaving} onClick={() => { void rename(); }}>
                  {renameSaving ? t.detailSaving : t.saveDetail}
                </button>
                <button
                  className="plugin-detail__cancel"
                  type="button"
                  disabled={renameSaving}
                  onClick={() => {
                    setRenaming(false);
                    setRenameDraft(session.title);
                    setRenameError(null);
                    setRenameSaved(false);
                  }}
                >
                  {t.cancelDetailEdit}
                </button>
                {renameSaved && <span className="plugin-detail__saved" role="status">{t.renameSaved}</span>}
              </div>
            )}
            {savePrefix && (
              <div className="plugin-detail__foot">
                <button className="plugin-detail__save" type="button" disabled={!dirty || saving} onClick={() => { void save(); }}>
                  {saving ? t.detailSaving : t.saveDetail}
                </button>
                <button
                  className="plugin-detail__cancel"
                  type="button"
                  disabled={!dirty || saving}
                  onClick={() => {
                    setDraft(body);
                    setSaveError(null);
                    setSaved(false);
                  }}
                >
                  {t.cancelDetailEdit}
                </button>
                {saved && <span className="plugin-detail__saved" role="status">{t.detailSaved}</span>}
              </div>
            )}
            {saveError && <p className="plugin-detail__failed" role="alert">{saveError}</p>}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
