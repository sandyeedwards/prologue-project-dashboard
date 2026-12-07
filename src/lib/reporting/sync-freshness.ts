/**
 * Is the reporting data current? Teamwork syncs automatically at 7 AM and 4 PM Eastern. Data is
 * stale once a scheduled sync has been missed (allowing time for the run to finish).
 */
export const SCHEDULED_SYNC_HOURS = [7, 16] as const;
const GRACE_MINUTES = 90;
const HOUR_MS = 60 * 60 * 1000;

/** The instant of a wall-clock hour on an Eastern calendar date (handles daylight saving). */
function easternInstant(date: string, hour: number): Date {
  const probe = new Date(`${date}T${String(hour + 5).padStart(2, "0")}:00:00.000Z`);
  const offset =
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", timeZoneName: "shortOffset" })
      .formatToParts(probe)
      .find((part) => part.type === "timeZoneName")
      ?.value.match(/GMT([+-]\d{1,2})/)?.[1] ?? "-5";
  const hours = Number(offset);
  const sign = hours < 0 ? "-" : "+";
  return new Date(
    `${date}T${String(hour).padStart(2, "0")}:00:00.000${sign}${String(Math.abs(hours)).padStart(2, "0")}:00`,
  );
}

function easternDate(value: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(value);
}

function shiftDate(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** Scheduled sync times around `now`, oldest first. */
function scheduleAround(now: Date): Date[] {
  const today = easternDate(now);
  return [-1, 0, 1].flatMap((offset) =>
    SCHEDULED_SYNC_HOURS.map((hour) => easternInstant(shiftDate(today, offset), hour)),
  );
}

export function lastScheduledSync(now: Date): Date {
  return scheduleAround(now)
    .filter((time) => time <= now)
    .at(-1)!;
}

export function nextScheduledSync(now: Date): Date {
  return scheduleAround(now).find((time) => time > now)!;
}

/** "3 hours ago", "99 days ago", "just now". */
export function timeAgo(then: Date, now: Date): string {
  const minutes = Math.max(0, Math.round((now.getTime() - then.getTime()) / 60000));
  if (minutes < 2) return "just now";
  if (minutes < 90) return `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return `${hours} hours ago`;
  const days = Math.round(hours / 24);
  return `${days} days ago`;
}

export type SyncFreshness = "current" | "stale" | "never" | "failed" | "running";

export function syncFreshness(
  lastSuccessAt: Date | null,
  latestRunStatus: string | null,
  now: Date,
): SyncFreshness {
  if (latestRunStatus === "RUNNING") return "running";
  if (latestRunStatus === "FAILED") return "failed";
  if (!lastSuccessAt) return "never";
  const due = lastScheduledSync(now);
  // A scheduled run still has time to finish before the data counts as stale.
  const dueAndFinished = now.getTime() - due.getTime() > GRACE_MINUTES * 60000;
  const previousDue = new Date(due.getTime() - 1);
  const mustCover = dueAndFinished ? due : lastScheduledSync(previousDue);
  return lastSuccessAt.getTime() >= mustCover.getTime() - HOUR_MS / 4 ? "current" : "stale";
}

const SYNC_RUN_LABEL: Record<string, string> = {
  SUCCEEDED: "Succeeded",
  SUCCEEDED_WITH_WARNINGS: "Succeeded with warnings",
  RUNNING: "Running",
  FAILED: "Failed",
};

/** A sync run's status in words. */
export function syncRunLabel(status: string): string {
  return SYNC_RUN_LABEL[status] ?? status.replaceAll("_", " ").toLowerCase();
}
