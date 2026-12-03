"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import {
  addCalendarEntry,
  deleteCalendarEntry,
  setCalendarEntryStatus,
  type CalendarActionResult,
} from "@/app/all-hands/calendar-actions";
import { entryLabel, WHOLE_OFFICE, type CalendarEntry } from "@/lib/all-hands/calendar";
import styles from "@/app/all-hands/all-hands.module.css";

const SOURCE_NOTE: Record<CalendarEntry["source"], string | null> = {
  manual: null,
  payroll: "from Time & Payroll",
  outlook: "from Outlook",
};

/** One calendar line, e.g. "AEE · WFH (tentative)". Manual entries can be confirmed or removed. */
export function CalendarEntryLine({
  entry,
  withDates = false,
  readOnly = false,
}: {
  entry: CalendarEntry;
  withDates?: boolean;
  /** Snapshot view: no Confirm / remove buttons. */
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<CalendarActionResult>) =>
    startTransition(async () => {
      const result = await action().catch(
        () => ({ ok: false, message: "Couldn't save." }) as const,
      );
      if (result.ok) {
        setError(null);
        router.refresh();
      } else setError(result.message);
    });
  const source = SOURCE_NOTE[entry.source];
  const note = entry.source === "manual" ? entry.note : (entry.note ?? source);
  return (
    <span className={styles.calendarEntry} data-pending={pending}>
      <span>{entryLabel(entry, withDates)}</span>
      {note ? <small> · {note}</small> : null}
      {entry.source === "manual" && !readOnly ? (
        <span className={styles.entryTools}>
          {entry.status === "TENTATIVE" ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => setCalendarEntryStatus(entry.id, "CONFIRMED"))}
            >
              Confirm
            </button>
          ) : null}
          <button
            type="button"
            disabled={pending}
            aria-label={`Remove ${entryLabel(entry, true)}`}
            onClick={() => run(() => deleteCalendarEntry(entry.id))}
          >
            ×
          </button>
        </span>
      ) : null}
      {error ? <small role="alert"> {error}</small> : null}
    </span>
  );
}

/** Quick-add: category, people, dates, status, then Enter. */
export function CalendarQuickAdd({
  categories,
  team,
  defaultDate,
}: {
  categories: string[];
  team: Array<{ id: string; name: string; label: string }>;
  defaultDate: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [category, setCategory] = useState(categories[0] ?? "Other");
  const [people, setPeople] = useState<string[]>([]);
  const [startDate, setStartDate] = useState(defaultDate);
  const [endDate, setEndDate] = useState(defaultDate);
  const [halfDay, setHalfDay] = useState<"" | "AM" | "PM">("");
  const [status, setStatus] = useState<"CONFIRMED" | "TENTATIVE">("CONFIRMED");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const singleDay = startDate === endDate;
  const toggle = (id: string) =>
    setPeople((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  const chosen = people.map((id) =>
    id === WHOLE_OFFICE ? WHOLE_OFFICE : (team.find((member) => member.id === id)?.label ?? "?"),
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!people.length) {
      setMessage("Pick at least one person, or Whole office.");
      return;
    }
    startTransition(async () => {
      const result = await addCalendarEntry({
        category,
        people,
        startDate,
        endDate: endDate < startDate ? startDate : endDate,
        halfDay: singleDay && halfDay ? halfDay : null,
        status,
        note,
      }).catch(() => ({ ok: false, message: "Couldn't save. Check your connection." }) as const);
      if (result.ok) {
        setPeople([]);
        setNote("");
        setHalfDay("");
        setMessage("Added.");
        router.refresh();
      } else setMessage(result.message);
    });
  };

  return (
    <form className={styles.quickAdd} onSubmit={submit} aria-label="Add a calendar entry">
      {/* Visible labels for the host; the controls keep their own accessible names. */}
      <div className={styles.quickField}>
        <span aria-hidden="true">Type</span>
        <select
          aria-label="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          {categories.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </div>
      <div className={styles.quickField}>
        <span aria-hidden="true">Who</span>
        <details className={styles.peoplePicker}>
          <summary>{chosen.length ? chosen.join(", ") : "Who?"}</summary>
          <div>
            <label>
              <input
                type="checkbox"
                checked={people.includes(WHOLE_OFFICE)}
                onChange={() => toggle(WHOLE_OFFICE)}
              />{" "}
              {WHOLE_OFFICE}
            </label>
            {team.map((member) => (
              <label key={member.id}>
                <input
                  type="checkbox"
                  checked={people.includes(member.id)}
                  onChange={() => toggle(member.id)}
                />{" "}
                {member.label} <small>{member.name}</small>
              </label>
            ))}
          </div>
        </details>
      </div>
      <div className={styles.quickField}>
        <span aria-hidden="true">From</span>
        <input
          type="date"
          aria-label="Start date"
          value={startDate}
          onChange={(e) => {
            setStartDate(e.target.value);
            if (e.target.value > endDate) setEndDate(e.target.value);
          }}
        />
      </div>
      <div className={styles.quickField}>
        <span aria-hidden="true">To</span>
        <input
          type="date"
          aria-label="End date"
          value={endDate}
          min={startDate}
          onChange={(e) => setEndDate(e.target.value)}
        />
      </div>
      <div className={styles.quickField}>
        <span aria-hidden="true">Time</span>
        <select
          aria-label="Half day"
          value={singleDay ? halfDay : ""}
          disabled={!singleDay}
          onChange={(e) => setHalfDay(e.target.value as "" | "AM" | "PM")}
        >
          <option value="">Full day</option>
          <option value="AM">AM only</option>
          <option value="PM">PM only</option>
        </select>
      </div>
      <div className={styles.quickField}>
        <span aria-hidden="true">Status</span>
        <select
          aria-label="Status"
          value={status}
          onChange={(e) => setStatus(e.target.value as "CONFIRMED" | "TENTATIVE")}
        >
          <option value="CONFIRMED">Confirmed</option>
          <option value="TENTATIVE">Tentative</option>
        </select>
      </div>
      <div className={`${styles.quickField} ${styles.quickFieldWide}`}>
        <span aria-hidden="true">Note</span>
        <input
          type="text"
          aria-label="Note"
          placeholder="e.g. Ritz Carlton site visit (optional)"
          value={note}
          maxLength={300}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <button type="submit" className={styles.addButton} disabled={pending}>
        {pending ? "Adding…" : "Add"}
      </button>
      {message ? (
        <small className={styles.quickAddMessage} role="status">
          {message}
        </small>
      ) : null}
    </form>
  );
}
