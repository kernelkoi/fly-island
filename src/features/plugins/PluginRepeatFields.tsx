import { useTranslation } from "../../i18n";
import { WEEKDAYS, chooseKind, type RepeatChoice, type RepeatFields } from "./pluginRepeatRule";

const PRESETS: RepeatChoice[] = ["none", "daily", "weekly", "monthly"];

/**
 * The repeat section: "does not repeat" comes first and is the default for a task without a
 * rule, so an empty editor never reads as an already-scheduled daily task. Picking a frequency
 * seeds its weekday / day of month from the task's date; the anchor choice sits inside this
 * section because it only means something while the task repeats.
 */
export function PluginRepeatFields({ repeat, setRepeat, anchor, setAnchor, custom, pending, date }: {
  repeat: RepeatFields;
  setRepeat: (fields: RepeatFields) => void;
  anchor: string;
  setAnchor: (anchor: string) => void;
  custom: string | null;
  pending: boolean;
  date: string | null;
}) {
  const t = useTranslation();
  const choices = custom === null ? PRESETS : [...PRESETS, "custom" as const];
  const label = (choice: RepeatChoice) => choice === "none"
    ? t.plugins.repeatNone
    : choice === "custom" ? t.plugins.repeatCustomKind : t.plugins.repeatKinds[choice];
  const setInterval = (value: number, max: number) => setRepeat({
    ...repeat,
    interval: Math.max(1, Math.min(max, Math.floor(value) || 1)),
  });
  const repeats = repeat.choice === "daily" || repeat.choice === "weekly" || repeat.choice === "monthly";
  return (
    <>
      <div className="plugin-schedule-edit__kinds" role="radiogroup" aria-label={t.plugins.repeatKind}>
        {choices.map((choice) => (
          <button
            key={choice}
            type="button"
            role="radio"
            aria-checked={repeat.choice === choice}
            data-repeat-kind={choice}
            className="plugin-schedule-edit__kind"
            disabled={pending}
            onClick={() => setRepeat(chooseKind(repeat, choice, date))}
          >
            {label(choice)}
          </button>
        ))}
      </div>
      {repeat.choice === "daily" && (
        <label className="plugin-schedule-edit__row">
          <span>{t.plugins.repeatEvery}</span>
          <input type="number" min={1} max={365} value={repeat.interval} disabled={pending}
            onChange={(event) => setInterval(Number(event.target.value), 365)} />
          <span>{t.plugins.repeatDays}</span>
        </label>
      )}
      {repeat.choice === "weekly" && (
        <>
          <label className="plugin-schedule-edit__row">
            <span>{t.plugins.repeatEvery}</span>
            <input type="number" min={1} max={52} value={repeat.interval} disabled={pending}
              onChange={(event) => setInterval(Number(event.target.value), 52)} />
            <span>{t.plugins.repeatWeeks}</span>
          </label>
          <div className="plugin-schedule-edit__days" role="group" aria-label={t.plugins.repeatWeekdayGroup}>
            {WEEKDAYS.map((weekday) => (
              <button
                key={weekday}
                type="button"
                className="plugin-schedule-edit__day"
                aria-pressed={repeat.days.includes(weekday)}
                disabled={pending}
                onClick={() => setRepeat({
                  ...repeat,
                  days: repeat.days.includes(weekday)
                    ? repeat.days.filter((picked) => picked !== weekday)
                    : [...repeat.days, weekday],
                })}
              >
                {t.plugins.repeatWeekdays[weekday]}
              </button>
            ))}
          </div>
        </>
      )}
      {repeat.choice === "monthly" && (
        <label className="plugin-schedule-edit__row">
          <span>{t.plugins.repeatMonthDay}</span>
          <input type="number" min={1} max={31} value={repeat.day} disabled={pending}
            onChange={(event) => setRepeat({
              ...repeat,
              day: Math.max(1, Math.min(31, Math.floor(Number(event.target.value)) || 1)),
            })} />
        </label>
      )}
      {/* A rule the presets cannot spell (ERULE, YEARLY, …) shows its raw text so the user can
          see the editor is not describing the current rule before saving over it. */}
      {repeat.choice === "custom" && custom !== null && (
        <p className="plugin-schedule-edit__custom" title={custom}>{t.plugins.repeatCustom}</p>
      )}
      {repeats && (
        <>
          <div className="plugin-schedule-edit__kinds" role="radiogroup" aria-label={t.plugins.repeatAnchor}>
            {(["0", "1"] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={anchor === option}
                data-anchor={option}
                className="plugin-schedule-edit__kind"
                disabled={pending}
                onClick={() => setAnchor(option)}
              >
                {option === "0" ? t.plugins.repeatAnchorDue : t.plugins.repeatAnchorDone}
              </button>
            ))}
          </div>
          <p className="plugin-schedule-edit__note">{t.plugins.repeatAnchorHint}</p>
        </>
      )}
      {repeatNeedsDay(repeat) && <p className="plugin-schedule-edit__note" role="status">{t.plugins.repeatNeedsDay}</p>}
    </>
  );
}

function repeatNeedsDay(repeat: RepeatFields) {
  return repeat.choice === "weekly" && repeat.days.length === 0;
}
