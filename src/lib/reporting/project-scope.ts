import { isProjectFinished } from "@/lib/calculations/project-completion";

/**
 * Which projects the Company Overview covers. Active uses the same rule as the Monday meeting
 * (Teamwork status "active", not completed or archived); Completed uses the shared finished rule.
 * Projects in neither group (for example on hold) appear only under All.
 */
export type ProjectScope = "active" | "completed" | "all";

export const PROJECT_SCOPES: Array<{ value: ProjectScope; label: string }> = [
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "all", label: "All" },
];

export function parseProjectScope(value: string | undefined): ProjectScope {
  return value === "completed" || value === "all" ? value : "active";
}

type ScopedProject = {
  status: string;
  archivedAt?: Date | string | null;
  completedAt?: Date | string | null;
};

export function isActiveProject(project: ScopedProject): boolean {
  return project.status.trim().toLowerCase() === "active" && !isProjectFinished(project);
}

export function projectInScope(project: ScopedProject, scope: ProjectScope): boolean {
  if (scope === "all") return true;
  if (scope === "completed") return isProjectFinished(project);
  return isActiveProject(project);
}

/** The date a finished project closed: completed, then archived, then its planned end date. */
export function projectFinishedOn(project: {
  completedAt: Date | null;
  archivedAt: Date | null;
  endDate: string | null;
}): { date: Date | string; basis: "Completed" | "Archived" | "End date" } | null {
  if (project.completedAt) return { date: project.completedAt, basis: "Completed" };
  if (project.archivedAt) return { date: project.archivedAt, basis: "Archived" };
  if (project.endDate) return { date: project.endDate, basis: "End date" };
  return null;
}
