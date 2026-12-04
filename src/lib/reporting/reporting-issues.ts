import type { TeamworkIssueCenterRow } from "./dashboard-data";

/**
 * Shared wording and rules for reporting issues, used by the Reporting Issues page and MMM so
 * both show the same issues with the same counts.
 */

type IssueLike = Pick<TeamworkIssueCenterRow, "status" | "code" | "severity">;

/**
 * The "Needs Attention" rule on the Reporting Issues page: open, not unplanned time awaiting
 * review, and not informational. MMM counts exactly these.
 */
export function isAttentionIssue(issue: IssueLike): boolean {
  return (
    issue.status === "OPEN" && issue.code !== "UNPLANNED_ACTUAL_WORK" && issue.severity !== "INFO"
  );
}

export function plainIssueTitle(code: string): string {
  const titles: Record<string, string> = {
    UNPLANNED_ACTUAL_WORK: "Unplanned time needs review",
    OUTSOURCED_EXPENSE_MISSING: "Outsourced expense is missing",
    PROJECT_BUDGET_MISSING: "Project budget is missing",
    TASK_LIST_BUDGET_COVERAGE_INCOMPLETE: "Some task-list budgets are incomplete",
    MISSING_TASK_ASSIGNMENT: "Remaining work needs an assignment",
    NON_COSTED_ASSIGNMENT_UNRESOLVED: "An assignment cannot be costed",
    MISSING_JOB_ROLE_COST_RATE: "A job role is missing its cost rate",
    MISSING_EMPLOYEE_COST_RATE: "An employee is missing a cost rate",
    UNALLOCATED_PROJECT_TIME: "Logged time needs a task",
    ACTUAL_LABOR_COST_INCOMPLETE: "Labor cost information is incomplete",
  };
  return titles[code] ?? sentence(code);
}

/** "MISSING_CLIENT_FEE" -> "Missing client fee". */
function sentence(code: string): string {
  const words = code
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\bivion\b/g, "IVION")
    .replace(/\bbenaco\b/g, "Benaco")
    .replace(/\bhubspot\b/g, "HubSpot")
    .replace(/\bteamwork\b/g, "Teamwork")
    .replace(/\bpto\b/g, "PTO");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Severity in words: Error, Warning, Info. */
export function severityLabel(severity: string): string {
  return sentence(severity);
}

/** Issue status in words; open unplanned time reads "Awaiting review". */
export function issueStatusLabel(issue: Pick<IssueLike, "status" | "code">): string {
  if (issue.code === "UNPLANNED_ACTUAL_WORK" && issue.status === "OPEN") return "Awaiting review";
  return sentence(issue.status);
}

/** A few words for an issue type, for one-line summaries such as the MMM Issues column. */
export function shortIssueLabel(code: string): string {
  const labels: Record<string, string> = {
    UNPLANNED_ACTUAL_WORK: "unplanned time",
    OUTSOURCED_EXPENSE_MISSING: "outsourced expense missing",
    PROJECT_BUDGET_MISSING: "project budget missing",
    TASK_LIST_BUDGET_COVERAGE_INCOMPLETE: "task-list budgets missing",
    MISSING_TASK_ASSIGNMENT: "work not assigned",
    NON_COSTED_ASSIGNMENT_UNRESOLVED: "assignment has no cost rate",
    MISSING_JOB_ROLE_COST_RATE: "job-role cost rate missing",
    MISSING_EMPLOYEE_COST_RATE: "employee cost rate missing",
    UNALLOCATED_PROJECT_TIME: "time not on a task",
    ACTUAL_LABOR_COST_INCOMPLETE: "labor cost incomplete",
  };
  return labels[code] ?? code.replaceAll("_", " ").toLowerCase();
}

export function issueLocation(code: string): string {
  if (code === "PROJECT_BUDGET_MISSING" || code === "TASK_LIST_BUDGET_COVERAGE_INCOMPLETE") {
    return "Teamwork Finance → Budgets";
  }
  if (code === "OUTSOURCED_EXPENSE_MISSING") return "Teamwork Finance → Expenses";
  if (code.includes("COST_RATE")) return "Teamwork → People or job-role cost rates";
  if (code === "UNPLANNED_ACTUAL_WORK") return "The Teamwork task estimate, or confirm it here";
  if (code === "UNALLOCATED_PROJECT_TIME") return "Teamwork → Project time entries";
  return "The affected Teamwork task or project record";
}

export function conciseIssueMessage(code: string, fallback: string): string {
  const messages: Record<string, string> = {
    UNPLANNED_ACTUAL_WORK: "Logged time is above plan or the task has no estimate.",
    OUTSOURCED_EXPENSE_MISSING: "An outsourced task has no matching Finance expense.",
    PROJECT_BUDGET_MISSING: "No current fixed-fee project budget was found.",
    TASK_LIST_BUDGET_COVERAGE_INCOMPLETE: "Active delivery task lists are missing budget targets.",
    MISSING_TASK_ASSIGNMENT: "Remaining work has no assigned person or role.",
    NON_COSTED_ASSIGNMENT_UNRESOLVED: "An assignment has no usable cost rate.",
    MISSING_JOB_ROLE_COST_RATE: "The assigned job role has no cost rate.",
    MISSING_EMPLOYEE_COST_RATE: "The assigned employee has no cost rate.",
    UNALLOCATED_PROJECT_TIME: "Logged time is not attached to a task.",
    ACTUAL_LABOR_COST_INCOMPLETE: "Some logged time is missing labor cost.",
  };
  return messages[code] ?? fallback;
}

export function conciseIssueAction(code: string, fallback: string): string {
  const actions: Record<string, string> = {
    UNPLANNED_ACTUAL_WORK: "Confirm the work or correct the task estimate.",
    OUTSOURCED_EXPENSE_MISSING: "Add the matching outsourced expense.",
    PROJECT_BUDGET_MISSING: "Create or correct the current project budget.",
    TASK_LIST_BUDGET_COVERAGE_INCOMPLETE: "Add a target cost to each active delivery task list.",
    MISSING_TASK_ASSIGNMENT: "Assign the remaining work to a person or role.",
    NON_COSTED_ASSIGNMENT_UNRESOLVED: "Add a valid cost rate to the assignment.",
    MISSING_JOB_ROLE_COST_RATE: "Add the missing job-role cost rate.",
    MISSING_EMPLOYEE_COST_RATE: "Add the employee's cost rate.",
    UNALLOCATED_PROJECT_TIME: "Move the time entry to the correct task.",
    ACTUAL_LABOR_COST_INCOMPLETE: "Complete the missing employee or role cost rate.",
  };
  return actions[code] ?? fallback;
}

/** One project reporting issue as MMM shows it: the same text as the Reporting Issues page. */
export type MeetingReportingIssue = {
  id: string;
  projectId: string;
  code: string;
  title: string;
  message: string;
  action: string;
  location: string;
  context: string | null;
  teamworkUrl: string | null;
};

/** Company-wide (not tied to one project) issues, e.g. hosting cost sources. */
export type MeetingCompanyIssue = { id: string; title: string };

/**
 * The Reporting Issues page's "Needs Attention" rows, grouped by project for MMM. Fixed issues
 * are resolved by the next sync, so they leave both pages together.
 */
export function meetingReportingIssues(
  rows: readonly TeamworkIssueCenterRow[],
): Map<string, MeetingReportingIssue[]> {
  const byProject = new Map<string, MeetingReportingIssue[]>();
  for (const row of rows) {
    if (!isAttentionIssue(row)) continue;
    const list = byProject.get(row.projectId) ?? [];
    list.push({
      id: row.id,
      projectId: row.projectId,
      code: row.code,
      title: plainIssueTitle(row.code),
      message: conciseIssueMessage(row.code, row.message),
      action: conciseIssueAction(row.code, row.recommendedAction),
      location: issueLocation(row.code),
      context: [row.taskListName, row.taskName].filter(Boolean).join(" · ") || null,
      teamworkUrl: row.teamworkUrl,
    });
    byProject.set(row.projectId, list);
  }
  return byProject;
}

/** Link to the Reporting Issues page filtered to one project. */
export function projectIssuesHref(projectId: string): string {
  return `/teamwork-issues?${new URLSearchParams({ project: projectId }).toString()}`;
}
