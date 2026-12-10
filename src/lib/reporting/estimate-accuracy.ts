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
