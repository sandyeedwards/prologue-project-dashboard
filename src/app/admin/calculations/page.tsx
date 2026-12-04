import { count, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { MarginText } from "@/components/reporting-ui";
import { requireRole } from "@/lib/auth/session";
import { getDb } from "@/db/client";
import { REPORTING_RULES } from "@/config/reporting-rules";
import { reportingTimestamp } from "@/lib/reporting/format";
import { syncFreshness, timeAgo } from "@/lib/reporting/sync-freshness";
import {
  calculationRuns,
  dataQualityIssues,
  projectMetrics,
  projects,
  taskMetrics,
} from "@/db/schema";

export const dynamic = "force-dynamic";

function money(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Missing";
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return "Missing";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(parsed);
}

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const HEALTH: Record<string, { label: string; tone: string }> = {
  GREEN: { label: "Healthy", tone: "good" },
  AMBER: { label: "At risk", tone: "watch" },
  RED: { label: "Unhealthy", tone: "bad" },
  GRAY: { label: "Not rated", tone: "none" },
};

/** The headline: did the last calculation finish, and is it recent. */
function runStatus(status: string | null, completedAt: Date | null, now: Date) {
  if (!status) {
    return { tone: "watch", label: "Not calculated yet", detail: "Report figures are empty." };
  }
  const when = completedAt
    ? `Last calculated ${timeAgo(completedAt, now)} (${reportingTimestamp(completedAt)}).`
    : "";
  const fresh = syncFreshness(completedAt, status, now);
  if (status === "RUNNING") return { tone: "watch", label: "Calculating", detail: when };
  if (status === "FAILED") {
    return {
      tone: "bad",
      label: "Last calculation failed",
      detail: `${when} Reports show the figures from before it.`.trim(),
    };
  }
  const warned = status === "SUCCEEDED_WITH_WARNINGS";
  if (fresh === "stale") {
    return {
      tone: "watch",
      label: warned ? "Stale, finished with warnings" : "Stale",
      detail: `${when} Figures recalculate after each 7 AM and 4 PM Eastern sync.`,
    };
  }
  return warned
    ? { tone: "watch", label: "Finished with warnings", detail: when }
    : { tone: "good", label: "Current", detail: when };
}

export default async function CalculationsAdminPage() {
  const session = await requireRole("ADMIN", "/admin/calculations");
  const db = getDb();
  const [latestRun] = await db
    .select()
    .from(calculationRuns)
    .orderBy(desc(calculationRuns.startedAt))
    .limit(1);
  const [[projectCount], [taskCount], [issueCount]] = await Promise.all([
    db.select({ value: count() }).from(projectMetrics),
    db.select({ value: count() }).from(taskMetrics),
    db.select({ value: count() }).from(dataQualityIssues),
  ]);
  const [pilot] = await db
    .select({
      name: projects.name,
      healthBand: projectMetrics.healthBand,
      forecastCost: projectMetrics.forecastCost,
      forecastMarginPercent: projectMetrics.forecastMarginPercent,
      isProvisional: projectMetrics.isProvisional,
      details: projectMetrics.details,
    })
    .from(projects)
    .innerJoin(projectMetrics, eq(projectMetrics.projectId, projects.id))
    .where(eq(projects.projectNumber, REPORTING_RULES.calculationPilotProjectNumber))
    .limit(1);

  const now = new Date();
  const status = runStatus(latestRun?.status ?? null, toDate(latestRun?.completedAt), now);
  // With no calculation yet, zero rows means "nothing to show", not "zero".
  const calculated = Boolean(latestRun);
  const shown = (value: number) => (calculated ? value.toLocaleString("en-US") : "—");
  const health = pilot
    ? (HEALTH[pilot.healthBand] ?? { label: pilot.healthBand, tone: "none" })
    : null;

  return (
    <AppShell user={session.user}>
      <main className="shell shell--wide calculations-page">
        <section className="report-titlebar report-titlebar--executive">
          <div className="report-titlebar__copy">
            <p className="eyebrow">Guide · Tools · Admin only</p>
            <h1>Calculations</h1>
            <p>
              Whether report figures (cost, margin, forecasts and health) were recalculated after
              the latest Teamwork import.
            </p>
          </div>
          <div className="report-titlebar__actions">
            <Link className="button button--secondary" href="/help">
              ← Guide
            </Link>
          </div>
        </section>

        <section className="panel panel--single calculations-status" aria-labelledby="calc-status">
          <h2 id="calc-status" className={`teamwork-status__line sync-tone--${status.tone}`}>
            {status.label}
            {status.detail ? (
              <span className="teamwork-status__detail">{status.detail}</span>
            ) : null}
          </h2>
          {!calculated ? (
            <p>
              The calculation runs after each Teamwork sync. Ask the developer if it has never run.
            </p>
          ) : null}

          <dl className="calculations-counts">
            <div>
              <dt>Projects calculated</dt>
              <dd>{shown(projectCount.value)}</dd>
            </div>
            <div>
              <dt>Tasks calculated</dt>
              <dd>{shown(taskCount.value)}</dd>
            </div>
            <div>
              <dt>Reporting issues recorded</dt>
              <dd>
                {calculated ? (
                  <Link href="/teamwork-issues" className="calculations-counts__issues">
                    {issueCount.value.toLocaleString("en-US")}
                    <span> see Reporting Issues →</span>
                  </Link>
                ) : (
                  "—"
                )}
              </dd>
            </div>
          </dl>
        </section>

        <section className="panel panel--single" aria-labelledby="calc-pilot">
          <h2 id="calc-pilot">
            Spot check:{" "}
            {pilot?.name ?? `${REPORTING_RULES.calculationPilotProjectNumber} (not calculated)`}
          </h2>
          <p className="calculations-pilot__intro">
            One known project, to compare against the figures you expect.
          </p>
          {pilot && health ? (
            <dl className="teamwork-status__facts calculations-pilot">
              <div>
                <dt>Health</dt>
                <dd>
                  <span className={`sync-result sync-tone--${health.tone}`}>{health.label}</span>
                </dd>
              </div>
              <div>
                <dt>Forecast cost</dt>
                <dd>{money(pilot.forecastCost)}</dd>
              </div>
              <div>
                <dt>Forecast margin</dt>
                <dd>
                  <MarginText value={pilot.forecastMarginPercent} />
                </dd>
              </div>
              <div>
                <dt>Provisional</dt>
                <dd>{pilot.isProvisional ? "Yes" : "No"}</dd>
              </div>
              <div>
                <dt>Projected outsourced cost</dt>
                <dd>
                  {money(
                    (pilot.details as Record<string, unknown> | null)?.projectedOutsourcedCost as
                      string | number | null | undefined,
                  )}
                </dd>
              </div>
            </dl>
          ) : (
            <p>This project has no figures yet. They appear after the next calculation.</p>
          )}
        </section>
      </main>
    </AppShell>
  );
}
