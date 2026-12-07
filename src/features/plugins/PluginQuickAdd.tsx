import { useId, useState } from "react";
import { Plus } from "lucide-react";
import { getLocalDateString } from "../../utils/date";
import { useTranslation } from "../../i18n";
import { TodoDatePicker } from "../todos/TodoDatePicker";
import { runPluginAction } from "./api";
import { pluginFailureDetail } from "./errors";
import { PluginQuickAddPriority } from "./PluginQuickAddPriority";
import type { PluginPriority } from "./pluginPriority";
import "../todos/TodoNotebook.css";
import "./PluginQuickAdd.css";

/** Title cap in characters; the plugin enforces the same count, so reject before sending. */
const TITLE_LIMIT = 200;

/** The day segment of a create action for a task the user left undated. */
const UNDATED = "none";

/** The provider's number for each level, as the `p:` segment of a create action. */
const PRIORITY_NUMBERS: Record<PluginPriority, 0 | 1 | 3 | 5> = {
  none: 0,
  low: 1,
  medium: 3,
  high: 5,
};

export type PluginQuickAddTarget = { id: string | null; name: string };

/**
 * One-line quick add for a plugin that published `composer: true`, in the todo page's own form
 * shape. The action carries the chosen day, priority and title; the plugin creates the row and
 * republishes. A fixed day (the calendar's selected date) wins over the picker. A list view starts
 * undated when the plugin accepts the `none` day; an older plugin cannot, so its box still sends
 * today, resolved at submit so a window left open overnight does not add to the previous day.
 */
export function PluginQuickAdd({ pluginId, date, target, placeholder, className = "", disabled = false, explicitMetadata = false, undated = false, allowDate, allowPriority }: {
  pluginId: string;
  date?: string;
  target: PluginQuickAddTarget;
  placeholder: string;
  className?: string;
  /** False while the worker restarts: keep the draft, send nothing until the plugin is back. */
  disabled?: boolean;
  /** The peer supports the v2 handshake and needs both metadata segments explicit. */
  explicitMetadata?: boolean;
  /** The peer announced the undated form: a list view starts with no due date. */
  undated?: boolean;
  allowDate: boolean;
  allowPriority: boolean;
}) {
  const t = useTranslation().plugins;
  const targetId = useId();
  const targetLabel = t.addToList(target.name);
  const [draft, setDraft] = useState("");
  const [chosenDate, setChosenDate] = useState<string | null>(null);
  const [priority, setPriority] = useState<PluginPriority>("none");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const today = getLocalDateString();
  // The calendar hands in its selected day; only the list view picks one here.
  const picksDate = date === undefined && allowDate;
  const busy = adding || disabled;

  const add = async () => {
    const title = draft.trim();
    if (!title || busy) return;
    if ([...title].length > TITLE_LIMIT) {
      setError(t.titleTooLong);
      return;
    }
    const picked = date ?? (picksDate ? chosenDate : null);
    // An undated pick only means "no due date" to a peer that said so; an older one still gets today.
    const day = picked ?? (undated ? UNDATED : getLocalDateString());
    const selectedPriority = allowPriority ? priority : "none";
    const listPrefix = target.id && target.id !== "inbox" ? `list:${target.id}.` : "";
    // An explicit `p:` and `list:` pair keeps a title starting with either prefix unambiguous.
    // Legacy peers still receive the R35 form with the optional `p:` segment.
    const number = PRIORITY_NUMBERS[selectedPriority];
    const legacyPriority = number === 0 ? "" : `p:${number}.`;
    const metadata = explicitMetadata || undated
      ? `p:${number}.list:${target.id ?? "inbox"}.`
      : `${legacyPriority}${listPrefix}`;
    setAdding(true);
    setError(null);
    try {
      await runPluginAction(pluginId, `create.${day}.${metadata}${title}`);
      setDraft("");
      setPriority("none");
      // Every new task starts undated again; an old pick would silently schedule the next one.
      if (undated) setChosenDate(null);
    } catch (actionError) {
      // Keep the draft; an unconfirmed submission needs checking before it is retried.
      setError(pluginFailureDetail(actionError, t) ?? String(actionError));
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className={className || undefined}>
      <p className="plugin-quick-add__target" id={targetId} data-tip={targetLabel}>{targetLabel}</p>
      <form
        className={`todo-form plugin-quick-add__form${picksDate ? " todo-form--dated" : ""}${allowPriority ? " plugin-quick-add__form--priority" : ""}`}
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
        <input
          value={draft}
          placeholder={placeholder}
          aria-label={placeholder}
          aria-describedby={targetId}
          spellCheck={false}
          disabled={busy}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void add();
            }
          }}
        />
        {picksDate && (
          // Fixed like the rows' editors: the plugin page scrolls, and its own overflow would clip
          // the month opened from the calendar's bottom row.
          <TodoDatePicker value={chosenDate} today={today} disabled={busy} onChange={setChosenDate}
            popoverPlacement="fixed" nullLabel={undated ? t.noDate : undefined} exactDate={undated} />
        )}
        {allowPriority && <PluginQuickAddPriority value={priority} disabled={busy} onChange={setPriority} />}
      </form>
      {error && <p className="plugin-quick-add__error" role="alert">{error}</p>}
    </div>
  );
}
