import { z } from "zod";

/**
 * Weekly scheduling-host rotation (initials, in order). The anchor is a known Monday and who
 * hosts it; every other week is counted from there.
 */
export const HOST_ROTATION = ["FSR", "HHM", "BSG", "AEE", "KEK", "CPS", "RBT"] as const;
export const HOST_ROTATION_ANCHOR = { weekStart: "2026-11-30", host: "KEK" } as const;

const DAY_MS = 86_400_000;
const isoDate = /^\d{4}-\d{2}-\d{2}$/;

function utcDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function iso(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/** The Monday of the week holding `date` (YYYY-MM-DD). */
export function mondayOf(date: string): string {
  const value = utcDate(date);
  value.setUTCDate(value.getUTCDate() - ((value.getUTCDay() + 6) % 7));
  return iso(value);
}

/** The week whose agenda is being prepared: on a weekend that is next Monday's. */
export function currentAgendaWeek(today: string): string {
  const day = utcDate(today).getUTCDay();
  return day === 0 || day === 6 ? addWeeks(mondayOf(today), 1) : mondayOf(today);
}

export function addWeeks(weekStart: string, weeks: number): string {
  return iso(new Date(utcDate(weekStart).getTime() + weeks * 7 * DAY_MS));
}

/** A requested ?week= value as a Monday, or null when it is not a real date. */
export function parseWeek(value: string | null | undefined): string | null {
  if (!value || !isoDate.test(value)) return null;
  const parsed = utcDate(value);
  if (Number.isNaN(parsed.valueOf()) || iso(parsed) !== value) return null;
  return mondayOf(value);
}

export function scheduledHost(weekStart: string): string {
  const weeks = Math.round(
    (utcDate(weekStart).getTime() - utcDate(HOST_ROTATION_ANCHOR.weekStart).getTime()) /
      (7 * DAY_MS),
  );
  const anchor = HOST_ROTATION.indexOf(HOST_ROTATION_ANCHOR.host);
  const size = HOST_ROTATION.length;
  return HOST_ROTATION[(((anchor + weeks) % size) + size) % size];
}

const text = z.string().max(20_000).catch("");

/** One line in a list section. `fromWeek` marks an item carried over from that week's meeting. */
export const listItemSchema = z.object({
  id: z.string().min(1).max(64),
  text: z.string().max(2_000),
  fromWeek: z.string().regex(isoDate).optional(),
});
export type ListItem = z.infer<typeof listItemSchema>;

export const actionItemSchema = z.object({
  id: z.string().min(1).max(64),
  text: z.string().max(2_000),
  done: z.boolean(),
  fromWeek: z.string().regex(isoDate).optional(),
});
export type ActionItem = z.infer<typeof actionItemSchema>;

/**
 * Notes saved before the list layout were free text. Each non-empty line becomes an item, so
 * nothing already typed is lost.
 */
export function textToItems(value: string): ListItem[] {
  return value
    .split("\n")
    .map((line) => line.trim()) // also drops any "\r" from Windows line endings
    .filter(Boolean)
    .map((line, index) => ({ id: `earlier-${index}`, text: line }));
}

const list = z.preprocess(
  (value) => (typeof value === "string" ? textToItems(value) : value),
  z.array(listItemSchema).max(200).catch([]),
);

/** Sections typed as one item per line, in meeting order. `carry` = open items move forward. */
export const LIST_SECTIONS = [
  { key: "missionMoment", title: "Mission Moment", carry: false },
  { key: "announcements", title: "Announcements & requests", carry: true },
  { key: "projectUpdates", title: "Project updates", carry: true },
  { key: "specialInitiatives", title: "Special initiatives", carry: true },
  { key: "technology", title: "Technology & equipment", carry: true },
  { key: "breakouts", title: "Breakout sessions", carry: true },
] as const;
export type ListSectionKey = (typeof LIST_SECTIONS)[number]["key"];

export const allHandsNotesSchema = z.object({
  missionMoment: list,
  announcements: list,
  projectUpdates: list,
  specialInitiatives: list,
  technology: list,
  breakouts: list,
  /** Free-text calendar notes (WFH / PTO this week, and long range). */
  calendar: text,
  longRange: text,
  /** Pipeline action items (deals to follow up). Open items carry into the next week. */
  actionItems: z.array(actionItemSchema).max(200).catch([]),
  /** Who is actually hosting, when it is not the scheduled person. Blank = scheduled host. */
  hostOverride: z.string().max(40).catch(""),
});
export type AllHandsNotes = z.infer<typeof allHandsNotesSchema>;

export function emptyNotes(): AllHandsNotes {
  return allHandsNotesSchema.parse({});
}

/** Stored JSON as notes; anything unreadable becomes an empty section rather than an error. */
export function parseNotes(value: unknown): AllHandsNotes {
  const record = typeof value === "object" && value !== null && !Array.isArray(value) ? value : {};
  return allHandsNotesSchema.parse(record);
}

/** True when a list has at least one item with text. */
/** A section marked "Nothing this week" counts as done but never carries into next week. */
export const NOTHING_THIS_WEEK = "Nothing this week";

export function hasItems(items: readonly { text: string }[]): boolean {
  return items.some((item) => item.text.trim().length > 0);
}

/**
 * Starts a new week from the last saved one. Ongoing list sections and open action items carry
 * forward, marked with the week they came from so the team can keep or close them; Mission
 * Moment, the WFH/PTO note and the host swap start blank.
 */
export function carryForward(previous: AllHandsNotes, previousWeek: string): AllHandsNotes {
  const next = emptyNotes();
  for (const section of LIST_SECTIONS) {
    if (!section.carry) continue;
    next[section.key] = previous[section.key]
      .filter((item) => item.text.trim() && item.text.trim() !== NOTHING_THIS_WEEK)
      .map((item) => ({ ...item, fromWeek: item.fromWeek ?? previousWeek }));
  }
  next.longRange = previous.longRange;
  next.actionItems = previous.actionItems
    .filter((item) => !item.done && item.text.trim())
    .map((item) => ({ ...item, fromWeek: item.fromWeek ?? previousWeek }));
  return next;
}

/** Eastern midnight at the start of a YYYY-MM-DD day, as an instant (handles daylight saving). */
export function easternMidnight(date: string): Date {
  // The Eastern UTC offset around local midnight (05:00 UTC is 00:00 or 01:00 Eastern).
  const offset =
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "shortOffset" })
      .formatToParts(new Date(`${date}T05:00:00.000Z`))
      .find((part) => part.type === "timeZoneName")
      ?.value.match(/GMT([+-]\d{1,2})/)?.[1] ?? "-5";
  const hoursOffset = Number(offset);
  const sign = hoursOffset < 0 ? "-" : "+";
  return new Date(
    `${date}T00:00:00.000${sign}${String(Math.abs(hoursOffset)).padStart(2, "0")}:00`,
  );
}
