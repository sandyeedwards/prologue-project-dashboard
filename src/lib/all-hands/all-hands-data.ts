import { getSqlClient } from "@/db/client";
import { getDealPipelines, searchOpenDeals, searchWonDeals } from "@/lib/hosting/hubspot";
import { getTimeReportingReport } from "@/lib/reporting/time-reporting-data";
import type { TimeReportingEmployeeRow } from "@/lib/reporting/time-reporting-data";
import {
  addWeeks,
  carryForward,
  easternMidnight,
  emptyNotes,
  parseNotes,
  type AllHandsNotes,
} from "./agenda";
import {
  summarizePipelines,
  summarizeWonDeals,
  type PipelineDealInput,
  type PipelineDefinition,
  type PipelineOverview,
  type WonDeals,
} from "./pipeline";
import { stageCountsAsOpen, type AllHandsSettings } from "./settings";

function shiftDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/* ---------- Notes ---------- */

export type AgendaNotesState = {
  notes: AllHandsNotes;
  /** Saved row version; 0 when this week has not been saved yet. */
  version: number;
  /** Week the unsaved notes were carried from, when this week has not been saved yet. */
  carriedFrom: string | null;
  updatedAt: Date | null;
  updatedBy: string | null;
};

export async function getAgendaNotes(weekStart: string): Promise<AgendaNotesState> {
  const sql = getSqlClient();
  const rows = await sql<
    Array<{
      weekStart: string;
      notes: unknown;
      version: number;
      updatedAt: Date;
      updatedBy: string | null;
    }>
  >`
    select n.week_start::text as "weekStart", n.notes, n.version, n.updated_at as "updatedAt",
      u.display_name as "updatedBy"
    from all_hands_notes n
    left join app_users u on u.id = n.updated_by_user_id
    where n.week_start <= ${weekStart}::date
    order by n.week_start desc
    limit 1
  `;
  const row = rows[0];
  if (row && row.weekStart === weekStart) {
    return {
      notes: parseNotes(row.notes),
      version: row.version,
      carriedFrom: null,
      // Raw-SQL timestamps arrive as text (Drizzle shares this client); make a Date.
      updatedAt: new Date(row.updatedAt),
      updatedBy: row.updatedBy,
    };
  }
  return {
    notes: row ? carryForward(parseNotes(row.notes), row.weekStart) : emptyNotes(),
    version: 0,
    carriedFrom: row?.weekStart ?? null,
    updatedAt: null,
    updatedBy: null,
  };
}

/* ---------- Pipeline (HubSpot, read-only) ---------- */

export type PipelineState =
  | { ok: true; overview: PipelineOverview; wonLastWeek: WonDeals; loadedAt: Date }
  | { ok: false; message: string };

type RawPipeline = {
  definitions: PipelineDefinition[];
  deals: PipelineDealInput[];
  won: PipelineDealInput[];
  loadedAt: Date;
};

const PIPELINE_CACHE_MS = 10 * 60_000;
const pipelineCache = new Map<string, { at: number; value: RawPipeline | { error: string } }>();

async function loadRawPipeline(
  weekStart: string,
  now: Date,
): Promise<RawPipeline | { error: string }> {
  const cached = pipelineCache.get(weekStart);
  if (cached && now.getTime() - cached.at < PIPELINE_CACHE_MS) return cached.value;
  if (!process.env.HUBSPOT_ACCESS_TOKEN) {
    return { error: "HubSpot is not connected (no access token is set)." };
  }
  try {
    const properties = ["dealname", "amount", "dealstage", "pipeline", "closedate"];
    const [definitions, deals, won] = await Promise.all([
      getDealPipelines(),
      searchOpenDeals(properties),
      searchWonDeals(
        easternMidnight(addWeeks(weekStart, -1)),
        easternMidnight(weekStart),
        properties,
      ),
    ]);
    const value: RawPipeline = { definitions, deals, won, loadedAt: now };
    pipelineCache.set(weekStart, { at: now.getTime(), value });
    return value;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const value = {
      error: /\b(401|403)\b/.test(detail)
        ? "HubSpot refused the request. The access token may need permission to read deals and pipelines."
        : "HubSpot could not be reached. Try again in a few minutes.",
    };
    // Do not cache failures for long: retry on the next load after a minute.
    pipelineCache.set(weekStart, { at: now.getTime() - PIPELINE_CACHE_MS + 60_000, value });
    return value;
  }
}

/**
 * Open deals (stages chosen in All-Hands settings; "Hosting - Terminated" excluded by default)
 * and deals won in the week before the meeting. Failures are reported, never shown as $0.
 */
export async function getPipelineState(
  weekStart: string,
  settings: Pick<AllHandsSettings, "excludedStageIds">,
  now = new Date(),
): Promise<PipelineState> {
  const raw = await loadRawPipeline(weekStart, now);
  if ("error" in raw) return { ok: false, message: raw.error };
  return {
    ok: true,
    overview: summarizePipelines(raw.deals, raw.definitions, (stage) =>
      stageCountsAsOpen(stage, settings),
    ),
    wonLastWeek: summarizeWonDeals(raw.won),
    loadedAt: raw.loadedAt,
  };
}

/** HubSpot pipelines and stages, for the settings page. */
export async function getPipelineStages(): Promise<PipelineDefinition[] | null> {
  if (!process.env.HUBSPOT_ACCESS_TOKEN) return null;
  try {
    return await getDealPipelines();
  } catch {
    return null;
  }
}

/* ---------- Utilization (same rule as Time & Payroll) ---------- */

export type UtilizationPerson = {
  personId: string;
  name: string;
  totalMinutes: number;
  billableMinutes: number;
  expectedMinutes: number;
  billablePercent: number | null;
  /** Billable % the week before; null when nothing was logged then. */
  priorBillablePercent: number | null;
};

export type UtilizationSnapshot = {
  startDate: string;
  endDate: string;
  /** All staff hours logged (billable staff and other roles). */
  totalMinutes: number;
  priorTotalMinutes: number | null;
  /** Billable staff only: the team billable % excludes non-billable roles. */
  team: {
    totalMinutes: number;
    billableMinutes: number;
    expectedMinutes: number;
    billablePercent: number | null;
    priorBillablePercent: number | null;
  };
  targetPercent: number | null;
  /** Per person: only for Managers and Admins, like Time & Payroll. */
  staff: UtilizationPerson[] | null;
  otherRoles: UtilizationPerson[] | null;
};

function percentOf(part: number, whole: number): number | null {
  return whole > 0 ? (part / whole) * 100 : null;
}

/** Splits people into billable staff and other roles and totals the team billable %. */
export function buildUtilization(
  current: readonly TimeReportingEmployeeRow[],
  prior: readonly TimeReportingEmployeeRow[] | null,
  nonBillablePersonIds: readonly string[],
): Pick<UtilizationSnapshot, "totalMinutes" | "priorTotalMinutes" | "team"> & {
  staff: UtilizationPerson[];
  otherRoles: UtilizationPerson[];
} {
  const excluded = new Set(nonBillablePersonIds);
  const priorById = new Map((prior ?? []).map((row) => [row.personId, row]));
  const person = (row: TimeReportingEmployeeRow): UtilizationPerson => {
    const before = priorById.get(row.personId);
    return {
      personId: row.personId,
      name: row.name,
      totalMinutes: row.totalMinutes,
      billableMinutes: row.billableMinutes,
      expectedMinutes: row.expectedMinutes,
      billablePercent: percentOf(row.billableMinutes, row.totalMinutes),
      priorBillablePercent: before ? percentOf(before.billableMinutes, before.totalMinutes) : null,
    };
  };
  const active = current.filter((row) => row.totalMinutes > 0 || row.expectedMinutes > 0);
  const byPercent = (a: UtilizationPerson, b: UtilizationPerson) =>
    (b.billablePercent ?? -1) - (a.billablePercent ?? -1) || a.name.localeCompare(b.name);
  const staffRows = active.filter((row) => !excluded.has(row.personId));
  const staff = staffRows.map(person).sort(byPercent);
  const otherRoles = active
    .filter((row) => excluded.has(row.personId))
    .map(person)
    .sort(byPercent);
  const sum = (
    rows: readonly TimeReportingEmployeeRow[],
    key: "totalMinutes" | "billableMinutes" | "expectedMinutes",
  ) => rows.reduce((total, row) => total + row[key], 0);
  const priorStaff = (prior ?? []).filter((row) => !excluded.has(row.personId));
  return {
    totalMinutes: sum(current, "totalMinutes"),
    priorTotalMinutes: prior ? sum(prior, "totalMinutes") : null,
    team: {
      totalMinutes: sum(staffRows, "totalMinutes"),
      billableMinutes: sum(staffRows, "billableMinutes"),
      expectedMinutes: sum(staffRows, "expectedMinutes"),
      billablePercent: percentOf(sum(staffRows, "billableMinutes"), sum(staffRows, "totalMinutes")),
      priorBillablePercent: prior
        ? percentOf(sum(priorStaff, "billableMinutes"), sum(priorStaff, "totalMinutes"))
        : null,
    },
    staff,
    otherRoles,
  };
}

/** The week before the meeting, using the Time & Payroll report itself (no new formula). */
export async function getLastWeekUtilization(
  weekStart: string,
  canSeePeople: boolean,
  settings: Pick<AllHandsSettings, "nonBillablePersonIds" | "targetBillablePercent">,
): Promise<UtilizationSnapshot> {
  const startDate = addWeeks(weekStart, -1);
  const endDate = shiftDays(weekStart, -1);
  const [report, prior] = await Promise.all([
    getTimeReportingReport({ preset: "custom", startDate, endDate }),
    getTimeReportingReport({
      preset: "custom",
      startDate: addWeeks(weekStart, -2),
      endDate: shiftDays(startDate, -1),
    }).catch(() => null),
  ]);
  const built = buildUtilization(
    report.employees,
    prior ? prior.employees : null,
    settings.nonBillablePersonIds,
  );
  return {
    startDate: report.range.startDate,
    endDate: report.range.endDate,
    totalMinutes: built.totalMinutes,
    priorTotalMinutes: built.priorTotalMinutes,
    team: built.team,
    targetPercent: settings.targetBillablePercent,
    staff: canSeePeople ? built.staff : null,
    otherRoles: canSeePeople ? built.otherRoles : null,
  };
}

/* ---------- Teamwork tasks: wins and the week ahead (All-Hands' own queries) ---------- */

export async function getLastSyncAt(): Promise<Date | null> {
  const rows = await getSqlClient()<{ lastSyncAt: Date | null }[]>`
    select max(last_sync_at) as "lastSyncAt" from teamwork_connections where is_active = true
  `;
  return rows[0]?.lastSyncAt ?? null;
}

export type DueTask = {
  id: string;
  teamworkId: number;
  name: string;
  dueDate: string;
  projectId: string;
  projectName: string;
  assignees: string[];
};

type ProjectRef = { id: string; name: string };

export type FinishedProject = { id: string; name: string; tasks: string[] };

export type WeekHighlights = {
  lastWeekStart: string;
  lastWeekEnd: string;
  tasksCompleted: number;
  /** Finished tasks grouped by project, busiest project first. */
  finishedByProject: FinishedProject[];
  projectsCompleted: ProjectRef[];
  projectsStarted: ProjectRef[];
  /** Open tasks due Monday–Sunday of the meeting week on active reporting projects. */
  dueThisWeek: DueTask[];
  dueThisWeekCount: number;
  /** Open tasks due before the meeting week on active reporting projects. */
  overdueCount: number;
};

/** Groups finished tasks by project, busiest first. */
export function groupFinishedTasks(
  rows: readonly { projectId: string; projectName: string; taskName: string }[],
): FinishedProject[] {
  const byProject = new Map<string, FinishedProject>();
  for (const row of rows) {
    const project = byProject.get(row.projectId) ?? {
      id: row.projectId,
      name: row.projectName,
      tasks: [],
    };
    project.tasks.push(row.taskName);
    byProject.set(row.projectId, project);
  }
  return [...byProject.values()].sort(
    (a, b) => b.tasks.length - a.tasks.length || a.name.localeCompare(b.name),
  );
}

const OPEN_TASK = (sql: ReturnType<typeof getSqlClient>) => sql`
  t.is_deleted = false and p.excluded_from_reporting = false
  and lower(trim(p.status)) = 'active' and p.archived_at is null and p.completed_at is null
  and t.completed_at is null
  and lower(trim(coalesce(t.status, ''))) not in ('complete', 'completed', 'closed')
`;

export async function getWeekHighlights(weekStart: string): Promise<WeekHighlights> {
  const sql = getSqlClient();
  const lastWeekStart = addWeeks(weekStart, -1);
  const lastWeekEnd = shiftDays(weekStart, -1);
  const weekEnd = shiftDays(weekStart, 6);
  const [finished, completedProjects, startedProjects, due, counts] = await Promise.all([
    sql<Array<{ projectId: string; projectName: string; taskName: string }>>`
      select p.id as "projectId", p.name as "projectName", t.name as "taskName"
      from tasks t
      join projects p on p.id = t.project_id
      where t.is_deleted = false and p.excluded_from_reporting = false
        and (t.completed_at at time zone 'America/New_York')::date
          between ${lastWeekStart}::date and ${lastWeekEnd}::date
      order by p.name, t.completed_at
    `,
    sql<ProjectRef[]>`
      select id, name from projects
      where excluded_from_reporting = false
        and (completed_at at time zone 'America/New_York')::date
          between ${lastWeekStart}::date and ${lastWeekEnd}::date
      order by name
    `,
    sql<ProjectRef[]>`
      select id, name from projects
      where excluded_from_reporting = false
        and start_date between ${lastWeekStart}::date and ${lastWeekEnd}::date
      order by name
    `,
    sql<DueTask[]>`
      select t.id, t.teamwork_id as "teamworkId", t.name, t.due_date::text as "dueDate",
        p.id as "projectId", p.name as "projectName",
        coalesce(ta.labels, array[]::text[]) as assignees
      from tasks t
      join task_lists tl on tl.id = t.task_list_id and tl.is_deleted = false
      join projects p on p.id = t.project_id
      left join lateral (
        select array_agg(distinct coalesce(
          nullif(trim(concat_ws(' ', person.first_name, person.last_name)), ''), a.label
        )) as labels
        from task_assignments a left join people person on person.id = a.person_id
        where a.task_id = t.id and coalesce(person.id::text, a.label) is not null
      ) ta on true
      where ${OPEN_TASK(sql)}
        and t.due_date between ${weekStart}::date and ${weekEnd}::date
      order by t.due_date, p.name, t.name
      limit 400
    `,
    sql<Array<{ dueThisWeek: number; overdue: number }>>`
      select
        count(*) filter (where t.due_date between ${weekStart}::date and ${weekEnd}::date)::int
          as "dueThisWeek",
        count(*) filter (where t.due_date < ${weekStart}::date)::int as overdue
      from tasks t
      join task_lists tl on tl.id = t.task_list_id and tl.is_deleted = false
      join projects p on p.id = t.project_id
      where ${OPEN_TASK(sql)}
    `,
  ]);
  return {
    lastWeekStart,
    lastWeekEnd,
    tasksCompleted: finished.length,
    finishedByProject: groupFinishedTasks(finished),
    projectsCompleted: completedProjects,
    projectsStarted: startedProjects,
    dueThisWeek: due,
    dueThisWeekCount: counts[0]?.dueThisWeek ?? due.length,
    overdueCount: counts[0]?.overdue ?? 0,
  };
}
