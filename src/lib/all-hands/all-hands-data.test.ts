import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { TimeReportingEmployeeRow } from "@/lib/reporting/time-reporting-data";
import { buildUtilization, groupFinishedTasks } from "./all-hands-data";

const employee = (
  personId: string,
  totalHours: number,
  billableHours: number,
  expectedHours = 40,
): TimeReportingEmployeeRow =>
  ({
    personId,
    teamworkId: 1,
    name: personId.toUpperCase(),
    email: null,
    totalMinutes: totalHours * 60,
    billableMinutes: billableHours * 60,
    expectedMinutes: expectedHours * 60,
  }) as TimeReportingEmployeeRow;

describe("utilization", () => {
  it("leaves non-billable roles out of the team billable % and lists them separately", () => {
    const result = buildUtilization(
      [employee("a", 40, 30), employee("b", 40, 20), employee("lead", 40, 0)],
      [employee("a", 40, 20), employee("b", 40, 20), employee("lead", 40, 0)],
      ["lead"],
    );
    expect(result.team.billablePercent).toBeCloseTo(62.5);
    expect(result.team.priorBillablePercent).toBeCloseTo(50);
    expect(result.totalMinutes).toBe(120 * 60);
    expect(result.staff.map((row) => row.personId)).toEqual(["a", "b"]);
    expect(result.otherRoles.map((row) => row.personId)).toEqual(["lead"]);
    expect(result.staff[0]).toMatchObject({ billablePercent: 75, priorBillablePercent: 50 });
  });

  it("shows no billable % for someone with nothing logged, not 0%", () => {
    const result = buildUtilization([employee("a", 0, 0)], null, []);
    expect(result.staff[0].billablePercent).toBeNull();
    expect(result.team.billablePercent).toBeNull();
    expect(result.priorTotalMinutes).toBeNull();
  });
});

describe("wins", () => {
  it("groups finished tasks by project, busiest first", () => {
    const grouped = groupFinishedTasks([
      { projectId: "1", projectName: "26-149 - Ritz Carlton Sarasota - G&T", taskName: "Scan" },
      { projectId: "2", projectName: "26-104 - Riverside", taskName: "QA" },
      { projectId: "1", projectName: "26-149 - Ritz Carlton Sarasota - G&T", taskName: "Model" },
    ]);
    expect(grouped.map((row) => [row.id, row.tasks])).toEqual([
      ["1", ["Scan", "Model"]],
      ["2", ["QA"]],
    ]);
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory()
      ? sourceFiles(full)
      : /\.(ts|tsx|css)$/.test(name)
        ? [full]
        : [];
  });
}

describe("All-Hands shows Outstanding work, not the old MMM page", () => {
  const root = path.resolve(__dirname, "../../..");
  const files = [
    ...sourceFiles(path.join(root, "src/app/all-hands")),
    ...sourceFiles(path.join(root, "src/lib/all-hands")),
    path.join(root, "src/components/all-hands-workspace.tsx"),
  ].filter((file) => !file.endsWith(".test.ts"));

  it("shows one line per project, links to the full list, and never to the old MMM page", () => {
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/mmm-data|mmm\.module\.css/);
      expect(source, file).not.toMatch(/getMeetingReport/);
      expect(source, file).not.toMatch(/["'`]\/mmm["'`?#]/);
    }
    const page = readFileSync(path.join(root, "src/app/all-hands/page.tsx"), "utf8");
    // A compact Active projects table in the meeting; the task-level list is on Company Overview.
    expect(page).toContain("<ProjectPulse");
    expect(page).toContain('fullListHref="/dashboard#meeting"');
  });
});
