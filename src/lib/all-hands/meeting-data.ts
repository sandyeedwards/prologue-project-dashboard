import { getSqlClient } from "@/db/client";
import { parseNotes, scheduledHost, type AllHandsNotes } from "./agenda";
import { getLastWeekUtilization, getPipelineState, getWeekHighlights } from "./all-hands-data";
import { placeCalendarEntries } from "./calendar";
import { getCalendar, type CalendarState } from "./calendar-data";
import { reviveSnapshot, type AgendaNumbers, type MeetingSnapshot } from "./meeting";
import type { AllHandsSettings } from "./settings";

async function settle<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch (error) {
    console.error("[all-hands]", error);
    return null;
  }
}

/** Live numbers for a week (per-person utilization included; the page hides it by role). */
export async function loadAgendaNumbers(
  weekStart: string,
  settings: AllHandsSettings,
): Promise<{ numbers: AgendaNumbers; calendar: CalendarState | null }> {
  const [pipeline, utilization, highlights, calendar] = await Promise.all([
    getPipelineState(weekStart, settings),
    settle(getLastWeekUtilization(weekStart, true, settings)),
    settle(getWeekHighlights(weekStart)),
    settle(getCalendar(weekStart, settings)),
  ]);
  return {
    numbers: {
      pipeline,
      utilization,
      highlights,
      calendar: calendar ? placeCalendarEntries(calendar.entries, weekStart) : null,
    },
    calendar,
  };
}

export type MeetingRecord = {
  weekStart: string;
  heldAt: Date;
  heldBy: string | null;
  locked: boolean;
  snapshot: MeetingSnapshot | null;
};

export async function getMeeting(weekStart: string): Promise<MeetingRecord | null> {
  const rows = await getSqlClient()<
    Array<{ heldAt: Date; heldBy: string | null; locked: boolean; snapshot: unknown }>
  >`
    select m.held_at as "heldAt", u.display_name as "heldBy", m.locked, m.snapshot
    from all_hands_meetings m
    left join app_users u on u.id = m.held_by_user_id
    where m.week_start = ${weekStart}::date
  `;
  const row = rows[0];
  if (!row) return null;
  return {
    weekStart,
    // Raw-SQL timestamps arrive as text (Drizzle shares this client); make a Date.
    heldAt: new Date(row.heldAt),
    heldBy: row.heldBy,
    locked: row.locked,
    snapshot: reviveSnapshot(row.snapshot),
  };
}

export type ArchiveRow = {
  weekStart: string;
  host: string;
  held: boolean;
  heldAt: Date | null;
  /** First item new that week (not carried over), so the archive can say what was covered. */
  highlight: string | null;
};

const HIGHLIGHT_SECTIONS = [
  "announcements",
  "projectUpdates",
  "specialInitiatives",
  "missionMoment",
  "technology",
  "breakouts",
] as const;

function weekHighlight(notes: AllHandsNotes): string | null {
  for (const key of HIGHLIGHT_SECTIONS) {
    const item = notes[key].find((entry) => entry.text.trim() && !entry.fromWeek);
    if (item) return item.text.trim();
  }
  return null;
}

/** Every week that has notes or a held meeting, newest first. */
export async function listArchive(): Promise<ArchiveRow[]> {
  const rows = await getSqlClient()<
    Array<{ weekStart: string; notes: unknown; heldAt: Date | null; snapshotHost: string | null }>
  >`
    select w.week_start::text as "weekStart", n.notes, m.held_at as "heldAt",
      m.snapshot->>'host' as "snapshotHost"
    from (
      select week_start from all_hands_notes
      union
      select week_start from all_hands_meetings
    ) w
    left join all_hands_notes n on n.week_start = w.week_start
    left join all_hands_meetings m on m.week_start = w.week_start
    order by w.week_start desc
  `;
  return rows.map((row) => {
    const notes = row.notes ? parseNotes(row.notes) : null;
    const override = notes ? notes.hostOverride.trim() : "";
    return {
      weekStart: row.weekStart,
      host: row.snapshotHost || override || scheduledHost(row.weekStart),
      held: row.heldAt !== null,
      heldAt: row.heldAt === null ? null : new Date(row.heldAt),
      highlight: notes ? weekHighlight(notes) : null,
    };
  });
}

export type NotesVersion = {
  id: string;
  version: number;
  savedAt: Date;
  savedBy: string | null;
  notes: AllHandsNotes;
};

export async function listNotesHistory(weekStart: string): Promise<NotesVersion[]> {
  const rows = await getSqlClient()<
    Array<{ id: string; version: number; savedAt: Date; savedBy: string | null; notes: unknown }>
  >`
    select h.id, h.version, h.saved_at as "savedAt", u.display_name as "savedBy", h.notes
    from all_hands_notes_history h
    left join app_users u on u.id = h.saved_by_user_id
    where h.week_start = ${weekStart}::date
    order by h.saved_at desc
    limit 200
  `;
  return rows.map((row) => ({
    ...row,
    savedAt: new Date(row.savedAt),
    notes: parseNotes(row.notes),
  }));
}
