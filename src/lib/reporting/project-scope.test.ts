import { describe, expect, it } from "vitest";
import { isActiveMeetingProject } from "./mmm-report";
import { parseProjectScope, projectFinishedOn, projectInScope } from "./project-scope";

const project = (status: string, extra: { archivedAt?: Date; completedAt?: Date } = {}) => ({
  status,
  archivedAt: null,
  completedAt: null,
  ...extra,
});

describe("project scope", () => {
  it("defaults to active for missing or unknown values", () => {
    expect(parseProjectScope(undefined)).toBe("active");
    expect(parseProjectScope("nonsense")).toBe("active");
    expect(parseProjectScope("completed")).toBe("completed");
    expect(parseProjectScope("all")).toBe("all");
  });

  it("uses the same active rule as the Monday meeting", () => {
    const cases = [
      project("active"),
      project(" Active "),
      project("active", { completedAt: new Date("2026-05-01") }),
      project("active", { archivedAt: new Date("2026-05-01") }),
      project("on hold"),
      project("completed"),
    ];
    for (const row of cases) {
      expect(projectInScope(row, "active")).toBe(
        isActiveMeetingProject({ ...row } as Parameters<typeof isActiveMeetingProject>[0]),
      );
    }
  });

  it("treats completed, closed and archived projects as completed", () => {
    expect(projectInScope(project("completed"), "completed")).toBe(true);
    expect(projectInScope(project("closed"), "completed")).toBe(true);
    expect(projectInScope(project("active", { archivedAt: new Date() }), "completed")).toBe(true);
    expect(projectInScope(project("active"), "completed")).toBe(false);
    expect(projectInScope(project("on hold"), "completed")).toBe(false);
  });

  it("includes every project under all, including ones in neither group", () => {
    expect(projectInScope(project("on hold"), "all")).toBe(true);
    expect(projectInScope(project("on hold"), "active")).toBe(false);
  });

  it("dates a finished project by completion, then archive, then end date", () => {
    const completedAt = new Date("2026-06-01");
    const archivedAt = new Date("2026-07-01");
    expect(projectFinishedOn({ completedAt, archivedAt, endDate: "2026-05-01" })?.basis).toBe(
      "Completed",
    );
    expect(projectFinishedOn({ completedAt: null, archivedAt, endDate: null })?.basis).toBe(
      "Archived",
    );
    expect(
      projectFinishedOn({ completedAt: null, archivedAt: null, endDate: "2026-05-01" })?.basis,
    ).toBe("End date");
    expect(projectFinishedOn({ completedAt: null, archivedAt: null, endDate: null })).toBeNull();
  });
});
