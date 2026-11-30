import { getSqlClient } from "@/db/client";
import {
  ptoEntriesFromPayroll,
  WHOLE_OFFICE,
  type CalendarEntry,
  type CalendarPerson,
} from "./calendar";
import { outlookConfig, readOutlookCalendar, type OutlookReviewItem } from "./outlook";
import { calendarCategories, type AllHandsSettings } from "./settings";
import { getTeamMembers, type TeamMember } from "./settings-data";

/** How far ahead Long range looks. */
const HORIZON_DAYS = 182;

function shiftDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function initialsLookup(
  team: readonly TeamMember[],
  settings: Pick<AllHandsSettings, "personInitials">,
) {
  const byId = new Map(team.map((member) => [member.id, member]));
  return (personId: string | null, fallbackName: string): string => {
    if (!personId) return fallbackName;
    const saved = settings.personInitials[personId]?.trim();
    if (saved) return saved.toUpperCase();
    return byId.get(personId)?.initials ?? fallbackName;
  };
}

export type CalendarState = {
  entries: CalendarEntry[];
  /** Outlook events an admin needs to look at (category or people unclear). */
  review: OutlookReviewItem[];
  outlookActive: boolean;
  team: Array<TeamMember & { label: string }>;
  categories: string[];
};

export async function getCalendar(
  weekStart: string,
  settings: AllHandsSettings,
): Promise<CalendarState> {
  const sql = getSqlClient();
  const horizon = shiftDays(weekStart, HORIZON_DAYS);
  const team = await getTeamMembers();
  const initialsFor = initialsLookup(team, settings);
  const [manual, pto] = await Promise.all([
    sql<
      Array<{
        id: string;
        category: string;
        people: unknown;
        startDate: string;
        endDate: string;
        halfDay: string | null;
        status: string;
        note: string | null;
      }>
    >`
      select id, category, people, start_date::text as "startDate", end_date::text as "endDate",
        half_day as "halfDay", status, note
      from all_hands_calendar_entries
      where end_date >= ${weekStart}::date and start_date <= ${horizon}::date
      order by start_date, created_at
    `,
    sql<Array<{ personId: string | null; name: string; date: string; minutes: number }>>`
      select person_id::text as "personId", employee_name as name, logged_date::text as date,
        sum(minutes)::int as minutes
      from payroll_export_time
      where is_pto and logged_date between ${weekStart}::date and ${horizon}::date
      group by person_id, employee_name, logged_date
    `.catch(() => []),
  ]);
  const entries: CalendarEntry[] = manual.map((row) => {
    const people = Array.isArray(row.people) ? (row.people as CalendarPerson[]) : [];
    return {
      id: row.id,
      category: row.category,
      people: people.map((person) => ({
        personId: person.personId ?? null,
        label: person.personId ? initialsFor(person.personId, person.label) : WHOLE_OFFICE,
      })),
      startDate: row.startDate,
      endDate: row.endDate,
      halfDay: row.halfDay === "AM" || row.halfDay === "PM" ? row.halfDay : null,
      status: row.status === "TENTATIVE" ? "TENTATIVE" : "CONFIRMED",
      note: row.note,
      source: "manual",
    };
  });
  entries.push(...ptoEntriesFromPayroll(pto, initialsFor));

  const categories = calendarCategories(settings);
  let review: OutlookReviewItem[] = [];
  let outlookActive = false;
  if (settings.outlookEnabled) {
    const config = outlookConfig(process.env);
    const outlook = await readOutlookCalendar(
      config,
      weekStart,
      horizon,
      categories,
      team.map((member) => ({
        personId: member.id,
        initials: initialsFor(member.id, member.name),
        email: member.email,
      })),
    );
    if (outlook) {
      outlookActive = true;
      entries.push(...outlook.entries);
      review = outlook.review;
    }
  }
  return {
    entries,
    review,
    outlookActive,
    team: team.map((member) => ({ ...member, label: initialsFor(member.id, member.name) })),
    categories,
  };
}
