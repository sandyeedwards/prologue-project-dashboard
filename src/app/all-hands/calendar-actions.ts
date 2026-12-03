"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSqlClient } from "@/db/client";
import { calendarEntryInputSchema, WHOLE_OFFICE } from "@/lib/all-hands/calendar";
import { getSession } from "@/lib/auth/session";

export type CalendarActionResult = { ok: true } | { ok: false; message: string };

const SIGNED_OUT: CalendarActionResult = {
  ok: false,
  message: "Your sign-in has expired. Sign in again in a new tab, then try again.",
};

/** Adds a calendar entry. Anyone signed in can add, like the meeting notes. */
export async function addCalendarEntry(input: unknown): Promise<CalendarActionResult> {
  const session = await getSession();
  if (!session) return SIGNED_OUT;
  const parsed = calendarEntryInputSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the entry." };
  const entry = parsed.data;
  const sql = getSqlClient();
  const ids = entry.people.filter((value) => value !== WHOLE_OFFICE);
  const known = ids.length
    ? await sql<{ id: string }[]>`select id from people where id = any(${ids}::uuid[])`
    : [];
  if (known.length !== ids.length) return { ok: false, message: "Pick people from the list." };
  const people = [
    ...(entry.people.includes(WHOLE_OFFICE) ? [{ personId: null, label: WHOLE_OFFICE }] : []),
    ...ids.map((personId) => ({ personId, label: "" })),
  ];
  await sql`
    insert into all_hands_calendar_entries
      (category, people, start_date, end_date, half_day, status, note, created_by_user_id)
    values (${entry.category}, ${JSON.stringify(people)}::jsonb, ${entry.startDate}::date,
      ${entry.endDate}::date, ${entry.halfDay ?? null}, ${entry.status},
      ${entry.note?.trim() || null}, ${session.user.id})
  `;
  revalidatePath("/all-hands");
  return { ok: true };
}

const idSchema = z.string().uuid();

export async function deleteCalendarEntry(id: unknown): Promise<CalendarActionResult> {
  const session = await getSession();
  if (!session) return SIGNED_OUT;
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false, message: "That entry can't be removed here." };
  const sql = getSqlClient();
  const removed = await sql<{ id: string; category: string; startDate: string }[]>`
    delete from all_hands_calendar_entries where id = ${parsed.data}
    returning id, category, start_date::text as "startDate"
  `;
  if (removed[0]) {
    await sql`
      insert into audit_log (actor_user_id, action, entity_type, entity_id, before)
      values (${session.user.id}, 'ALL_HANDS_CALENDAR_ENTRY_DELETED', 'all_hands_calendar_entries',
        ${parsed.data}, ${JSON.stringify(removed[0])}::jsonb)
    `;
  }
  revalidatePath("/all-hands");
  return { ok: true };
}

export async function setCalendarEntryStatus(
  id: unknown,
  status: unknown,
): Promise<CalendarActionResult> {
  const session = await getSession();
  if (!session) return SIGNED_OUT;
  const parsedId = idSchema.safeParse(id);
  const parsedStatus = z.enum(["TENTATIVE", "CONFIRMED"]).safeParse(status);
  if (!parsedId.success || !parsedStatus.success)
    return { ok: false, message: "That entry can't be changed here." };
  await getSqlClient()`
    update all_hands_calendar_entries set status = ${parsedStatus.data}, updated_at = now()
    where id = ${parsedId.data}
  `;
  revalidatePath("/all-hands");
  return { ok: true };
}
