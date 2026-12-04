import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { MetricCard } from "@/components/reporting-ui";
import { requireRole } from "@/lib/auth/session";
import {
  getEmployeeLaborRows,
  getLatestTeamworkSyncDiagnostics,
} from "@/lib/reporting/dashboard-data";
import { hours, money, percent, reportingTimestamp } from "@/lib/reporting/format";

export const dynamic = "force-dynamic";

/** Coverage in a word-free shape plus the number: ● all entries costed, ◆ some, ▲ none. */
function coverageTone(value: number): "complete" | "partial" | "none" {
  return value >= 100 ? "complete" : value > 0 ? "partial" : "none";
}

export default async function ManagerPage() {
  const session = await requireRole("MANAGER", "/manager");
  const [people, sync] = await Promise.all([
    getEmployeeLaborRows(),
    getLatestTeamworkSyncDiagnostics().catch(() => null),
  ]);
  const totalMinutes = people.reduce((sum, person) => sum + person.loggedMinutes, 0);
  const knownCost = people.reduce(
    (sum, person) => sum + (person.actualLaborCost === null ? 0 : Number(person.actualLaborCost)),
    0,
  );
  // People with no logged time have no cost to cover, so they are shown apart, not as a gap.
  const withTime = people.filter((person) => person.timeEntryCount > 0);
  const noTimeCount = people.length - withTime.length;
  const covered = withTime.filter((person) => person.actualLaborCost !== null).length;
  const missing = withTime.length - covered;
  const lastSync = sync?.lastSuccessfulCompletedAt ?? null;

  return (
    <AppShell user={session.user}>
      <main className="shell shell--wide labor-page">
        <section className="report-titlebar report-titlebar--executive">
          <div className="report-titlebar__copy">
            <p className="eyebrow">Guide · Tools · Manager and Admin only</p>
            <h1>Labor analysis</h1>
            <p>
              Logged hours and total labor cost by employee, across all time imported from Teamwork.
              Shows totals only; individual hourly rates are not listed.
            </p>
          </div>
          <div className="report-titlebar__actions">
            <span className="report-date-chip">
              {lastSync ? `Data as of ${reportingTimestamp(lastSync)}` : "No successful sync yet"}
            </span>
            <Link className="button button--secondary" href="/help">
              ← Guide
            </Link>
          </div>
        </section>

        <section className="metric-grid metric-grid--four labor-kpis">
          <MetricCard
            label="Employees"
            value={people.length}
            detail="Active staff with a Teamwork account"
          />
          <MetricCard
            label="Logged time"
            value={hours(totalMinutes)}
            detail="All time imported from Teamwork"
          />
          <MetricCard
            label="Known labor cost"
            value={<span className="labor-cost">{money(knownCost)}</span>}
            detail={
              <span className={`labor-status labor-status--${missing ? "partial" : "complete"}`}>
                {missing
                  ? `Covers ${covered} of ${withTime.length} employees with time`
                  : "Covers every employee with time"}
              </span>
            }
            help="The sum of the cost Teamwork reported for logged time. Employees whose time has no reported cost are left out, never counted as $0."
          />
          <MetricCard
            label="Cost coverage"
            value={`${covered} of ${withTime.length}`}
            detail={
              <>
                <span className={`labor-status labor-status--${missing ? "partial" : "complete"}`}>
                  {missing
                    ? `Partial: ${missing} ${missing === 1 ? "employee" : "employees"} without cost`
                    : "Complete"}
                </span>
                {noTimeCount ? (
                  <span className="labor-kpi-note"> · {noTimeCount} with no time logged</span>
                ) : null}
              </>
            }
            help="Employees with logged time whose entries carry a Teamwork-reported cost. Missing cost is not treated as zero."
          />
        </section>

        <section className="report-section">
          <div className="section-heading">
            <div>
              <h2>Hours and labor cost by employee</h2>
              <p className="section-description">
                Cost coverage is the share of an employee&apos;s time entries that carry a
                Teamwork-reported cost. Gaps are fixed in Teamwork, then appear after the next sync.
              </p>
            </div>
          </div>
          {people.length ? (
            <div className="table-wrap report-table-wrap">
              <table className="data-table labor-table">
                <caption className="visually-hidden">Hours and labor cost by employee</caption>
                <thead>
                  <tr>
                    <th scope="col">Employee</th>
                    <th scope="col" className="num">
                      Hours
                    </th>
                    <th scope="col" className="num">
                      Labor cost
                    </th>
                    <th scope="col">Cost coverage</th>
                    <th scope="col" className="num">
                      Projects
                    </th>
                    <th scope="col" className="num">
                      Time entries
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {people.map((person) => {
                    const noTime = person.timeEntryCount === 0;
                    return (
                      <tr key={person.personId}>
                        <th scope="row">
                          <strong>{person.displayName || "Unnamed employee"}</strong>
                          <small className="table-subvalue">{person.email ?? "No email"}</small>
                        </th>
                        <td className="num">{noTime ? "—" : hours(person.loggedMinutes)}</td>
                        <td className="num">
                          {noTime ? (
                            <>
                              {"—"}
                              <small className="table-subvalue">No time logged</small>
                            </>
                          ) : (
                            <span className="labor-cost">{money(person.actualLaborCost)}</span>
                          )}
                        </td>
                        <td>
                          {noTime ? (
                            "—"
                          ) : (
                            <span
                              className={`labor-status labor-status--${coverageTone(person.costCoveragePercent)}`}
                            >
                              {percent(person.costCoveragePercent)}
                            </span>
                          )}
                        </td>
                        <td className="num labor-table__muted">{person.projectCount}</td>
                        <td className="num labor-table__muted">{person.timeEntryCount}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty-panel">
              No active staff found yet. Employees appear after the next Teamwork sync.
            </p>
          )}
        </section>
      </main>
    </AppShell>
  );
}
