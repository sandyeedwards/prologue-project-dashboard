import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth/session";
import { getDb } from "@/db/client";
import { syncRuns, teamworkConnections } from "@/db/schema";
import { TeamworkSyncControl } from "./sync-control";
import { reportingTimestamp } from "@/lib/reporting/format";
import {
  nextScheduledSync,
  syncFreshness,
  timeAgo,
  type SyncFreshness,
} from "@/lib/reporting/sync-freshness";

export const dynamic = "force-dynamic";

const RUN_KIND: Record<string, string> = {
  INITIAL_IMPORT: "Initial import",
  NIGHTLY: "Scheduled",
  MANUAL: "Started here",
  SNAPSHOT: "Snapshot",
};

const RUN_RESULT: Record<string, { label: string; tone: string }> = {
  SUCCEEDED: { label: "Succeeded", tone: "good" },
  SUCCEEDED_WITH_WARNINGS: { label: "Succeeded with warnings", tone: "watch" },
  RUNNING: { label: "Running", tone: "watch" },
  FAILED: { label: "Failed", tone: "bad" },
};

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** The headline: is the reporting data current, and if not, why. */
function statusLine(freshness: SyncFreshness, lastImport: Date | null, now: Date) {
  const age = lastImport ? `Last sync ${timeAgo(lastImport, now)}` : "No sync yet";
  switch (freshness) {
    case "current":
      return { tone: "good", label: "Current", detail: `${age}.` };
    case "stale":
      return {
        tone: "watch",
        label: "Stale",
        detail: `${age}. Syncs should run at 7 AM and 4 PM Eastern.`,
      };
    case "running":
      return { tone: "watch", label: "Sync running", detail: `${age}.` };
    case "failed":
      return {
        tone: "bad",
        label: "Last sync failed",
        detail: `${age}. Reports show data up to that import.`,
      };
    case "never":
      return { tone: "watch", label: "No data yet", detail: "Run the first sync." };
  }
}

export default async function TeamworkAdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireRole("ADMIN", "/admin/teamwork");
  const params = await searchParams;
  const db = getDb();
  const [connection] = await db
    .select({
      installationName: teamworkConnections.installationName,
      apiEndpoint: teamworkConnections.apiEndpoint,
      connectedAt: teamworkConnections.connectedAt,
      lastVerifiedAt: teamworkConnections.lastVerifiedAt,
      lastSyncAt: teamworkConnections.lastSyncAt,
    })
    .from(teamworkConnections)
    .where(eq(teamworkConnections.isActive, true))
    .limit(1);
  const runs = await db.select().from(syncRuns).orderBy(desc(syncRuns.startedAt)).limit(10);

  const now = new Date();
  const lastImport = toDate(connection?.lastSyncAt);
  const status = connection
    ? statusLine(syncFreshness(lastImport, runs[0]?.status ?? null, now), lastImport, now)
    : { tone: "bad", label: "Not connected", detail: "Reports can’t sync from Teamwork." };
  const nextSync = reportingTimestamp(nextScheduledSync(now));

  return (
    <AppShell user={session.user}>
      <main className="shell shell--wide teamwork-admin-page">
        <section className="report-titlebar report-titlebar--executive">
          <div className="report-titlebar__copy">
            <p className="eyebrow">Guide · Tools · Admin only</p>
            <h1>Teamwork connection</h1>
            <p>
              The read-only Teamwork connection every report draws from. Syncs run automatically at
              7 AM and 4 PM Eastern.
            </p>
          </div>
          <div className="report-titlebar__actions">
            <Link className="button button--secondary" href="/help">
              ← Guide
            </Link>
          </div>
        </section>

        <section className="panel panel--single teamwork-status" aria-labelledby="teamwork-status">
          <h2 id="teamwork-status" className={`teamwork-status__line sync-tone--${status.tone}`}>
            {status.label}
            <span className="teamwork-status__detail">{status.detail}</span>
          </h2>

          {params.connected ? (
            <p className="notice">
              Teamwork is connected. Ask the developer to run the first sync before using the
              reports.
            </p>
          ) : null}
          {params.error ? (
            <p className="notice notice--error" role="alert">
              Teamwork did not authorize the connection: {params.error}
            </p>
          ) : null}

          {connection ? (
            <dl className="teamwork-status__facts">
              <div>
                <dt>Installation</dt>
                <dd>{connection.installationName}</dd>
              </div>
              <div>
                <dt>Teamwork site</dt>
                <dd>{connection.apiEndpoint}</dd>
              </div>
              <div>
                <dt>Last successful sync</dt>
                <dd>{reportingTimestamp(lastImport)}</dd>
              </div>
              <div>
                <dt>Next automatic sync</dt>
                <dd>{nextSync}</dd>
              </div>
            </dl>
          ) : (
            <>
              <p>
                Reports can’t sync until Teamwork is connected. Ask the developer to connect it.
              </p>
              <details className="all-hands-settings__tech">
                <summary>Technical setup</summary>
                <p>
                  Add the Teamwork OAuth values to the environment, then open{" "}
                  <code>/api/teamwork/oauth/start?key=YOUR_SETUP_KEY</code> while signed in to
                  Teamwork as a Prologue administrator.
                </p>
              </details>
            </>
          )}

          <TeamworkSyncControl disabled={!connection} nextSync={nextSync} />
        </section>

        <section className="panel panel--single" aria-labelledby="teamwork-history">
          <h2 id="teamwork-history">Sync history</h2>
          {runs.length === 0 ? (
            <p>No sync has run yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table teamwork-runs">
                <caption className="visually-hidden">
                  The ten most recent syncs, newest first
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Started</th>
                    <th scope="col">Type</th>
                    <th scope="col">Result</th>
                    <th scope="col" className="numeric">
                      Records read
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((run) => {
                    const result = RUN_RESULT[run.status] ?? { label: run.status, tone: "watch" };
                    return (
                      <tr key={run.id}>
                        <td>{reportingTimestamp(run.startedAt)}</td>
                        <td>{RUN_KIND[run.kind] ?? run.kind}</td>
                        <td>
                          <span className={`sync-result sync-tone--${result.tone}`}>
                            {result.label}
                          </span>
                        </td>
                        <td className="numeric">
                          {run.recordsRead == null ? "—" : run.recordsRead.toLocaleString("en-US")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {runs.some((run) => run.status === "SUCCEEDED_WITH_WARNINGS") ? (
            <p className="teamwork-runs__note">
              Warnings are listed on <Link href="/teamwork-issues">Reporting Issues</Link>.
            </p>
          ) : null}
        </section>
      </main>
    </AppShell>
  );
}
