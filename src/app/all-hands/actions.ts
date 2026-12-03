"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSqlClient } from "@/db/client";
import { allHandsNotesSchema, parseWeek } from "@/lib/all-hands/agenda";
import { getSession } from "@/lib/auth/session";

const saveSchema = z.object({
  weekStart: z.string(),
  /** The version the editor started from; 0 when the week had not been saved yet. */
  version: z.number().int().min(0),
  notes: z.unknown(),
});

export type SaveAgendaResult =
  | { ok: true; version: number; savedAt: string }
  | { ok: false; conflict: boolean; message: string };

/** Saves one week's typed notes. Anyone signed in may edit; stale editors are told, not overwritten. */
export async function saveAgendaNotes(input: unknown): Promise<SaveAgendaResult> {
  // No redirect here: sending an expired session to the login page would throw away the notes.
  const session = await getSession();
  if (!session)
    return {
      ok: false,
      conflict: false,
      message: "Your sign-in has expired. Copy your notes, sign in again in a new tab, then save.",
    };
  const parsed = saveSchema.safeParse(input);
  const weekStart = parsed.success ? parseWeek(parsed.data.weekStart) : null;
  if (!parsed.success || !weekStart || weekStart !== parsed.data.weekStart)
    return { ok: false, conflict: false, message: "That week could not be saved." };
  const notes = allHandsNotesSchema.safeParse(parsed.data.notes);
  if (!notes.success)
    return { ok: false, conflict: false, message: "Some notes were too long to save." };
  const sql = getSqlClient();
  const userId = session.user.id;
  const lock = await sql<{ locked: boolean }[]>`
    select locked from all_hands_meetings where week_start = ${weekStart}::date
  `;
  if (lock[0]?.locked)
    return {
      ok: false,
      // Treated like a conflict so autosave stops: nothing more is sent for a locked week.
      conflict: true,
      message: "This meeting was marked held, so its notes are locked. An admin can unlock it.",
    };
  // JSON text cast to jsonb: Drizzle shares this client and turns off its JSON serializer, so
  // sql.json() would send a raw object and fail.
  const json = JSON.stringify(notes.data);
  const rows =
    parsed.data.version === 0
      ? await sql<{ version: number; updatedAt: Date }[]>`
          insert into all_hands_notes (week_start, notes, version, updated_by_user_id)
          values (${weekStart}::date, ${json}::jsonb, 1, ${userId})
          on conflict (week_start) do nothing
          returning version, updated_at as "updatedAt"
        `
      : await sql<{ version: number; updatedAt: Date }[]>`
          update all_hands_notes
          set notes = ${json}::jsonb, version = version + 1, updated_by_user_id = ${userId},
            updated_at = now()
          where week_start = ${weekStart}::date and version = ${parsed.data.version}
          returning version, updated_at as "updatedAt"
        `;
  const saved = rows[0];
  if (!saved)
    return {
      ok: false,
      conflict: true,
      message:
        "Someone else saved this week's notes after you opened the page. Copy anything you need, then reload to see their changes.",
    };
  await recordHistory(weekStart, saved.version, json, userId);
  await sql`
    insert into audit_log (actor_user_id, action, entity_type, entity_id, after)
    values (${userId}, 'ALL_HANDS_NOTES_SAVED', 'all_hands_notes', ${weekStart},
      ${JSON.stringify({ version: saved.version })}::jsonb)
  `;
  revalidatePath("/all-hands");
  return { ok: true, version: saved.version, savedAt: new Date(saved.updatedAt).toISOString() };
}

/**
 * Keeps earlier saves viewable. Autosaves by the same person within ten minutes update one
 * history entry, so a typing session is one version rather than hundreds.
 */
async function recordHistory(
  weekStart: string,
  version: number,
  /** The notes as JSON text. */
  notes: string,
  userId: string,
): Promise<void> {
  const sql = getSqlClient();
  const merged = await sql`
    update all_hands_notes_history
    set notes = ${notes}::jsonb, version = ${version}, saved_at = now()
    where id = (
      select id from all_hands_notes_history
      where week_start = ${weekStart}::date
      order by saved_at desc limit 1
    )
      and saved_by_user_id = ${userId}
      and saved_at > now() - interval '10 minutes'
    returning id
  `;
  if (merged.length) return;
  await sql`
    insert into all_hands_notes_history (week_start, version, notes, saved_by_user_id)
    values (${weekStart}::date, ${version}, ${notes}::jsonb, ${userId})
  `;
}
