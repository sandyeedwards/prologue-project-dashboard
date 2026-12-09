import Link from "next/link";
import {
  meetingProjectGroup,
  meetingTaskComplete,
  type MeetingGroupKey,
  type MeetingProject,
  type MeetingSignal,
} from "@/lib/reporting/mmm-report";
import { projectDisplayName } from "@/lib/reporting/project-number";
import { money } from "@/lib/reporting/format";
import styles from "./all-hands.module.css";

/**
 * Project updates in All-Hands: one line per active project that answers the room's questions.
 * Why does it need attention? Is anything overdue or still open? Has it used up its budget? What
 * is the projected profit? Projects with neither a budget nor a forecast fold into one line, so
 * the table shows what can be discussed. The full task-level list is on Company Overview.
 */

function amount(value: string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Labour cost so far against the task-list budgets (both are Prologue cost, so they compare). */
function budgetUse(project: MeetingProject): { share: number; over: number } | null {
  const budget = amount(project.metrics?.targetCost);
  const spent = amount(project.metrics?.actualLaborCost);
  if (budget === null || spent === null || budget <= 0) return null;
  return { share: spent / budget, over: Math.max(spent - budget, 0) };
}

/** Open tasks, counted the same way as the project list (an overdue task is always open). */
function openTasks(project: MeetingProject): number {
  return project.tasks.filter((task) => !meetingTaskComplete(task)).length;
}

/** Short words for the room; overdue already has its own column. */
const SHORT_REASON: Partial<Record<NonNullable<MeetingSignal["key"]>, string>> = {
  endPassed: "End date passed",
  loss: "Costs exceed the fee",
  hoursOver: "Hours over estimate",
  estimateUsed: "Estimates used up",
  unestimated: "Tasks without estimates",
  undated: "Tasks without due dates",
  endMissing: "No end date",
  dataIssues: "Reporting issue",
};

function reasons(project: MeetingProject, group: MeetingGroupKey): string {
  if (group === "onTrack") return "On track";
  const words = [...project.signals]
    .sort((a, b) => (a.tone === b.tone ? 0 : a.tone === "red" ? -1 : 1))
    .filter((signal) => signal.key !== "overdue")
    .map((signal) => (signal.key && SHORT_REASON[signal.key]) || signal.label);
  if (!words.length) return project.overdueTasks ? "Overdue tasks" : "Needs a look";
  return words.slice(0, 2).join(" · ");
}

/** Budget bar: the scale runs to 120% so the 100% mark is visible; colour says how close it is. */
const BAR_MAX = 1.2;
function budgetLevel(share: number): "ok" | "near" | "over" {
  if (share >= 1) return "over";
  return share >= 0.85 ? "near" : "ok";
}

const ORDER: readonly MeetingGroupKey[] = ["action", "review", "onTrack"];
const GROUP_WORD: Record<MeetingGroupKey, string> = {
  action: "Needs action",
  review: "Review",
  onTrack: "On track",
};

export function ProjectPulse({
  projects,
  reportingIssues,
  fullListHref,
  stale = null,
}: {
  projects: readonly MeetingProject[];
  reportingIssues: Record<string, readonly unknown[]> | null | undefined;
  fullListHref: string;
  /** Last Teamwork sync, when it is over a day old: the figures below are from then. */
  stale?: string | null;
}) {
  const rows = projects
    .map((project) => ({
      project,
      group: meetingProjectGroup(project, reportingIssues?.[project.id]?.length ?? 0),
      budget: budgetUse(project),
      profit: amount(project.metrics?.forecastProfit),
    }))
    .sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group));
  const shown = rows.filter((row) => row.budget || row.profit !== null);
  const folded = rows.filter((row) => !row.budget && row.profit === null);
  const needAction = rows.filter((row) => row.group === "action").length;
  const overdue = rows.reduce((sum, row) => sum + row.project.overdueTasks, 0);
  const overBudget = rows.filter((row) => row.budget && row.budget.share >= 1).length;

  return (
    <section className={`forecast-palette ${styles.pulse}`} aria-labelledby="project-pulse-title">
      <div className={styles.pulseHead}>
        <h3 id="project-pulse-title">Active projects</h3>
        <p>
          <strong>{rows.length}</strong> active · <strong>{needAction}</strong> need action ·{" "}
          <strong className={overdue ? styles.overdue : undefined}>{overdue}</strong> overdue tasks
          · <strong>{overBudget}</strong> over budget
        </p>
        <Link className={styles.pulseFull} href={fullListHref}>
          Full project detail on Company Overview →
        </Link>
      </div>
      {stale ? (
        <p className={styles.staleNote}>
          Out of date: these figures are from the last Teamwork sync ({stale}).
        </p>
      ) : null}
      {shown.length ? (
        <table className={styles.pulseTable}>
          <thead>
            <tr>
              <th scope="col">Project</th>
              <th scope="col">Why it needs attention</th>
              <th scope="col">Tasks</th>
              <th scope="col">Budget used</th>
              <th scope="col">Projected profit</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ project, group, budget, profit }) => {
              const margin = amount(project.metrics?.forecastMarginPercent);
              const share = budget ? Math.round(budget.share * 100) : null;
              const level = budget ? budgetLevel(budget.share) : null;
              return (
                <tr key={project.id} data-group={group}>
                  <th scope="row">
                    <Link href={`/projects/${project.id}`}>
                      {projectDisplayName(project.name, project.projectNumber)}
                    </Link>
                    {project.owner ? <small>{project.owner}</small> : null}
                  </th>
                  <td data-label="Why">
                    <span className={styles.pulseReason} data-group={group}>
                      <span className={styles.srOnly}>{GROUP_WORD[group]}: </span>
                      {reasons(project, group)}
                    </span>
                  </td>
                  <td data-label="Tasks">
                    {project.overdueTasks ? (
                      <b className={styles.overdue}>{project.overdueTasks} overdue</b>
                    ) : (
                      <span className={styles.pulseQuiet}>None overdue</span>
                    )}
                    <small>{openTasks(project)} open</small>
                  </td>
                  <td data-label="Budget used">
                    {budget && share !== null ? (
                      <div
                        className={styles.pulseBudget}
                        data-level={level}
                        role="img"
                        aria-label={
                          level === "over"
                            ? `Over budget by ${money(budget.over)}`
                            : `${share}% of budget used`
                        }
                      >
                        <span className={styles.pulseMeter} aria-hidden="true">
                          <span
                            style={{
                              width: `${(Math.min(budget.share, BAR_MAX) / BAR_MAX) * 100}%`,
                            }}
                          />
                          <i style={{ left: `${(1 / BAR_MAX) * 100}%` }} />
                        </span>
                        <span>
                          {level === "over" ? `Over by ${money(budget.over)}` : `${share}%`}
                        </span>
                      </div>
                    ) : (
                      <span className={styles.pulseQuiet}>No budget set</span>
                    )}
                  </td>
                  <td data-label="Projected profit">
                    {profit === null ? (
                      <span className={styles.pulseQuiet}>Not calculated</span>
                    ) : (
                      <>
                        <span className={styles.pulseProfit} data-loss={profit < 0}>
                          {profit < 0 ? `Loss ${money(-profit)}` : money(profit)}
                        </span>
                        {margin !== null ? <small>{margin.toFixed(1)}% margin</small> : null}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
      {folded.length ? (
        <p className={styles.pulseFolded}>
          <strong>
            {folded.length} project{folded.length === 1 ? " has" : "s have"} no budget or forecast
            yet:
          </strong>{" "}
          {folded.map(({ project }, index) => (
            <span key={project.id}>
              {index ? ", " : ""}
              <Link href={`/projects/${project.id}`}>
                {project.projectNumber ?? projectDisplayName(project.name, project.projectNumber)}
              </Link>
              {project.overdueTasks ? (
                <b className={styles.overdue}> ({project.overdueTasks} overdue)</b>
              ) : null}
            </span>
          ))}
        </p>
      ) : null}
      {!rows.length ? <p className={styles.pulseQuiet}>No active projects.</p> : null}
    </section>
  );
}
