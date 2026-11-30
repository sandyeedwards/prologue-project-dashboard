import { z } from "zod";

/** Categories offered by default; admins can edit the list in All-Hands settings. */
export const DEFAULT_CALENDAR_CATEGORIES = [
  "WFH",
  "PTO",
  "Office closed",
  "Holiday",
  "Travel / Fieldwork",
  "Client visit",
  "Training",
  "Other",
];

export const WHOLE_OFFICE = "Whole office";

export type CalendarSource = "manual" | "payroll" | "outlook";

export type CalendarPerson = { personId: string | null; label: string };

export type CalendarEntry = {
  id: string;
  category: string;
  people: CalendarPerson[];
  startDate: string;
  endDate: string;
  /** Half day, only for single-day entries. */
  halfDay: "AM" | "PM" | null;
  status: "TENTATIVE" | "CONFIRMED";
  note: string | null;
  source: CalendarSource;
};

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** What the quick-add row sends. People are person ids, or WHOLE_OFFICE. */
export const calendarEntryInputSchema = z
  .object({
    category: z.string().trim().min(1).max(60),
    people: z.array(z.string().min(1).max(64)).min(1).max(40),
    startDate: isoDate,
    endDate: isoDate,
    halfDay: z.enum(["AM", "PM"]).nullable().optional(),
    status: z.enum(["TENTATIVE", "CONFIRMED"]),
    note: z.string().trim().max(300).optional(),
  })
  .refine((value) => value.endDate >= value.startDate, { message: "End date is before start." })
  .refine((value) => !value.halfDay || value.startDate === value.endDate, {
    message: "Half days are for single-day entries.",
  });
export type CalendarEntryInput = z.infer<typeof calendarEntryInputSchema>;

function shiftDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function weekday(date: string): number {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay();
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function monthDay(date: string): { month: string; day: number } {
  return { month: MONTHS[Number(date.slice(5, 7)) - 1], day: Number(date.slice(8, 10)) };
}

/** "Dec 2", "Dec 2–4", "Nov 30 – Dec 2". */
export function dateRangeLabel(start: string, end: string): string {
  const a = monthDay(start);
  const b = monthDay(end);
  if (start === end) return `${a.month} ${a.day}`;
  if (a.month === b.month && start.slice(0, 4) === end.slice(0, 4))
    return `${a.month} ${a.day}–${b.day}`;
  return `${a.month} ${a.day} – ${b.month} ${b.day}`;
}

/** "AEE, KEK · PTO" with "(AM)" and "(tentative)" in words, never colour. */
export function entryLabel(entry: CalendarEntry, withDates = false): string {
  const who = entry.people.map((person) => person.label).join(", ");
  const parts = [`${who} · ${entry.category}`];
  if (withDates) parts.push(dateRangeLabel(entry.startDate, entry.endDate));
  let label = parts.join(" · ");
  if (entry.halfDay) label += ` (${entry.halfDay})`;
  if (entry.status === "TENTATIVE") label += " (tentative)";
  return label;
}

export type PlacedCalendar = {
  /** Entries for each Mon–Fri date of the meeting week. */
  byDay: Record<string, CalendarEntry[]>;
  /** Entries starting after the meeting week, soonest first. */
  longRange: CalendarEntry[];
};

/**
 * Puts each entry where it belongs for one meeting week: anything touching Mon–Fri goes into
 * those day columns; anything later goes to Long range. Entries that ended before the week are
 * hidden (no copy-forward needed).
 */
export function placeCalendarEntries(
  entries: readonly CalendarEntry[],
  weekStart: string,
): PlacedCalendar {
  const weekEnd = shiftDays(weekStart, 6);
  const byDay: Record<string, CalendarEntry[]> = {};
  for (let index = 0; index < 5; index += 1) byDay[shiftDays(weekStart, index)] = [];
  const sorted = [...entries].sort(
    (a, b) =>
      a.startDate.localeCompare(b.startDate) ||
      a.category.localeCompare(b.category) ||
      a.id.localeCompare(b.id),
  );
  const longRange: CalendarEntry[] = [];
  for (const entry of sorted) {
    if (entry.endDate < weekStart) continue;
    if (entry.startDate > weekEnd) {
      longRange.push(entry);
      continue;
    }
    for (const date of Object.keys(byDay)) {
      if (date >= entry.startDate && date <= entry.endDate) byDay[date].push(entry);
    }
  }
  return { byDay, longRange };
}

/**
 * PTO already recorded in Time & Payroll, one entry per person per run of consecutive work
 * days (weekends in between don't break a run). Half a day or less shows as a half day.
 */
export function ptoEntriesFromPayroll(
  rows: readonly { personId: string | null; name: string; date: string; minutes: number }[],
  initialsFor: (personId: string | null, name: string) => string,
): CalendarEntry[] {
  const byPerson = new Map<
    string,
    { personId: string | null; name: string; days: Map<string, number> }
  >();
  for (const row of rows) {
    if (row.minutes <= 0) continue;
    const key = row.personId ?? row.name;
    const person = byPerson.get(key) ?? { personId: row.personId, name: row.name, days: new Map() };
    person.days.set(row.date, (person.days.get(row.date) ?? 0) + row.minutes);
    byPerson.set(key, person);
  }
  const entries: CalendarEntry[] = [];
  for (const [key, person] of byPerson) {
    const dates = [...person.days.keys()].sort();
    let start = dates[0];
    let end = dates[0];
    const flush = () => {
      const single = start === end;
      const minutes = person.days.get(start) ?? 0;
      entries.push({
        id: `payroll-${key}-${start}`,
        category: "PTO",
        people: [{ personId: person.personId, label: initialsFor(person.personId, person.name) }],
        startDate: start,
        endDate: end,
        // Payroll doesn't say morning or afternoon, so a short day is just "half day".
        halfDay: null,
        status: "CONFIRMED",
        note:
          single && minutes <= 4 * 60 ? "Half day · from Time & Payroll" : "From Time & Payroll",
        source: "payroll",
      });
    };
    for (const date of dates.slice(1)) {
      let next = shiftDays(end, 1);
      while (weekday(next) === 0 || weekday(next) === 6) next = shiftDays(next, 1);
      if (date === next) {
        end = date;
      } else {
        flush();
        start = date;
        end = date;
      }
    }
    if (start) flush();
  }
  return entries;
}
