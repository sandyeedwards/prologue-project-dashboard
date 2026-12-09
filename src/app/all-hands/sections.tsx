import type { ReactNode } from "react";
import type {
  DueTask,
  PipelineState,
  UtilizationPerson,
  UtilizationSnapshot,
  WeekHighlights,
} from "@/lib/all-hands/all-hands-data";
import { CalendarEntryLine, CalendarQuickAdd } from "@/components/all-hands-calendar";
import { entryLabel, type CalendarEntry, type PlacedCalendar } from "@/lib/all-hands/calendar";
import type { CalendarState } from "@/lib/all-hands/calendar-data";
import { dateLabel, hours, money, reportingTimestamp } from "@/lib/reporting/format";
import styles from "./all-hands.module.css";

/** Read-only agenda sections filled in from Teamwork, HubSpot and Time & Payroll. */

export const compactMoney = (value: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Math.abs(value) >= 10_000 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(value) >= 10_000 ? 1 : 0,
  }).format(value);

function percentText(value: number | null): string {
  return value === null ? "Not set" : `${value.toFixed(0)}%`;
}

/** A section that could not load, with the next step: shown on the shared meeting screen. */
/** Teamwork data older than a day: say so where the numbers would be, never show them as now. */
export function StaleNote({ synced, what }: { synced: string; what: string }) {
  return (
    <p className={styles.staleNote}>
      Out of date: {what} come from the last Teamwork sync ({synced}), so they are not shown as this
      week&apos;s. Ask an Admin to run a Teamwork sync.
    </p>
  );
}

function Unavailable({ children }: { children: ReactNode }) {
  return (
    <p className={styles.unavailable}>
      {children} Refresh the page; if it keeps happening, tell an Admin.
    </p>
  );
}

/** Open pipeline totals across pipelines, or null when HubSpot is unavailable. */
export function openPipelineTotals(pipeline: PipelineState) {
  if (!pipeline.ok) return null;
  return pipeline.overview.pipelines.reduce(
    (total, row) => ({ deals: total.deals + row.openCount, amount: total.amount + row.amount }),
    { deals: 0, amount: 0 },
  );
}

/* ---------- At a glance ---------- */

function Tile({
  label,
  value,
  note,
  href,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  href?: string;
}) {
  const body = (
    <>
      <small>{label}</small>
      <strong>{value}</strong>
      {note ? <span>{note}</span> : null}
    </>
  );
  return href ? (
    <a className={styles.tile} href={href}>
      {body}
    </a>
  ) : (
    <div className={styles.tile}>{body}</div>
  );
}

export function Glance({
  highlights,
  utilization,
  pipeline,
  outOfDate = false,
}: {
  highlights: WeekHighlights | null;
  utilization: UtilizationSnapshot | null;
  pipeline: PipelineState;
  /** Teamwork has not synced for over a day: say so instead of showing old numbers as current. */
  outOfDate?: boolean;
}) {
  // Teamwork figures read "Out of date" when the last sync is too old, so a stale zero never
  // looks like a real one; HubSpot reads "Unavailable" when it could not load.
  const teamwork = (value: string | null) => (outOfDate ? "Out of date" : (value ?? "Not set"));
  const trend =
    utilization && utilization.priorTotalMinutes
      ? ((utilization.totalMinutes - utilization.priorTotalMinutes) /
          utilization.priorTotalMinutes) *
        100
      : null;
  const open = openPipelineTotals(pipeline);
  return (
    <div className={styles.glance}>
      <Tile
        label="Hours logged last week"
        value={teamwork(utilization ? hours(utilization.totalMinutes) : null)}
        href="#section-projects"
        note={
          trend === null || outOfDate
            ? undefined
            : `${trend >= 0 ? "+" : "−"}${Math.abs(trend).toFixed(0)}% vs week before`
        }
      />
      <Tile
        label="Billable"
        value={teamwork(utilization ? percentText(utilization.team.billablePercent) : null)}
        href="#section-projects"
        note={
          outOfDate
            ? undefined
            : utilization && utilization.targetPercent !== null
              ? `target ${utilization.targetPercent}%`
              : "billable staff"
        }
      />
      <Tile
        label="Tasks finished last week"
        value={teamwork(highlights ? String(highlights.tasksCompleted) : null)}
        href="#section-wins"
      />
      <Tile
        label="Due this week"
        value={teamwork(highlights ? String(highlights.dueThisWeekCount) : null)}
        href="#section-calendar"
        note={
          highlights && !outOfDate ? (
            <>
              <b className={styles.overdue}>{highlights.overdueCount}</b> overdue
            </>
          ) : undefined
        }
      />
      <Tile
        label="Open pipeline"
        value={open ? compactMoney(open.amount) : pipeline.ok ? "Not set" : "Unavailable"}
        href="#section-pipeline"
        note={open ? `${open.deals} open deals` : undefined}
      />
    </div>
  );
}

/* ---------- Wins ---------- */

const TASKS_PER_PROJECT = 5;

/** Real deliverables first: "(log time)" tasks are time buckets, closed as a matter of routine. */
function deliverables(tasks: string[]): string[] {
  const counts = new Map<string, number>();
  for (const task of tasks) {
    if (/\(log time\)/i.test(task)) continue;
    counts.set(task, (counts.get(task) ?? 0) + 1);
  }
  // The same task finished on several items reads once, with a count.
  return [...counts].map(([task, count]) => (count > 1 ? `${task} ×${count}` : task));
}

export function Wins({
  highlights,
  pipeline,
  stale = null,
}: {
  highlights: WeekHighlights | null;
  pipeline: PipelineState;
  /** Last Teamwork sync when it is over a day old: Teamwork activity is not shown as last week's. */
  stale?: string | null;
}) {
  if (!highlights) return <Unavailable>Last week&apos;s activity could not be loaded.</Unavailable>;
  const won = pipeline.ok ? pipeline.wonLastWeek : null;
  if (stale)
    return (
      <div className={styles.wins}>
        <StaleNote synced={stale} what="finished tasks and projects" />
        {won?.deals.length ? (
          <p className={styles.greatWeek}>
            <strong>Great week!</strong> {won.deals.length} deal
            {won.deals.length === 1 ? "" : "s"} won
          </p>
        ) : null}
      </div>
    );
  const nothing =
    !highlights.tasksCompleted &&
    !highlights.projectsCompleted.length &&
    !highlights.projectsStarted.length &&
    !won?.deals.length;
  // Projects arrive busiest first.
  const leader = highlights.finishedByProject[0] ?? null;
  const busiest = Math.max(1, ...highlights.finishedByProject.map((p) => p.tasks.length));
  const milestones = [
    { label: "deals won", value: won?.deals.length ?? 0 },
    { label: "projects completed", value: highlights.projectsCompleted.length },
    { label: "projects kicked off", value: highlights.projectsStarted.length },
  ].filter((milestone) => milestone.value > 0);
  return (
    <div className={styles.wins}>
      <p className={styles.muted}>
        {dateLabel(highlights.lastWeekStart)} – {dateLabel(highlights.lastWeekEnd)}
      </p>
      {nothing ? <p className={styles.muted}>Nothing recorded last week.</p> : null}
      {/* Worth celebrating: a won deal or a finished project, read from the data, never assumed. */}
      {(won?.deals.length ?? 0) > 0 || highlights.projectsCompleted.length > 0 ? (
        <p className={styles.greatWeek}>
          <strong>Great week!</strong>{" "}
          {[
            won?.deals.length
              ? `${won.deals.length} deal${won.deals.length === 1 ? "" : "s"} won`
              : null,
            highlights.projectsCompleted.length
              ? `${highlights.projectsCompleted.length} project${highlights.projectsCompleted.length === 1 ? "" : "s"} completed`
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      ) : null}
      {highlights.tasksCompleted ? (
        <p className={styles.winHeadline}>
          <strong>
            {highlights.tasksCompleted} task{highlights.tasksCompleted === 1 ? "" : "s"} finished
          </strong>{" "}
          across {highlights.finishedByProject.length} project
          {highlights.finishedByProject.length === 1 ? "" : "s"}
          {leader ? (
            <>
              {" "}
              · most on <b>{leader.name}</b> ({leader.tasks.length})
            </>
          ) : null}
        </p>
      ) : null}
      {/* Only the counts worth saying out loud: a zero tile reads like a failure. */}
      {milestones.length ? (
        <ul className={styles.winStats} aria-label="Milestones last week">
          {milestones.map((milestone) => (
            <li key={milestone.label}>
              <strong>{milestone.value}</strong>
              <span>{milestone.label}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className={styles.winColumns}>
        {won && won.deals.length ? (
          <div>
            <h3>
              Deals won · {won.deals.length}
              {won.amount > 0 ? ` · ${money(won.amount)}` : ""}
            </h3>
            <ul className={styles.plainList}>
              {won.deals.map((deal) => (
                <li key={deal.id}>
                  {deal.name}{" "}
                  <small>{deal.amount === null ? "amount missing" : money(deal.amount)}</small>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {highlights.projectsCompleted.length ? (
          <div>
            <h3>Projects completed · {highlights.projectsCompleted.length}</h3>
            <ul className={styles.plainList}>
              {highlights.projectsCompleted.map((project) => (
                <li key={project.id}>
                  <a href={`/projects/${project.id}`}>{project.name}</a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {highlights.projectsStarted.length ? (
          <div>
            <h3>Projects kicked off · {highlights.projectsStarted.length}</h3>
            <ul className={styles.plainList}>
              {highlights.projectsStarted.map((project) => (
                <li key={project.id}>
                  <a href={`/projects/${project.id}`}>{project.name}</a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      {highlights.finishedByProject.length ? (
        <ul className={styles.winBoard} aria-label="Tasks finished by project">
          {highlights.finishedByProject.map((project) => {
            const done = deliverables(project.tasks);
            const logOnly = project.tasks.filter((task) => /\(log time\)/i.test(task)).length;
            return (
              <li key={project.id}>
                <span className={styles.winProject}>
                  <a href={`/projects/${project.id}`}>{project.name}</a>
                </span>
                <span className={styles.winBar} aria-hidden="true">
                  <span style={{ width: `${(project.tasks.length / busiest) * 100}%` }} />
                </span>
                <span className={styles.winCount}>
                  {project.tasks.length} task{project.tasks.length === 1 ? "" : "s"}
                </span>
                <span className={styles.winWork}>
                  {done.length
                    ? done.slice(0, TASKS_PER_PROJECT).join(" · ") +
                      (done.length > TASKS_PER_PROJECT
                        ? ` · +${done.length - TASKS_PER_PROJECT} more`
                        : "")
                    : "Time-logging tasks closed"}
                  {done.length && logOnly ? (
                    <small>
                      {" "}
                      · plus {logOnly} time-logging task{logOnly === 1 ? "" : "s"}
                    </small>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

/* ---------- This week by day ---------- */

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const TASKS_PER_DAY = 6;

export function weekDays(weekStart: string) {
  return DAY_NAMES.map((name, index) => {
    const date = new Date(`${weekStart}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + index);
    return { name, iso: date.toISOString().slice(0, 10) };
  });
}

export function WeekAhead({
  weekStart,
  highlights,
  teamworkBase,
  calendar,
  readOnly = false,
  stale = null,
}: {
  weekStart: string;
  highlights: WeekHighlights | null;
  teamworkBase: string | null;
  /** Calendar entries for each day, shown above that day's tasks. */
  calendar: PlacedCalendar["byDay"] | null;
  /** Last Teamwork sync when it is over a day old: the tasks due may be wrong. */
  stale?: string | null;
  /** Snapshot view: no confirm/remove buttons. */
  readOnly?: boolean;
}) {
  const due = highlights?.dueThisWeek ?? [];
  const days = weekDays(weekStart).map((day) => ({
    ...day,
    entries: calendar?.[day.iso] ?? [],
    tasks: due.filter((task) => task.dueDate === day.iso),
  }));
  const weekend = due.filter((task) => !days.some((day) => day.iso === task.dueDate));
  const taskLine = (task: DueTask) => (
    <li key={task.id}>
      {teamworkBase ? (
        <a href={`${teamworkBase}/app/tasks/${task.teamworkId}`} target="_blank" rel="noreferrer">
          {task.name}
        </a>
      ) : (
        <span>{task.name}</span>
      )}
      <small>
        {task.projectName} · {task.assignees.length ? task.assignees.join(", ") : "Unassigned"}
      </small>
    </li>
  );
  return (
    <div className={styles.weekAhead}>
      {stale ? <StaleNote synced={stale} what="the tasks due this week" /> : null}
      <h3>This week: calendar and Teamwork tasks due</h3>
      {!highlights ? (
        <Unavailable>This week&apos;s due dates could not be loaded.</Unavailable>
      ) : null}
      <div className={styles.days}>
        {days.map((day) => (
          <div key={day.iso} className={styles.day}>
            <header>
              <strong>{day.name}</strong>
              <small>{dateLabel(day.iso).replace(/, \d{4}$/, "")}</small>
              <span>{day.tasks.length}</span>
            </header>
            {day.entries.length ? (
              <ul className={styles.dayEntries}>
                {day.entries.map((entry) => (
                  <li key={entry.id}>
                    <CalendarEntryLine entry={entry} readOnly={readOnly} />
                  </li>
                ))}
              </ul>
            ) : null}
            {day.tasks.length ? (
              <ul>
                {day.tasks.slice(0, TASKS_PER_DAY).map(taskLine)}
                {day.tasks.length > TASKS_PER_DAY ? (
                  <li className={styles.moreTasks}>
                    <details>
                      <summary>+{day.tasks.length - TASKS_PER_DAY} more</summary>
                      <ul>{day.tasks.slice(TASKS_PER_DAY).map(taskLine)}</ul>
                    </details>
                  </li>
                ) : null}
              </ul>
            ) : (
              <p>No tasks due</p>
            )}
          </div>
        ))}
      </div>
      {weekend.length ? (
        <p className={styles.muted}>{weekend.length} more due over the weekend.</p>
      ) : null}
      {/* Print: one Mon–Fri table listing every task, calendar entries first. */}
      <table className={styles.printWeek}>
        <thead>
          <tr>
            {days.map((day) => (
              <th key={day.iso} scope="col">
                {day.name} {dateLabel(day.iso).replace(/, \d{4}$/, "")}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {days.map((day) => (
              <td key={day.iso}>
                {day.entries.map((entry) => (
                  <p key={entry.id} className={styles.printEntry}>
                    {entryLabel(entry)}
                  </p>
                ))}
                {day.tasks.map((task) => (
                  <p key={task.id}>
                    {task.name}
                    <small>
                      {" "}
                      · {task.projectName}
                      {task.assignees.length ? ` · ${task.assignees.join(", ")}` : ""}
                    </small>
                  </p>
                ))}
                {!day.entries.length && !day.tasks.length ? <p>—</p> : null}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      {weekend.length ? (
        <p className={styles.printOnly}>
          Weekend: {weekend.map((task) => `${task.name} (${task.projectName})`).join("; ")}
        </p>
      ) : null}
    </div>
  );
}

/* ---------- Pipeline ---------- */

/** Where the fallback sends people when the company's HubSpot board URL is not configured. */
const HUBSPOT_HOME = "https://app.hubspot.com/";

export function Pipeline({
  state,
  boardUrl,
}: {
  state: PipelineState;
  /** HubSpot deals board; null when HUBSPOT_PORTAL_ID is not set. */
  boardUrl: string | null;
}) {
  const goTo = boardUrl ? (
    <a className={styles.goTo} href={boardUrl} target="_blank" rel="noreferrer">
      Go to pipeline ↗
    </a>
  ) : null;
  if (!state.ok)
    return (
      <div className={styles.pipelines}>
        <div className={styles.sectionTools}>{goTo}</div>
        {/* A friendly fallback for the meeting screen; the reason stays one click away. */}
        <p className={styles.fallback}>
          The pipeline numbers can&apos;t load right now, so this part won&apos;t fill itself.{" "}
          <a href={boardUrl ?? HUBSPOT_HOME} target="_blank" rel="noreferrer">
            Walk through the pipeline in HubSpot ↗
          </a>
        </p>
        <details className={styles.fallbackDetail}>
          <summary>Why</summary>
          <p>{state.message}</p>
        </details>
      </div>
    );
  const { pipelines, excluded } = state.overview;
  return (
    <div className={styles.pipelines}>
      <div className={styles.sectionTools}>{goTo}</div>
      {!pipelines.length ? <p className={styles.muted}>HubSpot has no open deals.</p> : null}
      {pipelines.map((pipeline) => {
        const widest = Math.max(1, ...pipeline.stages.map((stage) => stage.amount));
        return (
          <div key={pipeline.id} className={styles.pipeline}>
            <h3>
              {pipeline.label}{" "}
              <small>
                {pipeline.openCount} open · {money(pipeline.amount)}
                {pipeline.unpriced ? ` + ${pipeline.unpriced} without an amount` : ""}
              </small>
            </h3>
            <table className={styles.stageTable}>
              <thead>
                <tr>
                  <th scope="col">Stage</th>
                  <th scope="col" className={styles.barCol}>
                    <span className={styles.srOnly}>Share</span>
                  </th>
                  <th scope="col">Deals</th>
                  <th scope="col">Amount</th>
                </tr>
              </thead>
              <tbody>
                {pipeline.stages.map((stage) => (
                  <tr key={stage.label}>
                    <td>{stage.label}</td>
                    <td className={styles.barCol} aria-hidden="true">
                      <span className={styles.bar}>
                        <span style={{ width: `${Math.max((stage.amount / widest) * 100, 2)}%` }} />
                      </span>
                    </td>
                    <td>{stage.count}</td>
                    <td>
                      {money(stage.amount)}
                      {stage.unpriced ? <small> · {stage.unpriced} no amount</small> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
      <p className={styles.muted}>
        {excluded.length
          ? `Not counted as open: ${excluded
              .map(
                (row) =>
                  `${row.stage} (${row.count} deal${row.count === 1 ? "" : "s"}, ${compactMoney(row.amount)})`,
              )
              .join("; ")}. `
          : ""}
        Read from HubSpot at {reportingTimestamp(state.loadedAt)}; refreshes every 10 minutes.
      </p>
    </div>
  );
}

/* ---------- Utilization ---------- */

export function changeText(
  person: Pick<UtilizationPerson, "billablePercent" | "priorBillablePercent">,
): string {
  if (person.billablePercent === null || person.priorBillablePercent === null) return "Not set";
  const points = person.billablePercent - person.priorBillablePercent;
  if (Math.abs(points) < 0.5) return "no change";
  return `${points > 0 ? "+" : "−"}${Math.abs(points).toFixed(0)} pts`;
}

/**
 * One bar per person on a shared hour scale: billable hours solid, other logged hours lighter,
 * and a tick at the hours expected that week.
 */
function UtilizationChart({ people, title }: { people: UtilizationPerson[]; title: string }) {
  const scale = Math.max(
    1,
    ...people.map((person) => Math.max(person.totalMinutes, person.expectedMinutes)),
  );
  const width = (minutes: number) => `${Math.min(100, (minutes / scale) * 100)}%`;
  return (
    <figure className={styles.utilChart}>
      <figcaption>
        <strong>{title}</strong>
        <span className={styles.utilKey} aria-hidden="true">
          <i data-part="billable" /> Billable <i data-part="other" /> Other logged{" "}
          <i data-part="expected" /> Expected
        </span>
      </figcaption>
      <ul>
        {people.map((person) => {
          const other = Math.max(0, person.totalMinutes - person.billableMinutes);
          const summary = person.totalMinutes
            ? `${hours(person.billableMinutes)} billable of ${hours(person.totalMinutes)} logged · ${percentText(person.billablePercent)}`
            : "No time logged";
          return (
            <li key={person.name}>
              <span className={styles.utilName}>{person.name}</span>
              <span
                className={styles.utilTrack}
                role="img"
                aria-label={`${person.name}: ${summary}; ${hours(person.expectedMinutes)} expected`}
              >
                <span
                  className={styles.utilBillable}
                  style={{ width: width(person.billableMinutes) }}
                />
                <span className={styles.utilOther} style={{ width: width(other) }} />
                {person.expectedMinutes ? (
                  <span
                    className={styles.utilExpected}
                    style={{ left: width(person.expectedMinutes) }}
                  />
                ) : null}
              </span>
              <span className={styles.utilValue}>{summary}</span>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

function PeopleTable({ people, caption }: { people: UtilizationPerson[]; caption: string }) {
  return (
    <table className={styles.utilTable}>
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Person</th>
          <th scope="col">Logged</th>
          <th scope="col">Billable h</th>
          <th scope="col">Billable %</th>
          <th scope="col">Expected</th>
          <th scope="col">Change vs week before</th>
        </tr>
      </thead>
      <tbody>
        {people.map((person) => (
          <tr key={person.personId}>
            <td>{person.name}</td>
            <td>{hours(person.totalMinutes)}</td>
            <td>{hours(person.billableMinutes)}</td>
            <td>{percentText(person.billablePercent)}</td>
            <td>{hours(person.expectedMinutes)}</td>
            <td>{changeText(person)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Utilization({
  data,
  stale = null,
}: {
  data: UtilizationSnapshot | null;
  /** Last Teamwork sync when it is over a day old: hours are not shown as last week's. */
  stale?: string | null;
}) {
  if (stale)
    return (
      <div className={styles.utilization}>
        <h3>Utilization</h3>
        <StaleNote synced={stale} what="logged hours" />
      </div>
    );
  if (!data) return <Unavailable>Utilization could not be loaded.</Unavailable>;
  const teamChange =
    data.team.billablePercent !== null && data.team.priorBillablePercent !== null
      ? data.team.billablePercent - data.team.priorBillablePercent
      : null;
  return (
    <div className={styles.utilization}>
      <h3>
        Utilization · week of {dateLabel(data.startDate)} – {dateLabel(data.endDate)}
      </h3>
      <p className={styles.utilTeam}>
        <strong>
          {data.team.billablePercent === null
            ? "Billable % not set: no hours logged"
            : `${percentText(data.team.billablePercent)} billable`}
        </strong>
        {data.targetPercent !== null ? <span> · target {data.targetPercent}%</span> : null}
        {teamChange !== null ? (
          <span>
            {" "}
            · {teamChange >= 0 ? "+" : "−"}
            {Math.abs(teamChange).toFixed(0)} pts vs week before
          </span>
        ) : null}
        <span>
          {" "}
          · {hours(data.team.totalMinutes)} logged of {hours(data.team.expectedMinutes)} expected
          (billable staff)
        </span>
      </p>
      {data.staff?.length ? <UtilizationChart people={data.staff} title="Billable staff" /> : null}
      {data.otherRoles?.length ? (
        <UtilizationChart
          people={data.otherRoles}
          title="Other roles (not counted in the team billable %)"
        />
      ) : null}
      {data.staff?.length || data.otherRoles?.length ? (
        <details className={styles.utilDetails}>
          <summary>Exact numbers</summary>
          {data.staff?.length ? <PeopleTable people={data.staff} caption="Billable staff" /> : null}
          {data.otherRoles?.length ? (
            <PeopleTable
              people={data.otherRoles}
              caption="Other roles (not counted in the team billable %)"
            />
          ) : null}
        </details>
      ) : null}
      <p className={styles.muted}>
        Billable ÷ logged hours, the same rule as <a href="/time-reporting">Time &amp; Payroll</a>.
        Sorted by billable %.
      </p>
    </div>
  );
}

/* ---------- Calendar: quick add, Long range, earlier notes ---------- */

export function CalendarSection({
  weekStart,
  calendar,
  longRange,
  earlierNotes,
  isAdmin,
  frozen = false,
}: {
  weekStart: string;
  /** Live calendar (null in a snapshot, or when it couldn't load). */
  calendar: CalendarState | null;
  /** Snapshot of a held meeting: show what was there, no adding or removing. */
  frozen?: boolean;
  longRange: CalendarEntry[];
  /** Free-text calendar notes saved before structured entries, shown read-only. */
  earlierNotes: { calendar: string; longRange: string };
  isAdmin: boolean;
}) {
  const earlier = [earlierNotes.calendar, earlierNotes.longRange].filter((text) => text.trim());
  return (
    <div className={styles.calendar}>
      {calendar ? (
        <CalendarQuickAdd
          categories={calendar.categories}
          team={calendar.team}
          defaultDate={weekStart}
        />
      ) : frozen ? null : (
        <Unavailable>The calendar could not be loaded.</Unavailable>
      )}
      <div>
        <h3>Long range</h3>
        {longRange.length ? (
          <ul className={styles.longRange}>
            {longRange.map((entry) => (
              <li key={entry.id}>
                <CalendarEntryLine entry={entry} withDates readOnly={frozen} />
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.muted}>Nothing planned after this week yet.</p>
        )}
      </div>
      {isAdmin && calendar?.review.length ? (
        <div>
          <h3>Needs review (Outlook)</h3>
          <p className={styles.muted}>
            These events couldn&apos;t be sorted automatically. Add them above with the right
            category and people.
          </p>
          <ul className={styles.longRange}>
            {calendar.review.map((item) => (
              <li key={item.id}>
                {item.subject || "Untitled event"}{" "}
                <small>
                  · {item.startDate}
                  {item.endDate && item.endDate !== item.startDate
                    ? ` – ${item.endDate}`
                    : ""} · {item.reason}
                </small>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {earlier.length ? (
        <div className={styles.earlierNotes}>
          <h3>Earlier notes</h3>
          {earlier.map((text, index) => (
            <p key={index}>{text}</p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
