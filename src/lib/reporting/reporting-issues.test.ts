import { describe, expect, it } from "vitest";
import {
  assembleTeamworkIssueCenterRows,
  type IssueCenterProject,
  type QualityIssueRow,
  type UnplannedWorkRow,
} from "./dashboard-data";
import {
  isAttentionIssue,
  meetingReportingIssues,
  projectIssuesHref,
  shortIssueLabel,
} from "./reporting-issues";

const detectedAt = new Date("2026-11-10T15:00:00Z");
const projects: IssueCenterProject[] = [
  {
    id: "p1",
    teamworkId: 1,
    name: "26-149 - Ritz",
    projectNumber: "26-149",
    companyName: null,
    status: "active",
  },
  {
    id: "p2",
    teamworkId: 2,
    name: "26-150 - Hyatt",
    projectNumber: "26-150",
    companyName: null,
    status: "active",
  },
];
const quality = (
  id: string,
  severity: QualityIssueRow["severity"],
  code = "TASK_LIST_BUDGET_COVERAGE_INCOMPLETE",
): QualityIssueRow => ({
  id,
  taskId: null,
  severity,
  code,
  message: "message",
  taskListName: "Fieldwork",
  taskName: null,
  lastDetectedAt: detectedAt,
  details: null,
  teamworkUrl: "https://example.teamwork.com/app/projects/1/finance/budgets",
  evidence: [],
});
const unplanned = (issueId: string, isDismissed: boolean): UnplannedWorkRow => ({
  issueId,
  projectId: "p1",
  taskId: "task",
  teamworkTaskId: 55,
  taskName: "Task",
  taskListName: "List",
  loggedMinutes: 90,
  laborCost: "75.00",
  firstLoggedDate: "2026-11-01",
  lastLoggedDate: "2026-11-02",
  lastDetectedAt: detectedAt,
  isDismissed,
  dismissedAt: null,
  dismissedByName: null,
});
const issueCenterRows = (qualityIssuesByProject: Map<string, QualityIssueRow[]>) =>
  assembleTeamworkIssueCenterRows({
    projects,
    qualityIssuesByProject,
    unplannedWorkByProject: new Map([
      ["p1", [unplanned("u-open", false), unplanned("u-done", true)]],
    ]),
    teamworkBase: "https://example.teamwork.com",
  });

describe("MMM reporting issues", () => {
  it("counts exactly the Reporting Issues page's Needs Attention rows for each project", () => {
    const rows = issueCenterRows(
      new Map([
        [
          "p1",
          [
            quality("e1", "ERROR", "PROJECT_BUDGET_MISSING"),
            quality("w1", "WARNING"),
            quality("i1", "INFO", "MISSING_TASK_ASSIGNMENT"),
          ],
        ],
        ["p2", [quality("w2", "WARNING")]],
      ]),
    );
    const byProject = meetingReportingIssues(rows);
    for (const project of projects) {
      // The Reporting Issues page filters ?project=<id> and its Needs Attention view the same way.
      const pageCount = rows.filter(
        (row) => row.projectId === project.id && isAttentionIssue(row),
      ).length;
      expect(byProject.get(project.id)?.length ?? 0).toBe(pageCount);
    }
    expect(byProject.get("p1")?.map((issue) => issue.id)).toEqual(["e1", "w1"]);
    expect(byProject.get("p2")).toHaveLength(1);
  });

  it("leaves out informational, unplanned-time and reviewed rows", () => {
    expect(
      isAttentionIssue({ status: "OPEN", code: "PROJECT_BUDGET_MISSING", severity: "INFO" }),
    ).toBe(false);
    expect(
      isAttentionIssue({ status: "OPEN", code: "UNPLANNED_ACTUAL_WORK", severity: "WARNING" }),
    ).toBe(false);
    expect(
      isAttentionIssue({ status: "REVIEWED", code: "PROJECT_BUDGET_MISSING", severity: "ERROR" }),
    ).toBe(false);
    expect(
      isAttentionIssue({ status: "OPEN", code: "PROJECT_BUDGET_MISSING", severity: "WARNING" }),
    ).toBe(true);
  });

  it("drops fixed issues from MMM when the source no longer has them", () => {
    const before = meetingReportingIssues(
      issueCenterRows(new Map([["p2", [quality("w2", "WARNING")]]])),
    );
    const after = meetingReportingIssues(issueCenterRows(new Map()));
    expect(before.get("p2")).toHaveLength(1);
    expect(after.get("p2")).toBeUndefined();
  });

  it("uses the Reporting Issues page wording and links", () => {
    const [issue] =
      meetingReportingIssues(issueCenterRows(new Map([["p2", [quality("w2", "WARNING")]]]))).get(
        "p2",
      ) ?? [];
    expect(issue).toMatchObject({
      title: "Some task-list budgets are incomplete",
      message: "Active delivery task lists are missing budget targets.",
      action: "Add a target cost to each active delivery task list.",
      location: "Teamwork Finance → Budgets",
      context: "Fieldwork",
      teamworkUrl: "https://example.teamwork.com/app/projects/1/finance/budgets",
    });
    expect(shortIssueLabel("TASK_LIST_BUDGET_COVERAGE_INCOMPLETE")).toBe(
      "task-list budgets missing",
    );
    expect(projectIssuesHref("p2")).toBe("/teamwork-issues?project=p2");
  });
});
