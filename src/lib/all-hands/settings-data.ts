import { getSqlClient } from "@/db/client";
import { ALL_HANDS_SETTINGS_KEY, parseAllHandsSettings, type AllHandsSettings } from "./settings";

export async function getAllHandsSettings(): Promise<AllHandsSettings> {
  const rows = await getSqlClient()<{ value: unknown }[]>`
    select value from app_settings where key = ${ALL_HANDS_SETTINGS_KEY}
  `;
  return parseAllHandsSettings(rows[0]?.value ?? {});
}

export async function saveAllHandsSettings(
  settings: AllHandsSettings,
  userId: string,
): Promise<void> {
  const sql = getSqlClient();
  // JSON text cast to jsonb: Drizzle shares this client and turns off its JSON serializer, so
  // sql.json() would send a raw object and fail ("string argument must be of type string").
  const value = JSON.stringify(settings);
  await sql`
    insert into app_settings (key, value, updated_by_user_id)
    values (${ALL_HANDS_SETTINGS_KEY}, ${value}::jsonb, ${userId})
    on conflict (key) do update
      set value = excluded.value, updated_by_user_id = excluded.updated_by_user_id,
        updated_at = now()
  `;
}

export type TeamMember = { id: string; name: string; initials: string; email: string | null };

/** Active staff (not client users or service accounts), for settings and pickers. */
export async function getTeamMembers(): Promise<TeamMember[]> {
  const rows = await getSqlClient()<
    Array<{ id: string; firstName: string | null; lastName: string | null; email: string | null }>
  >`
    select id, first_name as "firstName", last_name as "lastName", email
    from people
    where is_active = true and is_client_user = false and is_service_account = false
    order by first_name, last_name
  `;
  return rows.map((row) => {
    const name =
      [row.firstName, row.lastName].filter(Boolean).join(" ").trim() || row.email || "Unnamed";
    const initials = [row.firstName, row.lastName]
      .filter((part): part is string => Boolean(part))
      .map((part) => part.trim()[0]?.toUpperCase() ?? "")
      .join("");
    return {
      id: row.id,
      name,
      initials: initials || name.slice(0, 2).toUpperCase(),
      email: row.email,
    };
  });
}
