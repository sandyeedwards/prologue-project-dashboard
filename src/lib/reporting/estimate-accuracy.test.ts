import { describe, expect, it } from "vitest";
import {
  estimateAccuracy,
  estimateAccuracyByGroup,
  estimateOutcome,
  projectedAccuracy,
  projectedAccuracyByGroup,
  projectedOutcome,
  type EstimateProjectInput,
} from "./estimate-accuracy";

const project = (
  id: string,
  estimatedHours: number,
  loggedHours: number,
  unplannedHours = 0,
): EstimateProjectInput => ({
  id,
  name: `Project ${id}`,
  projectNumber: id,
  canonicalEstimatedMinutes: estimatedHours * 60,
  loggedMinutes: loggedHours * 60,
  unplannedLoggedMinutes: unplannedHours * 60,
});

describe("estimateOutcome", () => {
  it("counts within ±10% as on estimate, edges included", () => {
    expect(estimateOutcome(600, 600)).toBe("on");
    expect(estimateOutcome(600, 660)).toBe("on"); // exactly +10%
    expect(estimateOutcome(600, 540)).toBe("on"); // exactly −10%
    expect(estimateOutcome(600, 661)).toBe("over");
    expect(estimateOutcome(600, 539)).toBe("under");
  });

  it("flags almost no logged time instead of calling it under", () => {
    expect(estimateOutcome(540, 0)).toBe("checkLogging");
    expect(estimateOutcome(600, 149)).toBe("checkLogging");
    expect(estimateOutcome(600, 150)).toBe("under"); // 25% is no longer suspicious
  });

  it("has no outcome without an estimate", () => {
    expect(estimateOutcome(0, 300)).toBe("noEstimate");
  });
});

describe("estimateAccuracy", () => {
  // Offsetting misses: 50% over and 50% under average to 100% overall.
  const rows = [
    project("A", 100, 150, 30), // over by 50 h, 30 h unplanned
    project("B", 100, 50), // under
    project("C", 100, 105), // on
    project("D", 40, 0), // check logged time
    project("E", 0, 12), // no estimate
  ];
  const result = estimateAccuracy(rows);

  it("judges each project rather than the total", () => {
    expect(result.scoredCount).toBe(3);
    expect(result.onCount).toBe(1);
    expect(result.overCount).toBe(1);
    expect(result.underCount).toBe(1);
    expect(result.checkLoggingCount).toBe(1);
    expect(result.noEstimateCount).toBe(1);
    // The total looks perfect even though two of three projects missed.
    expect(result.scoredLoggedMinutes).toBe(result.scoredEstimatedMinutes + 5 * 60);
  });

  it("leaves flagged projects out of the totals", () => {
    expect(result.scoredEstimatedMinutes).toBe(300 * 60);
    expect(result.scoredLoggedMinutes).toBe(305 * 60);
  });

  it("reports the overrun and how much of it was unplanned", () => {
    expect(result.overrunMinutes).toBe(50 * 60);
    expect(result.overrunUnplannedMinutes).toBe(30 * 60);
  });

  it("never credits more unplanned time than the overrun", () => {
    const capped = estimateAccuracy([project("X", 100, 120, 80)]);
    expect(capped.overrunMinutes).toBe(20 * 60);
    expect(capped.overrunUnplannedMinutes).toBe(20 * 60);
  });

  it("puts the biggest misses first", () => {
    expect(result.projects.map((row) => row.id)).toEqual(["A", "B", "C", "D", "E"]);
  });

  it("uses the middle project for the median", () => {
    expect(result.medianRatio).toBeCloseTo(1.05);
    expect(estimateAccuracy([project("A", 100, 80), project("B", 100, 120)]).medianRatio).toBe(1);
    expect(estimateAccuracy([]).medianRatio).toBeNull();
  });
});

describe("estimateAccuracyByGroup", () => {
  it("judges groups the same way and keeps groups without an estimate", () => {
    const groups = estimateAccuracyByGroup([
      { groupName: "Fieldwork", estimatedMinutes: 600, loggedMinutes: 720 },
      { groupName: "Admin", estimatedMinutes: 0, loggedMinutes: 120 },
      { groupName: "Unused", estimatedMinutes: 0, loggedMinutes: 0 },
    ]);
    expect(groups.map((group) => [group.groupName, group.outcome])).toEqual([
      ["Fieldwork", "over"],
      ["Admin", "noEstimate"],
    ]);
  });
});

describe("projectedAccuracy (active projects)", () => {
  const active = (
    id: string,
    estimatedHours: number,
    loggedHours: number,
    projectedHours: number | null,
    tasksToEstimate = 0,
  ) => ({
    id,
    name: `Project ${id}`,
    projectNumber: id,
    estimatedMinutes: estimatedHours * 60,
    loggedMinutes: loggedHours * 60,
    projectedMinutes: projectedHours === null ? null : projectedHours * 60,
    unplannedMinutes: 0,
    tasksToEstimate,
  });

  it("judges the projected finish with the same ±10% band", () => {
    expect(projectedOutcome(600, 660)).toBe("on");
    expect(projectedOutcome(600, 661)).toBe("over");
    expect(projectedOutcome(600, 539)).toBe("under");
  });

  it("never guesses when an open task has no estimate", () => {
    expect(projectedOutcome(600, null)).toBe("cannotProject");
    const result = projectedAccuracy([active("A", 100, 40, null, 3), active("B", 100, 50, 100)]);
    expect(result.cannotProjectCount).toBe(1);
    expect(result.tasksToEstimate).toBe(3);
    expect(result.scoredCount).toBe(1);
    expect(result.onCount).toBe(1);
  });

  it("calls out projects already past their estimate", () => {
    const result = projectedAccuracy([
      active("A", 100, 130, 160), // already over and heading further over
      active("B", 100, 60, 140), // heading over, not yet past it
    ]);
    expect(result.alreadyOverCount).toBe(1);
    expect(result.overCount).toBe(2);
    expect(result.projectedOverrunMinutes).toBe(100 * 60);
    expect(result.projects.map((row) => row.id)).toEqual(["A", "B"]);
  });

  it("totals work groups only where every part can be projected", () => {
    const groups = projectedAccuracyByGroup([
      { groupName: "Fieldwork", estimatedMinutes: 600, loggedMinutes: 300, projectedMinutes: 720 },
      { groupName: "Fieldwork", estimatedMinutes: 600, loggedMinutes: 200, projectedMinutes: null },
      { groupName: "Modeling", estimatedMinutes: 0, loggedMinutes: 0, projectedMinutes: null },
    ]);
    expect(groups).toEqual([
      expect.objectContaining({
        groupName: "Fieldwork",
        estimatedMinutes: 600,
        projectedMinutes: 720,
        unprojectedProjects: 1,
        outcome: "over",
      }),
      expect.objectContaining({ groupName: "Modeling", outcome: "cannotProject" }),
    ]);
  });
});
