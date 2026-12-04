"use server";

import { revalidatePath } from "next/cache";
import { getSqlClient } from "@/db/client";
import { addWeeks, parseNotes, parseWeek, scheduledHost } from "@/lib/all-hands/agenda";
import type { MeetingSnapshot } from "@/lib/all-hands/meeting";
import { loadAgendaNumbers } from "@/lib/all-hands/meeting-data";
import { getAllHandsSettings } from "@/lib/all-hands/settings-data";
import { roleAllows } from "@/lib/auth/authorization";
import { getSession } from "@/lib/auth/session";

export type MeetingActionResult = { ok: true } | { ok: false; message: string };

/**
 * Marks the week's meeting held: saves a snapshot of the numbers as shown with the saved notes.
 * By default the week is locked. Finishing a presentation marks it held without locking
 * (`lock: false`), so notes can still be corrected; marking again replaces the snapshot.
 */
export async function markMeetingHeld(
  weekStartInput: unknown,
  options: { lock?: boolean } = {},
): Promise<MeetingActionResult> {
  const lock = options.lock !== false;
  const session = await getSession();
  if (!session)
    return { ok: false, message: "Your sign-in has expired. Sign in again, then try again." };
  const weekStart = typeof weekStartInput === "string" ? parseWeek(weekStartInput) : null;
  if (!weekStart || weekStart !== weekStartInput)
    return { ok: false, message: "That week can't be marked held." };
  const sql = getSqlClient();
  const existing = await sql<{ locked: boolean }[]>`
    select locked from all_hands_meetings where week_start = ${weekStart}::date
  `;
  if (existing[0]?.locked) return { ok: false, message: "This meeting is already marked held." };

  const settings = await getAllHandsSettings();
  const [{ numbers }, notesRows] = await Promise.all([
    loadAgendaNumbers(weekStart, settings),
    sql<
      { notes: unknown }[]
    >`select notes from all_hands_notes where week_start = ${weekStart}::date`,
  ]);
  const notes = parseNotes(notesRows[0]?.notes ?? {});
  const snapshot: MeetingSnapshot = {
    version: 1,
    weekStart,
    takenAt: new Date().toISOString(),
    host: notes.hostOverride.trim() || scheduledHost(weekStart),
    nextHost: scheduledHost(addWeeks(weekStart, 1)),
    numbers,
    notes,
  };
  // JSON text cast to jsonb: Drizzle turns off sql.json() on this shared client.
  const value = JSON.stringify(snapshot);
  await sql`
    insert into all_hands_meetings (week_start, held_at, held_by_user_id, snapshot, locked)
    values (${weekStart}::date, now(), ${session.user.id}, ${value}::jsonb, ${lock})
    on conflict (week_start) do update
      set held_at = now(), held_by_user_id = excluded.held_by_user_id,
        snapshot = excluded.snapshot, locked = excluded.locked, unlocked_at = null,
        unlocked_by_user_id = null, updated_at = now()
  `;
  await sql`
    insert into audit_log (actor_user_id, action, entity_type, entity_id)
    values (${session.user.id}, 'ALL_HANDS_MEETING_HELD', 'all_hands_meetings', ${weekStart})
  `;
  revalidatePath("/all-hands");
  return { ok: true };
}

/** Admin only: unlocks a held week so its notes can be edited again (the snapshot stays). */
export async function unlockMeeting(weekStartInput: unknown): Promise<MeetingActionResult> {
  const session = await getSession();
  if (!session || !roleAllows(session.user.role, "ADMIN"))
    return { ok: false, message: "Only an admin can unlock a meeting." };
  const weekStart = typeof weekStartInput === "string" ? parseWeek(weekStartInput) : null;
  if (!weekStart || weekStart !== weekStartInput)
    return { ok: false, message: "That week can't be unlocked." };
  const sql = getSqlClient();
  await sql`
    update all_hands_meetings
    set locked = false, unlocked_at = now(), unlocked_by_user_id = ${session.user.id},
      updated_at = now()
    where week_start = ${weekStart}::date
  `;
  await sql`
    insert into audit_log (actor_user_id, action, entity_type, entity_id)
    values (${session.user.id}, 'ALL_HANDS_MEETING_UNLOCKED', 'all_hands_meetings', ${weekStart})
  `;
  revalidatePath("/all-hands");
  return { ok: true };
}
