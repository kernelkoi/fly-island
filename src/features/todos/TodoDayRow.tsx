import type { ReactNode } from "react";
import { Check } from "lucide-react";
import "./TodoDayRow.css";

/** One todo on the selected calendar day, with its completion mark and contextual action. */
export function TodoDayRow({
  title,
  completed,
  scheduled = false,
  action,
  toggle,
  onTitleClick,
  beforeTitle,
  error,
}: {
  title: string;
  completed: boolean;
  /** Planned for a later day; drawn in the scheduled colour. */
  scheduled?: boolean;
  action?: ReactNode;
  /** Makes the mark itself the checkbox, for calendars whose rows are checked in place. */
  toggle?: { label: string; pending?: boolean; onClick: () => void };
  /** Makes the title a button that opens the row's own page (a detail popup); plain text without it. */
  onTitleClick?: { label: string; onClick: (opener: HTMLButtonElement) => void };
  /** A short badge before the title, e.g. a plugin task's importance. */
  beforeTitle?: ReactNode;
  /** Why the row's last write failed, under the title; the row itself stays where it is. */
  error?: string | null;
}) {
  const className = ["todo-day-row", completed ? "todo-day-row--done" : "", scheduled ? "todo-day-row--scheduled" : ""]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={className} role="listitem">
      {toggle ? (
        <button
          className="todo-day-row__check"
          type="button"
          aria-pressed={completed}
          aria-label={toggle.label}
          disabled={toggle.pending}
          onClick={toggle.onClick}
        >
          {completed && <Check size={10} strokeWidth={3} aria-hidden="true" />}
        </button>
      ) : (
        <span className="todo-day-row__mark" aria-hidden="true">
          {completed && <Check size={10} strokeWidth={3} />}
        </span>
      )}
      {onTitleClick ? (
        <button className="todo-day-row__title todo-day-row__title--button" type="button" aria-label={onTitleClick.label} onClick={(event) => onTitleClick.onClick(event.currentTarget)}>
          {beforeTitle}{title}
        </button>
      ) : (
        <span className="todo-day-row__title">{beforeTitle}{title}</span>
      )}
      {action && <span className="todo-day-row__action">{action}</span>}
      {error && <span className="todo-day-row__error" role="alert">{error}</span>}
    </div>
  );
}
