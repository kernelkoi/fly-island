import { useId, useState } from "react";
import { Plus } from "lucide-react";
import { getLocalDateString } from "../../utils/date";
import { useTranslation } from "../../i18n";
import { TodoDatePicker } from "../todos/TodoDatePicker";
import { runPluginAction } from "./api";
import { pluginFailureDetail } from "./errors";
import { PLUGIN_PRIORITY_FILTERS, type PluginPriority } from "./pluginPriority";
import "../todos/TodoNotebook.css";
import "./PluginQuickAdd.css";

/** Title cap in characters; the plugin enforces the same count, so reject before sending. */
const TITLE_LIMIT = 200;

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
 * republishes. A fixed day (the calendar's selected date) wins over the picker, and without
 * either the day is resolved at submit, so a window left open overnight does not add to the
 * previous day.
 */
export function PluginQuickAdd({ pluginId, date, target, placeholder, className = "", disabled = false }: {
  pluginId: string;
  date?: string;
  target: PluginQuickAddTarget;
  placeholder: string;
  className?: string;
  /** False while the worker restarts: keep the draft, send nothing until the plugin is back. */
  disabled?: boolean;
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
  const picksDate = date === undefined;
  const busy = adding || disabled;

  const add = async () => {
    const title = draft.trim();
    if (!title || busy) return;
    if ([...title].length > TITLE_LIMIT) {
      setError(t.titleTooLong);
      return;
    }
    const day = date ?? chosenDate ?? today;
    // `list:<id>` names the target list; the plain form stays the plugin's default inbox.
    const listPrefix = target.id && target.id !== "inbox" ? `list:${target.id}.` : "";
    // `p:<0|1|3|5>` rides between the day and the list; "none" is the form's default and the
    // plugin's own zero, so an unpicked level sends the segment too — one format, one meaning.
    const priorityPrefix = priority === "none" ? "" : `p:${PRIORITY_NUMBERS[priority]}.`;
    setAdding(true);
    setError(null);
    try {
      await runPluginAction(pluginId, `create.${day}.${priorityPrefix}${listPrefix}${title}`);
      setDraft("");
      setPriority("none");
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
        className={`todo-form${picksDate ? " todo-form--dated" : ""}`}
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
          <TodoDatePicker value={chosenDate} today={today} disabled={busy} onChange={setChosenDate} popoverPlacement="fixed" />
        )}
        <div className="plugin-quick-add__priority" role="group" aria-label={t.pickPriority}>
          {PLUGIN_PRIORITY_FILTERS.map((level) => {
            const active = priority === level;
            return (
              <button
                key={level}
                className={`plugin-tasks__date${active ? " plugin-tasks__date--active" : ""}`}
                type="button"
                aria-pressed={active}
                disabled={busy}
                onClick={() => setPriority(level)}
              >
                {t.priorities[level]}
              </button>
            );
          })}
        </div>
      </form>
      {error && <p className="plugin-quick-add__error" role="alert">{error}</p>}
    </div>
  );
}
