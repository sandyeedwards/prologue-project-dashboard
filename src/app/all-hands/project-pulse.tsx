import Link from "next/link";
import {
  MEETING_GROUP_LABELS,
  meetingProjectGroup,
  meetingTaskComplete,
  type MeetingGroupKey,
  type MeetingProject,
} from "@/lib/reporting/mmm-report";
import { projectDisplayName } from "@/lib/reporting/project-number";
import { money } from "@/lib/reporting/format";
import styles from "./all-hands.module.css";

/**
 * Project updates in All-Hands: one line per active project that answers the room's three
 * questions. Is it on track? Is anything overdue or still open? Has it used up its budget? Profit
 * stays, because the meeting is where a slipping job gets noticed. The full task-level list is
 * one click away on Company Overview.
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

const ORDER: readonly MeetingGroupKey[] = ["action", "review", "onTrack"];

export function ProjectPulse({
  projects,
  reportingIssues,
  fullListHref,
}: {
  projects: readonly MeetingProject[];
  reportingIssues: Record<string, readonly unknown[]> | null | undefined;
  fullListHref: string;
}) {
  const rows = projects
    .map((project) => ({
      project,
      group: meetingProjectGroup(project, reportingIssues?.[project.id]?.length ?? 0),
      budget: budgetUse(project),
    }))
    .sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group));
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
      {rows.length ? (
        <table className={styles.pulseTable}>
          <thead>
            <tr>
              <th scope="col">Project</th>
              <th scope="col">Status</th>
              <th scope="col">Tasks</th>
              <th scope="col">Budget used</th>
              <th scope="col">Projected profit</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ project, group, budget }) => {
              const profit = amount(project.metrics?.forecastProfit);
              const margin = amount(project.metrics?.forecastMarginPercent);
              const open = openTasks(project);
              const share = budget ? Math.round(budget.share * 100) : null;
              return (
                <tr key={project.id} data-group={group}>
                  <th scope="row">
                    <Link href={`/projects/${project.id}`}>
                      {projectDisplayName(project.name, project.projectNumber)}
                    </Link>
                    <small>{project.owner ?? "No owner"}</small>
                  </th>
                  <td>
                    <span className={styles.pulseStatus} data-group={group}>
                      {MEETING_GROUP_LABELS[group]}
                    </span>
                  </td>
                  <td>
                    {project.overdueTasks ? (
                      <b className={styles.overdue}>{project.overdueTasks} overdue</b>
                    ) : (
                      <span className={styles.pulseQuiet}>None overdue</span>
                    )}
                    <small>{open} open</small>
                  </td>
                  <td>
                    {budget && share !== null ? (
                      <div
                        className={styles.pulseBudget}
                        data-over={budget.share >= 1}
                        role="img"
                        aria-label={
                          budget.share >= 1
                            ? `Over budget by ${money(budget.over)}`
                            : `${share}% of budget used`
                        }
                      >
                        <span className={styles.pulseMeter} aria-hidden="true">
                          <span style={{ width: `${Math.min(budget.share, 1) * 100}%` }} />
                        </span>
                        <span>
                          {budget.share >= 1 ? `Over by ${money(budget.over)}` : `${share}%`}
                        </span>
                      </div>
                    ) : (
                      <span className={styles.pulseQuiet}>No budget set</span>
                    )}
                  </td>
                  <td>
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
      ) : (
        <p className={styles.pulseQuiet}>No active projects.</p>
      )}
    </section>
  );
}
