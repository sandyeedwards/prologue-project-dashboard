/**
 * How completed projects did against their hours estimates.
 *
 * A total alone hides offsetting misses (one project 50% over and another 50% under average out),
 * so each project is judged on its own and the summary counts how many landed close to their
 * estimate. Owner decisions (Dec 10, 2026):
 * - On estimate means logged hours within ±10% of the estimate.
 * - Unplanned hours (logged on tasks with no estimate) count toward logged hours, but are reported
 *   separately so a missing estimate reads differently from slow work.
 * - A project with under 25% of its estimate logged most likely has unlogged time: it is flagged
 *   "Check logged time" and left out of the score, never counted as coming in under.
 */

export const ON_ESTIMATE_TOLERANCE = 0.1;
export const LOW_LOGGING_SHARE = 0.25;

export type EstimateOutcome = "on" | "over" | "under" | "checkLogging" | "noEstimate";

export type EstimateProjectInput = {
  id: string;
  name: string;
  projectNumber: string | null;
  canonicalEstimatedMinutes: number;
  loggedMinutes: number;
  unplannedLoggedMinutes: number;
};

export type EstimateProjectResult = {
  id: string;
  name: string;
  projectNumber: string | null;
  estimatedMinutes: number;
  loggedMinutes: number;
  unplannedMinutes: number;
  /** Logged − estimated; positive means over. */
  varianceMinutes: number;
  /** Logged ÷ estimated, or null when there is no estimate. */
  ratio: number | null;
  outcome: EstimateOutcome;
};

export type EstimateGroupInput = {
  groupName: string;
  estimatedMinutes: number;
  loggedMinutes: number;
};

export type EstimateGroupResult = EstimateGroupInput & {
  ratio: number | null;
  outcome: EstimateOutcome;
};

export type EstimateAccuracy = {
  projects: EstimateProjectResult[];
  /** Projects judged on their estimate (on, over or under). */
  scoredCount: number;
  onCount: number;
  overCount: number;
  underCount: number;
  checkLoggingCount: number;
  noEstimateCount: number;
  /** Totals across the scored projects only. */
  scoredEstimatedMinutes: number;
  scoredLoggedMinutes: number;
  /** Hours beyond the estimate on the projects that ran over, and how much of it was unplanned. */
  overrunMinutes: number;
  overrunUnplannedMinutes: number;
  /** Middle project's logged ÷ estimated, across scored projects. */
  medianRatio: number | null;
};

function finite(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function estimateOutcome(estimatedMinutes: number, loggedMinutes: number): EstimateOutcome {
  if (!(estimatedMinutes > 0)) return "noEstimate";
  const ratio = loggedMinutes / estimatedMinutes;
  if (ratio < LOW_LOGGING_SHARE) return "checkLogging";
  if (ratio > 1 + ON_ESTIMATE_TOLERANCE) return "over";
  if (ratio < 1 - ON_ESTIMATE_TOLERANCE) return "under";
  return "on";
}

const MISS_ORDER: Record<EstimateOutcome, number> = {
  over: 0,
  under: 1,
  on: 2,
  checkLogging: 3,
  noEstimate: 4,
};

export function estimateAccuracy(projects: readonly EstimateProjectInput[]): EstimateAccuracy {
  const results: EstimateProjectResult[] = projects.map((project) => {
    const estimatedMinutes = finite(project.canonicalEstimatedMinutes);
    const loggedMinutes = finite(project.loggedMinutes);
    return {
      id: project.id,
      name: project.name,
      projectNumber: project.projectNumber,
      estimatedMinutes,
      loggedMinutes,
      unplannedMinutes: finite(project.unplannedLoggedMinutes),
      varianceMinutes: loggedMinutes - estimatedMinutes,
      ratio: estimatedMinutes > 0 ? loggedMinutes / estimatedMinutes : null,
      outcome: estimateOutcome(estimatedMinutes, loggedMinutes),
    };
  });
  // Biggest misses first (over, then under, by size of the miss), then the rest.
  results.sort(
    (a, b) =>
      MISS_ORDER[a.outcome] - MISS_ORDER[b.outcome] ||
      Math.abs(b.varianceMinutes) - Math.abs(a.varianceMinutes),
  );
  const scored = results.filter(
    (row) => row.outcome === "on" || row.outcome === "over" || row.outcome === "under",
  );
  const over = scored.filter((row) => row.outcome === "over");
  const ratios = scored.map((row) => row.ratio as number).sort((a, b) => a - b);
  const middle = Math.floor(ratios.length / 2);
  return {
    projects: results,
    scoredCount: scored.length,
    onCount: scored.filter((row) => row.outcome === "on").length,
    overCount: over.length,
    underCount: scored.filter((row) => row.outcome === "under").length,
    checkLoggingCount: results.filter((row) => row.outcome === "checkLogging").length,
    noEstimateCount: results.filter((row) => row.outcome === "noEstimate").length,
    scoredEstimatedMinutes: scored.reduce((sum, row) => sum + row.estimatedMinutes, 0),
    scoredLoggedMinutes: scored.reduce((sum, row) => sum + row.loggedMinutes, 0),
    overrunMinutes: over.reduce((sum, row) => sum + row.varianceMinutes, 0),
    // Unplanned time explains at most the overrun itself.
    overrunUnplannedMinutes: over.reduce(
      (sum, row) => sum + Math.min(row.unplannedMinutes, row.varianceMinutes),
      0,
    ),
    medianRatio: ratios.length
      ? ratios.length % 2
        ? ratios[middle]
        : (ratios[middle - 1] + ratios[middle]) / 2
      : null,
  };
}

/** Work groups, judged the same way; groups with no estimate (such as Admin) say so. */
export function estimateAccuracyByGroup(
  groups: readonly EstimateGroupInput[],
): EstimateGroupResult[] {
  return groups
    .filter((group) => group.estimatedMinutes > 0 || group.loggedMinutes > 0)
    .map((group) => ({
      ...group,
      ratio: group.estimatedMinutes > 0 ? group.loggedMinutes / group.estimatedMinutes : null,
      outcome: estimateOutcome(group.estimatedMinutes, group.loggedMinutes),
    }));
}

/* ---------- Active projects: where each is heading ---------- */

/**
 * Active projects are judged on their projected finish: hours logged so far plus the remaining
 * estimates on open tasks, against the estimate, with the same ±10% band. When an open task still
 * needs an estimate the projection is unknown, so the project is "can't project yet" (never a
 * guess). A project already past its whole estimate is called out on its own.
 */

export type ProjectedOutcome = "on" | "over" | "under" | "cannotProject" | "noEstimate";

export type ProjectedInput = {
  id: string;
  name: string;
  projectNumber: string | null;
  estimatedMinutes: number;
  loggedMinutes: number;
  /** Logged + remaining estimates; null when an open task has no estimate. */
  projectedMinutes: number | null;
  unplannedMinutes: number;
  /** Open tasks that need an estimate before the project can be projected. */
  tasksToEstimate: number;
};

export type ProjectedResult = ProjectedInput & {
  /** Projected − estimated; null when it can't be projected. */
  varianceMinutes: number | null;
  /** Projected ÷ estimated. */
  ratio: number | null;
  /** Logged so far ÷ estimated. */
  usedRatio: number | null;
  alreadyOver: boolean;
  outcome: ProjectedOutcome;
};

export type ProjectedAccuracy = {
  projects: ProjectedResult[];
  scoredCount: number;
  onCount: number;
  overCount: number;
  underCount: number;
  cannotProjectCount: number;
  tasksToEstimate: number;
  noEstimateCount: number;
  alreadyOverCount: number;
  scoredEstimatedMinutes: number;
  scoredProjectedMinutes: number;
  /** Hours the projects heading over are expected to need beyond their estimates. */
  projectedOverrunMinutes: number;
};

export function projectedOutcome(
  estimatedMinutes: number,
  projectedMinutes: number | null,
): ProjectedOutcome {
  if (!(estimatedMinutes > 0)) return "noEstimate";
  if (projectedMinutes === null) return "cannotProject";
  const ratio = projectedMinutes / estimatedMinutes;
  if (ratio > 1 + ON_ESTIMATE_TOLERANCE) return "over";
  if (ratio < 1 - ON_ESTIMATE_TOLERANCE) return "under";
  return "on";
}

const PROJECTED_ORDER: Record<ProjectedOutcome, number> = {
  over: 0,
  under: 1,
  on: 2,
  cannotProject: 3,
  noEstimate: 4,
};

export function projectedAccuracy(projects: readonly ProjectedInput[]): ProjectedAccuracy {
  const results: ProjectedResult[] = projects.map((project) => {
    const estimated = finite(project.estimatedMinutes);
    const projected = project.projectedMinutes === null ? null : finite(project.projectedMinutes);
    return {
      ...project,
      estimatedMinutes: estimated,
      loggedMinutes: finite(project.loggedMinutes),
      projectedMinutes: projected,
      unplannedMinutes: finite(project.unplannedMinutes),
      varianceMinutes: projected === null || !(estimated > 0) ? null : projected - estimated,
      ratio: projected === null || !(estimated > 0) ? null : projected / estimated,
      usedRatio: estimated > 0 ? finite(project.loggedMinutes) / estimated : null,
      alreadyOver: estimated > 0 && finite(project.loggedMinutes) > estimated,
      outcome: projectedOutcome(estimated, projected),
    };
  });
  results.sort(
    (a, b) =>
      PROJECTED_ORDER[a.outcome] - PROJECTED_ORDER[b.outcome] ||
      Math.abs(b.varianceMinutes ?? 0) - Math.abs(a.varianceMinutes ?? 0) ||
      b.tasksToEstimate - a.tasksToEstimate,
  );
  const scored = results.filter(
    (row) => row.outcome === "on" || row.outcome === "over" || row.outcome === "under",
  );
  const cannot = results.filter((row) => row.outcome === "cannotProject");
  return {
    projects: results,
    scoredCount: scored.length,
    onCount: scored.filter((row) => row.outcome === "on").length,
    overCount: scored.filter((row) => row.outcome === "over").length,
    underCount: scored.filter((row) => row.outcome === "under").length,
    cannotProjectCount: cannot.length,
    tasksToEstimate: cannot.reduce((sum, row) => sum + row.tasksToEstimate, 0),
    noEstimateCount: results.filter((row) => row.outcome === "noEstimate").length,
    alreadyOverCount: results.filter((row) => row.alreadyOver).length,
    scoredEstimatedMinutes: scored.reduce((sum, row) => sum + row.estimatedMinutes, 0),
    scoredProjectedMinutes: scored.reduce((sum, row) => sum + (row.projectedMinutes ?? 0), 0),
    projectedOverrunMinutes: scored
      .filter((row) => row.outcome === "over")
      .reduce((sum, row) => sum + (row.varianceMinutes ?? 0), 0),
  };
}

export type ProjectedGroupInput = {
  groupName: string;
  estimatedMinutes: number | null;
  loggedMinutes: number;
  /** Null when a task in the group needs an estimate. */
  projectedMinutes: number | null;
};

export type ProjectedGroupResult = {
  groupName: string;
  estimatedMinutes: number;
  loggedMinutes: number;
  projectedMinutes: number;
  /** Projects whose part of this group can't be projected yet (left out of the totals). */
  unprojectedProjects: number;
  ratio: number | null;
  outcome: ProjectedOutcome;
};

/** Work groups across active projects: projected finish where every part can be projected. */
export function projectedAccuracyByGroup(
  stages: readonly ProjectedGroupInput[],
): ProjectedGroupResult[] {
  const byName = new Map<string, ProjectedGroupResult>();
  for (const stage of stages) {
    const row = byName.get(stage.groupName) ?? {
      groupName: stage.groupName,
      estimatedMinutes: 0,
      loggedMinutes: 0,
      projectedMinutes: 0,
      unprojectedProjects: 0,
      ratio: null,
      outcome: "noEstimate" as ProjectedOutcome,
    };
    if (stage.projectedMinutes === null) row.unprojectedProjects += 1;
    else {
      row.estimatedMinutes += finite(stage.estimatedMinutes);
      row.loggedMinutes += finite(stage.loggedMinutes);
      row.projectedMinutes += finite(stage.projectedMinutes);
    }
    byName.set(stage.groupName, row);
  }
  return [...byName.values()]
    .filter(
      (row) => row.estimatedMinutes > 0 || row.projectedMinutes > 0 || row.unprojectedProjects,
    )
    .map((row) => ({
      ...row,
      ratio: row.estimatedMinutes > 0 ? row.projectedMinutes / row.estimatedMinutes : null,
      outcome:
        row.estimatedMinutes > 0
          ? projectedOutcome(row.estimatedMinutes, row.projectedMinutes)
          : row.unprojectedProjects
            ? "cannotProject"
            : "noEstimate",
    }));
}
