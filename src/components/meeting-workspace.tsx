"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useId } from "react";
import { combineProjectForecasts } from "@/lib/reporting/forecast-position";
import { formatHoursUsed, hoursUsedPercent, MISSING } from "@/lib/reporting/labels";
import { dateLabel, hours, money, percent, reportingTimestamp } from "@/lib/reporting/format";
import {
  actionBoxSignals,
  filterMeetingProjects,
  forecastConfidence,
  groupMeetingProjects,
  issueCountFor,
  meetingIssueItems,
  meetingIssuesText,
  meetingProjectGroup,
  meetingTaskComplete,
  profitText,
  signedHoursVariance,
  type MeetingGroupKey,
  type MeetingProject,
  type MeetingStage,
  type MeetingTask,
  type meetingWindow,
} from "@/lib/reporting/mmm-report";
import { projectDisplayName } from "@/lib/reporting/project-number";
import {
  projectIssuesHref,
  type MeetingCompanyIssue,
  type MeetingReportingIssue,
} from "@/lib/reporting/reporting-issues";
import styles from "@/app/mmm/mmm.module.css";

/** Profit reads in the profit colour, a loss in the loss colour; a missing figure stays plain. */
function profitClass(value: string | number | null | undefined): string | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return undefined;
  return parsed < 0 ? styles.loss : styles.profit;
}

function amount(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

type ForecastFigures = {
  revenue: number | null;
  cost: number | null;
  actualCost: number | null;
  remainingCost: number | null;
  profit: number | null;
  margin: number | null;
  provisional: boolean;
  detail?: string;
};

function projectForecast(project: MeetingProject): ForecastFigures | null {
  const metrics = project.metrics;
  const revenue = amount(metrics?.clientFee);
  if (!metrics || revenue === null) return null;
  const actual = amount(metrics.actualTotalCost);
  const cost = amount(metrics.forecastCost);
  return {
    revenue,
    cost,
    actualCost: actual,
    remainingCost: cost === null || actual === null ? null : Math.max(cost - actual, 0),
    profit: amount(metrics.forecastProfit),
    margin: amount(metrics.forecastMarginPercent),
    provisional: metrics.isProvisional,
  };
}

/** The four forecast numbers as plain text, with one neutral bar: cost so far of projected cost. */
function ForecastSummary({ figures }: { figures: ForecastFigures }) {
  const share =
    figures.actualCost !== null && figures.cost !== null && figures.cost > 0
      ? Math.max(0, Math.min(figures.actualCost / figures.cost, 1))
      : null;
  return (
    <div className={styles.forecast}>
      <dl className={styles.forecastFigures}>
        <div>
          <dt>Current costs</dt>
          <dd>{money(figures.actualCost)}</dd>
        </div>
        <div>
          <dt>Estimated remaining costs</dt>
          <dd>{money(figures.remainingCost)}</dd>
        </div>
        <div>
          <dt>Projected profit</dt>
          <dd>{profitText(figures.profit)}</dd>
        </div>
        <div>
          <dt>Forecast margin</dt>
          <dd>{percent(figures.margin)}</dd>
        </div>
      </dl>
      {share !== null ? (
        <div
          className={styles.costBar}
          role="img"
          aria-label={`Cost so far ${money(figures.actualCost)} of ${money(figures.cost)} projected total cost`}
        >
          <span style={{ width: `${share * 100}%` }} />
        </div>
      ) : null}
      <p className={styles.forecastNote}>
        Cost so far {money(figures.actualCost)} of {money(figures.cost)} projected total cost ·
        Client fee {money(figures.revenue)}
        {figures.provisional ? " · Provisional: missing inputs may increase costs" : ""}
        {figures.detail ? ` · ${figures.detail}` : ""}
      </p>
    </div>
  );
}

/** One-line, plain-language status for a work group. Missing values are said, never shown as 0. */
function workGroupStatus(stage: MeetingStage): string {
  const allDone = stage.tasks.length > 0 && stage.completed === stage.tasks.length;
  // Unbudgeted Admin is tracked as its share of the project, not against an estimate.
  if (stage.unbudgeted)
    return stage.sharePercent === null
      ? "No budget · tracked as a share of hours"
      : `No budget · ${Math.round(stage.sharePercent)}% of project hours`;
  if (stage.estimatedMinutes === null || stage.estimatedMinutes === 0)
    return `No estimate · ${hours(stage.loggedMinutes)} logged`;
  const over = stage.loggedMinutes - stage.estimatedMinutes;
  if (over > 0) return `${hours(over)} over estimate`;
  if (allDone) return `Done · ${hours(-over)} under estimate`;
  if (stage.remainingMinutes === null) return "Remaining hours unknown";
  const openTasks = stage.tasks.length - stage.completed;
  if (stage.remainingMinutes === 0 && openTasks > 0)
    return `Estimate used up · ${openTasks} task${openTasks === 1 ? "" : "s"} open`;
  return `${hours(stage.remainingMinutes)} remaining`;
}

// Hours for each work group on one shared scale: logged time (blue, Navy past the estimate),
// remaining estimate (hatched) and a marker at the estimate. Task progress sits beside it.
function WorkGroupChart({ stages }: { stages: MeetingStage[] }) {
  if (!stages.length) return <p className={styles.muted}>No work groups for this project.</p>;
  const scale = Math.max(
    1,
    ...stages.map((stage) =>
      Math.max(
        stage.estimatedMinutes ?? 0,
        stage.loggedMinutes + (stage.remainingMinutes ?? 0),
        stage.forecastMinutes ?? 0,
      ),
    ),
  );
  const pct = (minutes: number) => `${Math.max(0, Math.min(minutes / scale, 1)) * 100}%`;
  return (
    <div className={styles.groupChart}>
      <div className={styles.groupLegend} aria-hidden="true">
        <span data-key="logged">Logged</span>
        <span data-key="over">Over estimate</span>
        <span data-key="remaining">Remaining estimate</span>
        <span data-key="marker">Estimate</span>
      </div>
      {stages.map((stage) => {
        const estimate = stage.estimatedMinutes;
        const withinEstimate =
          estimate === null ? stage.loggedMinutes : Math.min(stage.loggedMinutes, estimate);
        const over = estimate === null ? 0 : Math.max(stage.loggedMinutes - estimate, 0);
        const remaining = stage.remainingMinutes ?? 0;
        const status = workGroupStatus(stage);
        const taskShare = stage.tasks.length ? stage.completed / stage.tasks.length : 0;
        return (
          <div className={styles.groupRow} key={stage.name}>
            <div className={styles.groupName}>
              <strong>{stage.label}</strong>
              <small>
                {stage.tasks.length
                  ? `${stage.completed} of ${stage.tasks.length} task${stage.tasks.length === 1 ? "" : "s"} done`
                  : "No tasks"}
              </small>
              <span className={styles.groupTasks} aria-hidden="true">
                <span style={{ width: `${taskShare * 100}%` }} />
              </span>
            </div>
            <div
              className={styles.groupTrack}
              role="img"
              aria-label={
                stage.unbudgeted
                  ? `${stage.label}: ${hours(stage.loggedMinutes)} logged. ${status}.`
                  : `${stage.label}: ${hours(stage.loggedMinutes)} logged of ${hours(estimate)} estimated, ${hours(stage.remainingMinutes)} remaining. ${status}.`
              }
            >
              <span className={styles.groupLogged} style={{ width: pct(withinEstimate) }} />
              {over > 0 ? (
                <span
                  className={styles.groupOver}
                  style={{ left: pct(withinEstimate), width: pct(over) }}
                />
              ) : null}
              {remaining > 0 ? (
                <span
                  className={styles.groupRemaining}
                  style={{ left: pct(stage.loggedMinutes), width: pct(remaining) }}
                />
              ) : null}
              {estimate ? (
                <span className={styles.groupMarker} style={{ left: pct(estimate) }} />
              ) : null}
            </div>
            <div className={styles.groupStatus}>
              <strong>
                {hours(stage.loggedMinutes)}{" "}
                <small>{stage.unbudgeted ? "logged" : <>of {hours(estimate)}</>}</small>
              </strong>
              <span>{status}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export type TaskFilter = "open" | "overdue" | "week" | "estimate" | "used" | "all";

type MeetingPeriod = { today: string; weekStart: string; weekEnd: string };

function estimateUsedUp(task: MeetingTask) {
  return (
    !!task.isCanonicalHolder &&
    !task.isOutsourced &&
    !task.isBranchComplete &&
    !meetingTaskComplete(task) &&
    (task.countedEstimatedMinutes ?? 0) > 0 &&
    (task.branchLoggedMinutes ?? 0) >= (task.countedEstimatedMinutes ?? 0)
  );
}

function taskMatchesFilter(
  task: MeetingTask,
  filter: TaskFilter,
  needsEstimate: Set<string>,
  period: MeetingPeriod,
) {
  const open = !meetingTaskComplete(task);
  if (filter === "all") return true;
  if (filter === "open") return open;
  if (filter === "overdue") return open && !!task.dueDate && task.dueDate < period.today;
  if (filter === "week")
    return (
      open && !!task.dueDate && task.dueDate >= period.weekStart && task.dueDate <= period.weekEnd
    );
  if (filter === "estimate") return needsEstimate.has(task.id);
  return estimateUsedUp(task);
}

const TASK_FILTERS: Array<{ key: TaskFilter; label: string }> = [
  { key: "open", label: "Open" },
  { key: "overdue", label: "Overdue" },
  { key: "week", label: "Due this week" },
  { key: "estimate", label: "Needs estimate" },
  { key: "used", label: "Estimate used up" },
  { key: "all", label: "All tasks" },
];

/** The one row of task filters, each with its count. Choosing one opens the task review. */
function TaskFilterButtons({
  project,
  period,
  filter,
  open,
  onFilter,
}: {
  project: MeetingProject;
  period: MeetingPeriod;
  filter: TaskFilter;
  open: boolean;
  onFilter: (filter: TaskFilter) => void;
}) {
  const needsEstimate = new Set(project.missingEstimateTasks.map((task) => task.id));
  return (
    <div className={styles.taskChips} role="group" aria-label="Show tasks">
      {TASK_FILTERS.map((chip) => {
        const count = project.tasks.filter((task) =>
          taskMatchesFilter(task, chip.key, needsEstimate, period),
        ).length;
        return (
          <button
            key={chip.key}
            type="button"
            className={styles.taskChip}
            aria-pressed={open && filter === chip.key}
            onClick={() => onFilter(chip.key)}
          >
            {chip.label}{" "}
            <span className={chip.key === "overdue" && count > 0 ? styles.overdue : undefined}>
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function TaskDetail({
  project,
  teamworkBase,
  period,
  filter,
}: {
  project: MeetingProject;
  teamworkBase: string | null;
  period: MeetingPeriod;
  filter: TaskFilter;
}) {
  const today = period.today;
  const [taskQuery, setTaskQuery] = useState("");
  const query = taskQuery.trim().toLowerCase();
  const needsEstimate = new Set(project.missingEstimateTasks.map((task) => task.id));
  const visible = project.tasks.filter(
    (task) =>
      taskMatchesFilter(task, filter, needsEstimate, period) &&
      (!query ||
        [task.name, task.taskListName, task.group, ...task.assignees]
          .join(" ")
          .toLowerCase()
          .includes(query)),
  );
  const byId = new Map(project.tasks.map((row) => [row.id, row]));
  const depth = (task: MeetingTask) => {
    let level = 0,
      parent = task.parentTaskId;
    const seen = new Set([task.id]);
    while (parent && byId.has(parent) && !seen.has(parent)) {
      seen.add(parent);
      level++;
      parent = byId.get(parent)!.parentTaskId;
    }
    return Math.min(level, 4);
  };
  // Keep children beside their parents; cycle/orphan records remain visible.
  const ordered: MeetingTask[] = [];
  const visited = new Set<string>();
  const visit = (task: MeetingTask) => {
    if (visited.has(task.id)) return;
    visited.add(task.id);
    ordered.push(task);
    visible.filter((child) => child.parentTaskId === task.id).forEach(visit);
  };
  visible
    .filter((task) => !visible.some((parent) => parent.id === task.parentTaskId))
    .forEach(visit);
  visible.forEach(visit);
  return (
    <>
      <div className={styles.taskControls}>
        <label>
          Find a task or assignee
          <input
            value={taskQuery}
            onChange={(event) => setTaskQuery(event.target.value)}
            placeholder="Task, work group, list, or person"
          />
        </label>
        <span>
          Showing {visible.length} of {project.tasks.length} tasks
        </span>
      </div>
      <div className="table-wrap">
        <table className={`data-table ${styles.taskTable}`}>
          <caption className={styles.caption}>
            Task detail · logged hours belong to each task only; parent and subtask time is not
            repeated.
          </caption>
          <thead>
            <tr>
              <th>Task / assignee</th>
              <th>Status / due</th>
              <th>Internal estimate</th>
              <th>Logged</th>
              <th>Estimated remaining</th>
            </tr>
          </thead>
          <tbody>
            {ordered.map((task) => {
              const complete = meetingTaskComplete(task);
              const overdue = !complete && !!task.dueDate && task.dueDate < today;
              const holder = task.isCanonicalHolder && !task.isOutsourced;
              return (
                <tr key={task.id}>
                  <td>
                    <div style={{ paddingLeft: `${depth(task) * 0.85}rem` }}>
                      {teamworkBase ? (
                        <a
                          href={`${teamworkBase}/app/tasks/${task.teamworkId}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <strong>{task.name}</strong>
                        </a>
                      ) : (
                        <strong>{task.name}</strong>
                      )}
                      <small>
                        {task.group} · {task.taskListName}
                      </small>
                      <small>{task.assignees.join(", ") || "No assignment recorded"}</small>
                    </div>
                  </td>
                  <td>
                    {complete ? "Complete" : overdue ? <strong>Open · overdue</strong> : "Open"}
                    <small>{dateLabel(task.dueDate)}</small>
                  </td>
                  <td>
                    {needsEstimate.has(task.id) ? (
                      <strong>Needs estimate</strong>
                    ) : !task.metricsAvailable ? (
                      <>
                        {task.ownEstimatedMinutes === null || task.ownEstimatedMinutes === undefined
                          ? MISSING
                          : hours(task.ownEstimatedMinutes)}
                        <small>From Teamwork · not yet calculated</small>
                      </>
                    ) : task.isOutsourced ? (
                      "Vendor work"
                    ) : holder ? (
                      hours(task.countedEstimatedMinutes)
                    ) : task.coveredByTaskId ? (
                      "Included in parent estimate"
                    ) : project.tasks.some((child) => child.parentTaskId === task.id) ? (
                      "See subtasks"
                    ) : (
                      "No estimate"
                    )}
                  </td>
                  <td>
                    {hours(task.ownLoggedMinutes)}
                    <small>{hours(task.lastWeekMinutes)} last week</small>
                  </td>
                  <td>
                    {!task.metricsAvailable
                      ? task.ownEstimatedMinutes === null || task.ownEstimatedMinutes === undefined
                        ? MISSING
                        : hours(Math.max(task.ownEstimatedMinutes - task.ownLoggedMinutes, 0))
                      : holder
                        ? hours(task.isBranchComplete ? 0 : task.remainingMinutes)
                        : "—"}
                    {holder && !task.isBranchComplete && (task.remainingMinutes ?? 0) === 0 ? (
                      <small>Estimate used; review remaining effort</small>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!visible.length ? <p className="empty-panel">No tasks match these filters.</p> : null}
    </>
  );
}

/** A right-pointing arrow that turns down when its section is open. */
function Arrow({ open }: { open: boolean }) {
  return (
    <span className={styles.arrow} data-open={open} aria-hidden="true">
      <svg viewBox="0 0 16 16" width="14" height="14">
        <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
    </span>
  );
}

/** Signals that only mean the figures predate recent Teamwork changes. */
const STALE_SIGNAL_KEYS: readonly string[] = ["taskListChanged", "newTasks", "syncNewer"];

const GROUP_BOX_TITLES: Record<MeetingGroupKey, string> = {
  action: "Action needed",
  review: "Review",
  onTrack: "No current flags",
};

function ReportingIssuesSection({
  project,
  issues,
  isAdmin,
}: {
  project: MeetingProject;
  issues: MeetingReportingIssue[];
  isAdmin: boolean;
}) {
  return (
    <section className={styles.panel} aria-label="Reporting issues">
      <div className={styles.panelHeading}>
        <h4>Reporting issues ({issues.length})</h4>
        {isAdmin ? (
          <Link className={styles.inlineLink} href={projectIssuesHref(project.id)}>
            View in Reporting Issues
          </Link>
        ) : null}
      </div>
      <ul className={styles.issueLines}>
        {issues.map((issue) => (
          <li key={issue.id}>
            <span>
              <strong>{issue.title}</strong>
              {issue.context ? <small> · {issue.context}</small> : null} — {issue.action}
            </span>
            {issue.teamworkUrl ? (
              <a href={issue.teamworkUrl} target="_blank" rel="noreferrer">
                Fix in Teamwork ↗
              </a>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProjectBody({
  project,
  group,
  issues,
  isAdmin,
  teamworkBase,
  period,
  reviewOpen,
  reviewFilter,
  onToggleReview,
  onFilter,
}: {
  project: MeetingProject;
  group: MeetingGroupKey;
  issues: MeetingReportingIssue[] | null;
  isAdmin: boolean;
  teamworkBase: string | null;
  period: MeetingPeriod;
  reviewOpen: boolean;
  reviewFilter: TaskFilter;
  onToggleReview: () => void;
  onFilter: (filter: TaskFilter) => void;
}) {
  const outlook = projectForecast(project);
  const boxSignals = actionBoxSignals(project, issues === null ? null : issues.length);
  // Signals that only say the figures are older than Teamwork collapse into one short note.
  const stale = boxSignals.filter((signal) => signal.key && STALE_SIGNAL_KEYS.includes(signal.key));
  const discuss = boxSignals.filter(
    (signal) => !signal.key || !STALE_SIGNAL_KEYS.includes(signal.key),
  );
  const costShare =
    outlook && outlook.actualCost !== null && outlook.cost !== null && outlook.cost > 0
      ? Math.max(0, Math.min(outlook.actualCost / outlook.cost, 1))
      : null;
  return (
    <div className={styles.projectBody} id={`meeting-${project.id}`}>
      <div className={styles.bodyCompact}>
        <section aria-label="Discussion points">
          <h4>{GROUP_BOX_TITLES[group]}</h4>
          {discuss.length ? (
            <ul className={styles.discussList}>
              {discuss.map((signal) => (
                <li key={signal.label}>
                  {signal.key === "overdue" ? (
                    <>
                      <span className={styles.overdue}>{project.overdueTasks}</span> overdue task
                      {project.overdueTasks === 1 ? "" : "s"}
                    </>
                  ) : (
                    signal.label
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.muted}>
              {group === "onTrack" ? "Nothing flagged." : "See the task review below."}
            </p>
          )}
          {stale.length ? (
            <p className={styles.staleNote}>
              Teamwork has changed since these figures were calculated; they update at the next
              calculation.
            </p>
          ) : null}
        </section>
        <section aria-label="Cost so far">
          <h4>Cost so far</h4>
          {outlook ? (
            <>
              <p className={styles.costLine}>
                <strong>{money(outlook.actualCost)}</strong> of {money(outlook.cost)} projected ·{" "}
                {money(outlook.remainingCost)} still to spend
              </p>
              {costShare !== null ? (
                <div
                  className={styles.costBar}
                  role="img"
                  aria-label={`Cost so far ${money(outlook.actualCost)} of ${money(outlook.cost)} projected total cost`}
                >
                  <span style={{ width: `${costShare * 100}%` }} />
                </div>
              ) : null}
              <p className={styles.costNote}>
                Client fee {money(outlook.revenue)}
                {outlook.provisional ? " · provisional: missing inputs may raise costs" : ""}
              </p>
            </>
          ) : (
            <p className={styles.muted}>
              {project.metrics
                ? "No client fee recorded, so profit can't be forecast."
                : "Not calculated yet."}
            </p>
          )}
        </section>
      </div>

      <p className={styles.activityLine}>
        <span>
          <b>Last week</b> {hours(project.lastWeekMinutes)} logged · {project.completedLastWeek}{" "}
          done
        </span>
        <span>
          <b>This week</b> {project.dueThisWeek} due ·{" "}
          <span className={project.overdueTasks ? styles.overdue : undefined}>
            {project.overdueTasks}
          </span>{" "}
          overdue
        </span>
        <span>
          <b>Left</b>{" "}
          {project.remainingMinutes === null ? "no tasks yet" : hours(project.remainingMinutes)} of
          estimate
        </span>
        {project.unallocatedMinutes > 0 ? (
          <span>{hours(project.unallocatedMinutes)} logged without a task</span>
        ) : null}
      </p>

      {issues?.length ? (
        <ReportingIssuesSection project={project} issues={issues} isAdmin={isAdmin} />
      ) : null}

      <section aria-label="Work-group progress">
        <h4>Work-group progress</h4>
        <WorkGroupChart stages={project.stages} />
      </section>

      <section className={styles.taskReview} data-open={reviewOpen} aria-label="Task review">
        <div className={styles.taskReviewHeader}>
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={reviewOpen}
            aria-controls={`task-review-${project.id}`}
            onClick={onToggleReview}
          >
            <Arrow open={reviewOpen} />
            {reviewOpen ? "Hide task review" : "Show task review"}
          </button>
          <TaskFilterButtons
            project={project}
            period={period}
            filter={reviewFilter}
            open={reviewOpen}
            onFilter={onFilter}
          />
        </div>
        {/* Kept in the page while hidden so printing shows every open project's tasks. */}
        <div id={`task-review-${project.id}`} className={styles.taskReviewBody}>
          <TaskDetail
            project={project}
            teamworkBase={teamworkBase}
            period={period}
            filter={reviewFilter}
          />
        </div>
      </section>
      <p className={styles.freshness}>
        Data as of {reportingTimestamp(project.lastSyncedAt)} · Forecast calculated:{" "}
        {reportingTimestamp(project.metrics?.calculatedAt)}
      </p>
    </div>
  );
}

/** Distinct issue titles, at most two, so the company-wide note stays on one line. */
function companyIssueSummary(issues: readonly MeetingCompanyIssue[]): string {
  const titles = [...new Set(issues.map((issue) => issue.title))];
  const shown = titles.slice(0, 2).join("; ");
  return titles.length > 2 ? `${shown}; +${titles.length - 2} more` : shown;
}

type OpenState = { projects: string[]; taskReviews: string[] };

function readOpenState(key: string): OpenState | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const list = (value: unknown) =>
      Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    return { projects: list(record.projects), taskReviews: list(record.taskReviews) };
  } catch {
    return null;
  }
}

function writeOpenState(key: string, state: OpenState) {
  try {
    window.localStorage.setItem(key, JSON.stringify(state));
  } catch {
    /* Storage can be unavailable (private windows, blocked site data); state stays in memory. */
  }
}

const toggled = (set: Set<string>, id: string) => {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
};

export function MeetingWorkspace({
  projects,
  window: period,
  teamworkBase,
  reportingIssues = null,
  companyIssues = null,
  isAdmin = false,
  userId = null,
  embedded = false,
  compact = false,
}: {
  projects: MeetingProject[];
  window: ReturnType<typeof meetingWindow>;
  teamworkBase: string | null;
  /** Open reporting issues per project id (Reporting Issues "Needs Attention"); null if unavailable. */
  reportingIssues?: Record<string, MeetingReportingIssue[]> | null;
  /** Reporting issues not tied to one project; null if unavailable. */
  companyIssues?: MeetingCompanyIssue[] | null;
  /** Reporting Issues is admin-only, so links to it are shown to admins only. */
  isAdmin?: boolean;
  userId?: string | null;
  /**
   * Shown inside All-Hands (Project updates): no page title of its own, and the
   * Profit Forecast only appears when the meeting filters narrow the list (otherwise it would
   * repeat the Overview's forecast for the same projects).
   */
  embedded?: boolean;
  /**
   * Company Overview: only the filters and the project list. The page above already shows the
   * summary, hours and forecast, so the title, This week strip and forecast are left out.
   */
  compact?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [owner, setOwner] = useState("ALL");
  const [client, setClient] = useState("ALL");
  const [focus, setFocus] = useState("ALL");
  const [sort, setSort] = useState("PRIORITY");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [openReviews, setOpenReviews] = useState<Set<string>>(new Set());
  const [reviewFilters, setReviewFilters] = useState<Record<string, TaskFilter>>({});
  const [hydrated, setHydrated] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);
  const storageKey = `mmm-open:v1:${userId ?? "anonymous"}`;

  // Open projects and task reviews are remembered across reloads, per user.
  // Read after the first paint so the server and client render the same closed list first.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const saved = readOpenState(storageKey);
      if (saved) {
        setExpanded(new Set(saved.projects));
        setOpenReviews(new Set(saved.taskReviews));
      }
      setHydrated(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [storageKey]);
  useEffect(() => {
    if (!hydrated) return;
    writeOpenState(storageKey, { projects: [...expanded], taskReviews: [...openReviews] });
  }, [hydrated, storageKey, expanded, openReviews]);

  // An open project's header sticks below the app header while its contents scroll.
  useEffect(() => {
    const update = () => {
      const header = document.querySelector<HTMLElement>(".app-header");
      const position = header ? getComputedStyle(header).position : "";
      const offset =
        header && (position === "sticky" || position === "fixed") ? header.offsetHeight : 0;
      document.documentElement.style.setProperty("--mmm-sticky-top", `${offset}px`);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  // Bring a newly opened project into view, its header at the top when the contents are long.
  useEffect(() => {
    if (!focusId) return;
    const frame = requestAnimationFrame(() => {
      const row = document.getElementById(`meeting-row-${focusId}`);
      if (!row) return;
      const rect = row.getBoundingClientRect();
      const stickyTop =
        Number.parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue("--mmm-sticky-top"),
        ) || 0;
      if (rect.top < stickyTop || rect.top > window.innerHeight * 0.5) {
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({
          top: Math.max(rect.top + window.scrollY - stickyTop - 12, 0),
          behavior: reduce ? "auto" : "smooth",
        });
      }
      setFocusId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [focusId, expanded]);

  const issueCounts = useMemo(
    () =>
      reportingIssues
        ? new Map(projects.map((p) => [p.id, reportingIssues[p.id]?.length ?? 0]))
        : null,
    [projects, reportingIssues],
  );
  const issuesFor = (id: string): MeetingReportingIssue[] | null =>
    reportingIssues ? (reportingIssues[id] ?? []) : null;
  const groupOf = (project: MeetingProject) =>
    meetingProjectGroup(project, issueCountFor(project.id, issueCounts));
  const visible = useMemo(
    () =>
      filterMeetingProjects(projects, {
        query,
        owner,
        client,
        focus,
        sort,
        reportingIssueCounts: issueCounts,
      }),
    [projects, query, owner, client, focus, sort, issueCounts],
  );
  const groups = groupMeetingProjects(visible, issueCounts);
  const owners = [...new Set(projects.map((p) => p.owner ?? "Unassigned"))].sort();
  const clients = [...new Set(projects.map((p) => p.companyName ?? "No client"))].sort();
  const openTasks = visible.reduce((sum, p) => sum + p.tasks.length - p.completedTasks, 0);
  const overdue = visible.reduce((sum, p) => sum + p.overdueTasks, 0);
  const knownHours = visible.filter((p) => p.forecastMinutes !== null);
  const needsDiscussion = visible.filter((p) => groupOf(p) !== "onTrack");
  const actionNeeded = visible.filter((p) => groupOf(p) === "action");
  const dueThisWeek = visible.reduce((sum, p) => sum + p.dueThisWeek, 0);
  const loggedMinutes = visible.reduce((sum, p) => sum + (p.metrics?.loggedMinutes ?? 0), 0);
  const estimatedMinutes = visible.reduce(
    (sum, p) => sum + (p.metrics?.canonicalEstimatedMinutes ?? 0),
    0,
  );
  // Each project counted once: fully costed, provisional, or without a forecast.
  const confidence = forecastConfidence(visible);
  // Same rule as Company Overview: only projects with a fee, current costs and forecast cost are
  // combined, so revenue − forecast cost equals the stated profit; the rest are counted.
  const combined = combineProjectForecasts(visible.flatMap((p) => (p.metrics ? [p.metrics] : [])));
  const meetingForecast: ForecastFigures | null = combined
    ? {
        revenue: combined.revenue,
        cost: combined.forecastCost,
        actualCost: combined.actualCost,
        remainingCost: combined.remainingCost,
        profit: combined.profit,
        margin: combined.margin,
        provisional: combined.provisionalCount > 0,
        detail: `${combined.includedCount} of ${visible.length} projects${
          visible.length - combined.includedCount
            ? `; ${visible.length - combined.includedCount} excluded: not calculated, or fee or costs missing`
            : ""
        }`,
      }
    : null;
  const meetingPulse = !visible.length
    ? "No active projects match these filters."
    : actionNeeded.length
      ? `${actionNeeded.length} project${actionNeeded.length === 1 ? " needs" : "s need"} action this week${overdue ? `, with ${overdue} overdue task${overdue === 1 ? "" : "s"}` : ""}.`
      : needsDiscussion.length
        ? `No urgent actions; ${needsDiscussion.length} project${needsDiscussion.length === 1 ? " has" : "s have"} inputs or estimates to review.`
        : "Every project shown is on track with no current flags.";
  const oldestCalculation = projects
    .map((p) => p.metrics?.calculatedAt)
    .filter((value): value is Date => !!value)
    .sort((a, b) => a.getTime() - b.getTime())[0];
  const toggleProject = (id: string) => {
    const opening = !expanded.has(id);
    setExpanded((previous) => toggled(previous, id));
    if (opening) setFocusId(id);
  };
  const showTasks = (id: string, filter: TaskFilter) => {
    setReviewFilters((previous) => ({ ...previous, [id]: filter }));
    setOpenReviews((previous) => new Set(previous).add(id));
  };
  const reset = () => {
    setQuery("");
    setOwner("ALL");
    setClient("ALL");
    setFocus("ALL");
    setSort("PRIORITY");
  };
  const filtered = query.trim() !== "" || owner !== "ALL" || client !== "ALL" || focus !== "ALL";
  const printMeetingReport = () => {
    setExpanded(new Set(visible.map((project) => project.id)));
    // Inside the Overview, the meeting print leaves out the Overview summary above it.
    document.body.dataset.printing = "meeting";
    const done = () => {
      delete document.body.dataset.printing;
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  };
  const howToId = useId();
  const Wrapper = embedded ? "section" : "main";
  return (
    <Wrapper
      id={embedded ? "meeting" : undefined}
      aria-label={embedded ? "Outstanding work on active projects" : undefined}
      className={`${embedded ? "" : "shell shell--wide "}executive-dashboard mmm-report forecast-palette ${styles.workspace}`}
    >
      {compact ? null : embedded ? (
        <section className={`report-titlebar ${styles.embeddedTitle}`}>
          <div className="report-titlebar__copy">
            <h2>Outstanding work</h2>
            <p>
              What is left to do on each active project, what is coming up, and where each project
              is projected to finish.
            </p>
            <small>
              Week of {dateLabel(period.weekStart)} · reviewed as of {dateLabel(period.today)}
            </small>
          </div>
          <div className="report-titlebar__actions">
            <button className="button button--secondary" onClick={printMeetingReport}>
              Print outstanding work
            </button>
          </div>
        </section>
      ) : (
        <>
          <div className="breadcrumb">
            <Link href="/dashboard">Company Overview</Link>
            <span>/</span>
            <span>Outstanding work</span>
          </div>
          <section className="report-titlebar report-titlebar--executive">
            <div className="report-titlebar__copy">
              <h1>Outstanding work</h1>
              <p>
                What needs attention, what is coming up, and where each project is projected to
                finish.
              </p>
              <small>
                Week of {dateLabel(period.weekStart)} · reviewed as of {dateLabel(period.today)}
              </small>
            </div>
            <div className="report-titlebar__actions">
              <Link className="button button--secondary" href="/dashboard">
                Company Overview
              </Link>
              <button className="button button--secondary" onClick={printMeetingReport}>
                Print outstanding work
              </button>
            </div>
          </section>
        </>
      )}
      {compact ? null : (
        <p className={styles.freshness}>
          Oldest project calculation: {reportingTimestamp(oldestCalculation)}. Each project shows
          its own sync and calculation times. Last week means {dateLabel(period.lastWeekStart)}–
          {dateLabel(period.lastWeekEnd)}.
        </p>
      )}
      {companyIssues === null || reportingIssues === null ? (
        <p className={styles.companyIssues}>
          Reporting issues could not be loaded, so they are not shown or counted here.
        </p>
      ) : null}
      {companyIssues?.length ? (
        <p className={styles.companyIssues}>
          {companyIssues.length} company-wide reporting issue
          {companyIssues.length === 1 ? "" : "s"}: {companyIssueSummary(companyIssues)}
          {isAdmin ? (
            <>
              {" "}
              – <Link href="/teamwork-issues?view=HOSTING">view</Link>
            </>
          ) : null}
        </p>
      ) : null}
      {compact ? null : (
        <section className="company-pulse company-pulse--executive" aria-label="Meeting summary">
          <div className="company-pulse__summary">
            <p className="eyebrow">This week</p>
            <h2>{meetingPulse}</h2>
            {needsDiscussion.length && focus !== "ATTENTION" ? (
              <button
                type="button"
                className={styles.pulseLink}
                onClick={() => setFocus("ATTENTION")}
              >
                Show {needsDiscussion.length} project{needsDiscussion.length === 1 ? "" : "s"} to
                discuss
              </button>
            ) : null}
          </div>
          <div className="company-pulse__stat">
            <span>Projects to discuss</span>
            <strong>
              {needsDiscussion.length} of {visible.length}
            </strong>
            <small>
              {actionNeeded.length} need action · {projects.length} active in total
            </small>
          </div>
          <div className="company-pulse__stat">
            <span>Open tasks</span>
            <strong>{openTasks}</strong>
            <small>
              {overdue} overdue · {dueThisWeek} due this week
            </small>
          </div>
          <div className="company-pulse__stat">
            <span>Hours used</span>
            <strong>{formatHoursUsed(hoursUsedPercent(loggedMinutes, estimatedMinutes))}</strong>
            <small>
              {hours(loggedMinutes)} of {hours(estimatedMinutes)} internal estimate ·{" "}
              {knownHours.length
                ? `${hours(knownHours.reduce((total, p) => total + (p.forecastMinutes ?? 0), 0))} projected`
                : "projection unavailable"}
            </small>
          </div>
          <div className="company-pulse__stat">
            <span>Forecast confidence</span>
            <strong>
              {confidence.fullyCosted} of {visible.length}
            </strong>
            <small>
              {confidence.provisional || confidence.withoutForecast
                ? [
                    confidence.provisional ? `${confidence.provisional} provisional` : null,
                    confidence.withoutForecast
                      ? `${confidence.withoutForecast} without a forecast`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "all fully costed"}
            </small>
          </div>
        </section>
      )}
      {!compact && (!embedded || filtered) ? (
        <section className="report-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Financial outlook</p>
              <h2>
                {embedded ? "Projected profit for the filtered projects" : "Projected profit"}
              </h2>
              <p className="section-description">
                Combined forecast for the active projects shown, from the shared project
                calculation. Reflects the filters below.
              </p>
            </div>
          </div>
          {meetingForecast ? (
            <ForecastSummary figures={meetingForecast} />
          ) : (
            <p className={styles.muted}>No calculated client fees for the projects shown.</p>
          )}
        </section>
      ) : null}
      <section className={styles.filters} aria-label="Meeting report filters">
        <label className={styles.search}>
          Find a project
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Project number, name, client, or owner"
          />
        </label>
        <label>
          Project owner
          <select value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="ALL">All owners</option>
            {owners.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          Client
          <select value={client} onChange={(e) => setClient(e.target.value)}>
            <option value="ALL">All clients</option>
            {clients.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          Show
          <select value={focus} onChange={(e) => setFocus(e.target.value)}>
            <option value="ALL">All active projects</option>
            <option value="ATTENTION">Needs discussion</option>
            <option value="OVERDUE">Overdue tasks</option>
            <option value="DUE">Tasks due this week</option>
          </select>
        </label>
        <label>
          Order
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="PRIORITY">Needs action first</option>
            <option value="END">Project end date</option>
            <option value="NAME">Project name</option>
          </select>
        </label>
        <button className="button button--secondary" onClick={reset}>
          Reset
        </button>
      </section>
      <section className="report-section">
        <div className="section-heading">
          <div>
            <h2>Active projects at a glance</h2>
            <p className="section-description">
              Open a project to review its work groups, tasks, and forecast. Task completion is a
              count, not a measure of effort.
            </p>
          </div>
          <span className="section-meta" aria-live="polite">
            {visible.length} projects shown
          </span>
        </div>
        <div className={styles.agendaActions}>
          <button
            type="button"
            className="button button--secondary button--small"
            onClick={() => setExpanded(new Set(visible.map((p) => p.id)))}
          >
            Expand all
          </button>
          <button
            type="button"
            className="button button--secondary button--small"
            onClick={() => setExpanded(new Set())}
          >
            Collapse all
          </button>
        </div>
        {visible.length ? (
          <div className={styles.columnHeader} aria-hidden="true">
            <span>Project / owner</span>
            <span>Open tasks</span>
            <span>Overdue</span>
            <span>Logged / estimated</span>
            <span>Projected hours</span>
            <span>Projected profit</span>
            <span>Issues</span>
          </div>
        ) : null}
        {groups.map((group) => (
          <section
            key={group.key}
            className={styles.group}
            aria-label={`${group.label} (${group.projects.length})`}
          >
            <h3 className={styles.groupHeading}>
              {group.label} ({group.projects.length})
            </h3>
            {group.projects.map((project) => {
              const open = expanded.has(project.id);
              const issues = issuesFor(project.id);
              const items = meetingIssueItems(project, issues);
              const projectOpenTasks = project.tasks.length - project.completedTasks;
              const label = projectDisplayName(project.name, project.projectNumber);
              return (
                <article
                  key={project.id}
                  className={styles.project}
                  data-open={open}
                  aria-label={label}
                >
                  <div className={styles.projectHeader} id={`meeting-row-${project.id}`}>
                    <div className={styles.projectSummary}>
                      <div className={styles.projectName}>
                        <button
                          type="button"
                          className={styles.projectToggle}
                          onClick={() => toggleProject(project.id)}
                          aria-expanded={open}
                          aria-controls={`meeting-${project.id}`}
                        >
                          <Arrow open={open} />
                          <span>{label}</span>
                        </button>
                        <small>
                          {project.jobType ?? "Other"} · {project.companyName ?? "No client"} ·{" "}
                          {project.owner ?? "No owner"}
                        </small>
                        <small>
                          {open
                            ? `${dateLabel(project.startDate)} – ${dateLabel(project.endDate)}`
                            : `Ends ${dateLabel(project.endDate)}`}
                        </small>
                      </div>
                      <div data-label="Open tasks">
                        <strong>{projectOpenTasks} open</strong>
                        <small>
                          {project.tasks.length
                            ? `${project.completedTasks} of ${project.tasks.length} done`
                            : "No tasks imported"}
                        </small>
                        {project.tasks.length ? (
                          <progress
                            max={project.tasks.length}
                            value={project.completedTasks}
                            aria-label={`${label}: ${project.completedTasks} of ${project.tasks.length} tasks complete`}
                          />
                        ) : null}
                      </div>
                      <div data-label="Overdue">
                        <strong className={project.overdueTasks ? styles.overdue : undefined}>
                          {project.overdueTasks}
                        </strong>
                        <small>{project.dueThisWeek} due this week</small>
                      </div>
                      <div data-label="Logged / estimated">
                        {/* Uncalculated: say "Missing" once, with the reason, not on every line. */}
                        <strong>{hours(project.metrics?.loggedMinutes)}</strong>
                        <small>
                          {project.metrics
                            ? `of ${hours(project.metrics.canonicalEstimatedMinutes)} estimated`
                            : "not calculated yet"}
                        </small>
                      </div>
                      <div data-label="Projected hours">
                        {project.forecastMinutes === null && project.missingEstimateTasks.length ? (
                          <>
                            <strong className={styles.needsEstimates}>Needs estimates</strong>
                            <small>
                              {project.missingEstimateTasks.length} Estimate Hours task
                              {project.missingEstimateTasks.length === 1 ? "" : "s"} without hours
                            </small>
                          </>
                        ) : project.forecastMinutes === null ? (
                          <>
                            <strong>No tasks yet</strong>
                            <small>Add tasks in Teamwork</small>
                          </>
                        ) : (
                          <>
                            <strong>{hours(project.forecastMinutes)}</strong>
                            <small>
                              {signedHoursVariance(project.varianceMinutes)}
                              {project.uncalculatedTasks
                                ? ` · includes ${project.uncalculatedTasks} new task${project.uncalculatedTasks === 1 ? "" : "s"}`
                                : ""}
                            </small>
                          </>
                        )}
                      </div>
                      <div data-label="Projected profit">
                        <strong className={profitClass(project.metrics?.forecastProfit)}>
                          {profitText(project.metrics?.forecastProfit)}
                        </strong>
                        <small>
                          {project.metrics ? (
                            <>
                              {percent(project.metrics.forecastMarginPercent)} margin
                              {project.metrics.isProvisional ? " · provisional" : ""}
                            </>
                          ) : null}
                        </small>
                      </div>
                      <div data-label="Issues" className={styles.issuesCell}>
                        {meetingIssuesText(items, 4)}
                      </div>
                    </div>
                    {open ? (
                      <div className={styles.headerLinks}>
                        <Link
                          className="button button--secondary button--small"
                          href={`/projects/${project.id}`}
                        >
                          Full project report
                        </Link>
                        {teamworkBase ? (
                          <a
                            className="button button--secondary button--small"
                            href={`${teamworkBase}/app/projects/${project.teamworkId}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Open in Teamwork
                          </a>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  {open ? (
                    <ProjectBody
                      project={project}
                      group={group.key}
                      issues={issues}
                      isAdmin={isAdmin}
                      teamworkBase={teamworkBase}
                      period={period}
                      reviewOpen={openReviews.has(project.id)}
                      reviewFilter={reviewFilters[project.id] ?? "open"}
                      onToggleReview={() =>
                        setOpenReviews((previous) => toggled(previous, project.id))
                      }
                      onFilter={(filter) => showTasks(project.id, filter)}
                    />
                  ) : null}
                </article>
              );
            })}
          </section>
        ))}
        {!visible.length ? (
          <p className="empty-panel">No active projects match these filters.</p>
        ) : null}
      </section>
      {/* How to read this: an info button that opens the notes in a pop-up (native popover:
          Esc or a click outside closes it). The notes still print with the report. */}
      <div className={styles.howToRow}>
        <button
          type="button"
          className={styles.infoButton}
          popoverTarget={howToId}
          aria-label="How to read this report"
          title="How to read this report"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <path d="M12 16v-4" />
            <path d="M12 8h.01" />
          </svg>
          How to read this
        </button>
      </div>
      <section
        id={howToId}
        popover="auto"
        className={`report-section ${styles.notes} ${styles.howToPopover}`}
        aria-label="How to read this report"
      >
        <div className={styles.howToHeader}>
          <h2>How to read this report</h2>
          <button
            type="button"
            className={styles.howToClose}
            popoverTarget={howToId}
            popoverTargetAction="hide"
          >
            Close
          </button>
        </div>
        <p>
          Projects are grouped by what they need. Needs action: overdue tasks, a passed end date, a
          projected loss, or an open reporting issue. Review: estimates, dates, or forecast inputs
          to check. On track: nothing flagged.
        </p>
        <p>
          Projected internal hours = all logged project hours + unused estimates on unfinished
          internal work. Parent and subtask estimates are counted once. Vendor modeling estimates
          are excluded from internal hours; their recorded expenses remain in the existing project
          cost forecast.
        </p>
        <p>
          Reaching an estimate does not mean a task is finished. Open tasks with exhausted or
          missing estimates need the team’s review; the projection may be too low. Financial
          projections use the same calculations as the project reports, and provisional figures may
          change when missing inputs are corrected.
        </p>
        <p>
          This is the latest imported project state, not a saved historical meeting snapshot.
          Completed, closed, archived, on-hold, and reporting-excluded projects are outside this
          active-project view.
        </p>
      </section>
    </Wrapper>
  );
}
