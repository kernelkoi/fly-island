import { useId, useState } from "react";
import { createPortal } from "react-dom";
import { Repeat } from "lucide-react";
import { useTranslation } from "../../i18n";
import { runPluginAction, type PluginSession } from "./api";
import { pluginFailureDetail } from "./errors";
import { usePopover } from "./usePluginPopover";
import "./PluginRepeatEditor.css";

/** The namespace a row declared for its repeat editor. The page is generic, so the editor only
 *  appears for a row that published one; the plugin still validates the rule. */
function repeatPrefix(session: PluginSession) {
  return session.actionPrefixes?.find((prefix) => prefix === `repeat.${session.id.replace(":", ".")}.`);
}

const WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;
type Weekday = (typeof WEEKDAYS)[number];
type RuleKind = "daily" | "weekly" | "monthly";

/** What the current rule maps onto: one of the common presets, or a rule the editor cannot
 *  edit (still shown raw, with clearing available). `null` means the task does not repeat. */
function parseRule(rule: string | null | undefined): { kind: RuleKind | null; interval: number; day: number; days: Weekday[]; custom: string | null } {
  const blank = { kind: null, interval: 1, day: 1, days: ["MO"] as Weekday[], custom: null };
  if (!rule) return blank;
  if (!rule.startsWith("RRULE:")) return { ...blank, custom: rule };
  const parts = new Map(rule.slice("RRULE:".length).split(";").map((part) => part.split("=", 2) as [string, string]));
  const interval = Math.max(1, Number(parts.get("INTERVAL")) || 1);
  switch (parts.get("FREQ")) {
    case "DAILY":
      return { ...blank, kind: "daily", interval };
    case "WEEKLY": {
      const days = WEEKDAYS.filter((day) => (parts.get("BYDAY") ?? "").split(",").includes(day));
      return days.length ? { ...blank, kind: "weekly", interval, days } : { ...blank, custom: rule };
    }
    case "MONTHLY": {
      const day = Number(parts.get("BYMONTHDAY"));
      return day >= 1 && day <= 31 ? { ...blank, kind: "monthly", day, interval } : { ...blank, custom: rule };
    }
    default:
      return { ...blank, custom: rule };
  }
}

/** Builds the provider's rule string from the editor's fields; `null` when the fields do not
 *  add up to a rule yet (no weekday picked). */
function buildRule(kind: RuleKind, interval: number, day: number, days: Weekday[]): string | null {
  if (interval < 1) return null;
  if (kind === "daily") return `RRULE:FREQ=DAILY${interval > 1 ? `;INTERVAL=${interval}` : ""}`;
  if (kind === "weekly") {
    if (!days.length) return null;
    const byday = WEEKDAYS.filter((day) => days.includes(day)).join(",");
    return `RRULE:FREQ=WEEKLY${interval > 1 ? `;INTERVAL=${interval}` : ""};BYDAY=${byday}`;
  }
  return day >= 1 && day <= 31 ? `RRULE:FREQ=MONTHLY${interval > 1 ? `;INTERVAL=${interval}` : ""};BYMONTHDAY=${day}` : null;
}

/**
 * Sets or clears an existing task's recurrence rule out of the common presets — every N days,
 * a weekly pattern, a monthly day — plus what the repetition counts from (its due date or the
 * completion time). Rules the presets cannot describe, provider "custom date" rules included,
 * show raw and read-only: the plugin only writes back what the editor can spell. The action is
 * `<prefix><0|1|2>:<RRULE>`, or `<prefix>clear`.
 */
export function PluginRepeatEditor({ pluginId, session, onPendingChange, onError }: {
  pluginId: string;
  session: PluginSession;
  onPendingChange: (pending: boolean) => void;
  onError: (error: string | null) => void;
}) {
  const t = useTranslation().plugins;
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [kind, setKind] = useState<RuleKind>("daily");
  const [interval, setInterval] = useState(1);
  const [day, setDay] = useState(1);
  const [days, setDays] = useState<Weekday[]>(["MO"]);
  const [anchor, setAnchor] = useState<"0" | "1">("0");
  const { buttonRef, popoverRef, place } = usePopover(open, () => setOpen(false));
  const id = useId();
  const prefix = repeatPrefix(session);

  // Seeded from the row each time the popover opens, so an edit abandoned mid-way is not
  // remembered for the next task the user opens this editor on.
  const openEditor = () => {
    setKind(current.kind ?? "daily");
    setInterval(current.interval);
    setDay(current.day);
    setDays(current.days);
    setAnchor(session.repeatFrom === "1" ? "1" : "0");
    setOpen(true);
  };

  const send = async (actionTail: string) => {
    if (!prefix || pending) return;
    setPending(true);
    onPendingChange(true);
    onError(null);
    try {
      await runPluginAction(pluginId, `${prefix}${actionTail}`);
      setOpen(false);
    } catch (error) {
      onError(pluginFailureDetail(error, t) ?? String(error));
    } finally {
      setPending(false);
      onPendingChange(false);
    }
  };

  if (!prefix) return null;
  const current = parseRule(session.repeatRule);
  const rule = buildRule(kind, interval, day, days);
  return (
    <span className="plugin-repeat-edit">
      <button
        ref={buttonRef}
        className="plugin-repeat-edit__button"
        type="button"
        aria-label={t.setRepeat(session.title)}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={pending}
        onClick={() => (open ? setOpen(false) : openEditor())}
      >
        <Repeat size={13} strokeWidth={2.2} aria-hidden="true" />
      </button>
      {open && createPortal(
        <div
          ref={popoverRef}
          id={id}
          className="plugin-repeat-edit__popover"
          role="group"
          aria-label={t.repeatTitle}
          style={{ top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? undefined : "hidden" }}
        >
          <div className="plugin-repeat-edit__kinds" role="radiogroup" aria-label={t.repeatKind}>
            {(["daily", "weekly", "monthly"] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={kind === option}
                className="plugin-repeat-edit__kind"
                disabled={pending}
                onClick={() => setKind(option)}
              >
                {t.repeatKinds[option]}
              </button>
            ))}
          </div>
          {kind === "daily" && (
            <label className="plugin-repeat-edit__row">
              <span>{t.repeatEvery}</span>
              <input type="number" min={1} max={365} value={interval} disabled={pending}
                onChange={(event) => setInterval(Math.max(1, Math.floor(Number(event.target.value)) || 1))} />
              <span>{t.repeatDays}</span>
            </label>
          )}
          {kind === "weekly" && (
            <>
              <label className="plugin-repeat-edit__row">
                <span>{t.repeatEvery}</span>
                <input type="number" min={1} max={52} value={interval} disabled={pending}
                  onChange={(event) => setInterval(Math.max(1, Math.floor(Number(event.target.value)) || 1))} />
                <span>{t.repeatWeeks}</span>
              </label>
              <div className="plugin-repeat-edit__days" role="group" aria-label={t.repeatWeekdayGroup}>
                {WEEKDAYS.map((weekday) => (
                  <button
                    key={weekday}
                    type="button"
                    className="plugin-repeat-edit__day"
                    aria-pressed={days.includes(weekday)}
                    disabled={pending}
                    onClick={() => setDays(days.includes(weekday) ? days.filter((picked) => picked !== weekday) : [...days, weekday])}
                  >
                    {t.repeatWeekdays[weekday]}
                  </button>
                ))}
              </div>
            </>
          )}
          {kind === "monthly" && (
            <label className="plugin-repeat-edit__row">
              <span>{t.repeatMonthDay}</span>
              <input type="number" min={1} max={31} value={day} disabled={pending}
                onChange={(event) => setDay(Math.max(1, Math.min(31, Math.floor(Number(event.target.value)) || 1)))} />
            </label>
          )}
          <div className="plugin-repeat-edit__kinds" role="radiogroup" aria-label={t.repeatAnchor}>
            {(["0", "1"] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={anchor === option}
                className="plugin-repeat-edit__kind"
                disabled={pending}
                onClick={() => setAnchor(option)}
              >
                {option === "0" ? t.repeatAnchorDue : t.repeatAnchorDone}
              </button>
            ))}
          </div>
          {/* A rule the presets cannot spell (ERULE, YEARLY, …) shows its raw text so the user
              can see the editor is not describing the current rule before saving over it. */}
          {current.custom !== null && (
            <p className="plugin-repeat-edit__custom" title={current.custom ?? undefined}>{t.repeatCustom}</p>
          )}
          <div className="plugin-repeat-edit__actions">
            {session.repeatRule && (
              <button type="button" className="plugin-repeat-edit__clear" disabled={pending}
                onClick={() => { void send("clear"); }}>
                {t.repeatClear}
              </button>
            )}
            <button type="button" className="plugin-repeat-edit__save" disabled={pending || !rule}
              onClick={() => { if (rule) void send(`${anchor}:${rule}`); }}>
              {t.repeatSave}
            </button>
          </div>
        </div>,
        document.body,
      )}
    </span>
  );
}
