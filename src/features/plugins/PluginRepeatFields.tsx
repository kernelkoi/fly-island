import { useTranslation } from "../../i18n";
import { WEEKDAYS, type RepeatFields } from "./pluginRepeatRule";

export function PluginRepeatFields({ repeat, setRepeat, anchor, setAnchor, custom, pending }: {
  repeat: RepeatFields;
  setRepeat: (fields: RepeatFields) => void;
  anchor: string;
  setAnchor: (anchor: string) => void;
  custom: string | null;
  pending: boolean;
}) {
  const t = useTranslation();
  return (
    <>
      <div className="plugin-schedule-edit__kinds" role="radiogroup" aria-label={t.plugins.repeatKind}>
        {(["daily", "weekly", "monthly"] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={repeat.kind === option}
            className="plugin-schedule-edit__kind"
            disabled={pending}
            onClick={() => setRepeat({ ...repeat, kind: option })}
          >
            {t.plugins.repeatKinds[option]}
          </button>
        ))}
      </div>
      {repeat.kind === "daily" && (
        <label className="plugin-schedule-edit__row">
          <span>{t.plugins.repeatEvery}</span>
          <input type="number" min={1} max={365} value={repeat.interval} disabled={pending}
            onChange={(event) => {
              setRepeat({ ...repeat, interval: Math.max(1, Math.floor(Number(event.target.value)) || 1) });
            }} />
          <span>{t.plugins.repeatDays}</span>
        </label>
      )}
      {repeat.kind === "weekly" && (
        <>
          <label className="plugin-schedule-edit__row">
            <span>{t.plugins.repeatEvery}</span>
            <input type="number" min={1} max={52} value={repeat.interval} disabled={pending}
              onChange={(event) => {
                setRepeat({ ...repeat, interval: Math.max(1, Math.floor(Number(event.target.value)) || 1) });
              }} />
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
                onClick={() => {
                  setRepeat({
                    ...repeat,
                    days: repeat.days.includes(weekday)
                      ? repeat.days.filter((picked) => picked !== weekday)
                      : [...repeat.days, weekday],
                  });
                }}
              >
                {t.plugins.repeatWeekdays[weekday]}
              </button>
            ))}
          </div>
        </>
      )}
      {repeat.kind === "monthly" && (
        <label className="plugin-schedule-edit__row">
          <span>{t.plugins.repeatMonthDay}</span>
          <input type="number" min={1} max={31} value={repeat.day} disabled={pending}
            onChange={(event) => {
              setRepeat({ ...repeat, day: Math.max(1, Math.min(31, Math.floor(Number(event.target.value)) || 1)) });
            }} />
        </label>
      )}
      <div className="plugin-schedule-edit__kinds" role="radiogroup" aria-label={t.plugins.repeatAnchor}>
        {(["0", "1"] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={anchor === option}
            className="plugin-schedule-edit__kind"
            disabled={pending}
            onClick={() => setAnchor(option)}
          >
            {option === "0" ? t.plugins.repeatAnchorDue : t.plugins.repeatAnchorDone}
          </button>
        ))}
      </div>
      {/* A rule the presets cannot spell (ERULE, YEARLY, …) shows its raw text so the user
          can see the editor is not describing the current rule before saving over it. */}
      {custom !== null && (
        <p className="plugin-schedule-edit__custom" title={custom}>{t.plugins.repeatCustom}</p>
      )}
    </>
  );
}
