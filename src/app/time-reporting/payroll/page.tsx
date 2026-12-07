import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { PayrollFilters } from "@/components/payroll-filters";
import { PayrollExportButton } from "@/components/payroll-export-button";
import { requireRole } from "@/lib/auth/session";
import { getPayrollReport } from "@/lib/reporting/payroll-data";
import { dateLabel, reportingTimestamp } from "@/lib/reporting/format";
import { mostRecentClosedPayPeriod, payPeriod } from "@/lib/reporting/pay-period";

export const dynamic = "force-dynamic";

function shortDate(date: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  }).format(new Date(`${date}T12:00:00Z`));
}

function shiftDate(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** The Eastern calendar date of an instant, to compare a sync time with period dates. */
function easternDate(value: Date | string): string | null {
  const instant = new Date(value);
  if (Number.isNaN(instant.valueOf())) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(instant);
}

export default async function PayrollPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user } = await requireRole("ADMIN", "/time-reporting/payroll");
  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const key of ["date", "type", "employee", "project"]) {
    const value = raw[key];
    if (typeof value === "string") params.set(key, value);
  }
  let invalidDate = false;
  try {
    payPeriod(params.get("date") || undefined);
  } catch {
    params.delete("date");
    invalidDate = true;
  }
  const report = await getPayrollReport(params);
  params.set("date", report.period.startDate);
  if (report.ptoOnly) params.delete("project");
  const employees = [...new Map(report.all.map((r) => [r.person_id, r.employee_name])).entries()];
  const projects = [...new Map(report.all.map((r) => [r.project_id, r.project_name])).entries()];
  const hours = report.rows.reduce((sum, row) => sum + row.minutes, 0) / 60;
  const changes = report.rows.filter((row) => row.changed_after_lock).length;
  const csv = `/api/payroll/export?${params.toString()}`;
  const pdf = `${csv}&format=pdf`;

  const { startDate, endDate } = report.period;
  const kind = report.ptoOnly ? "PTO" : "time";
  // PTO is logged in quarter-hours, so it keeps two decimals; other time uses one.
  const hoursText = (value: number) => `${value.toFixed(report.ptoOnly ? 2 : 1)} h`;
  const periodShort = `${shortDate(startDate)}–${shortDate(endDate)}`;
  const periodState =
    endDate < report.today ? "closed" : startDate > report.today ? "upcoming" : "open";
  const syncDate = report.lastSyncAt ? easternDate(report.lastSyncAt) : null;
  // The last sync before the period's end means time logged since then is not here yet.
  const syncIncomplete = !syncDate || syncDate < endDate;
  const lastClosed = mostRecentClosedPayPeriod(report.today);
  const scope = [
    report.employee
      ? (employees.find(([id]) => id === report.employee)?.[1] ?? "one employee")
      : "all employees",
    report.project ? (projects.find(([id]) => id === report.project)?.[1] ?? "one project") : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const periodHref = (date: string) => {
    const next = new URLSearchParams(params);
    next.set("date", date);
    return `/time-reporting/payroll?${next.toString()}`;
  };
  const perEmployee = [
    ...report.rows
      .reduce((map, row) => {
        const entry = map.get(row.person_id ?? row.employee_name) ?? {
          name: row.employee_name,
          minutes: 0,
          entries: 0,
          flagged: 0,
        };
        entry.minutes += row.minutes;
        entry.entries += 1;
        if (row.changed_after_lock) entry.flagged += 1;
        map.set(row.person_id ?? row.employee_name, entry);
        return map;
      }, new Map<string, { name: string; minutes: number; entries: number; flagged: number }>())
      .values(),
  ];

  return (
    <AppShell user={user} contentTone="portfolio">
      <main className="shell shell--wide payroll-page">
        <section className="report-titlebar report-titlebar--executive">
          <div className="report-titlebar__copy">
            <p className="eyebrow">Payroll export · {report.ptoOnly ? "PTO" : "Time"}</p>
            {/* The pay period is what payroll confirms first, so it is the headline. */}
            <h1>
              Pay period {dateLabel(startDate)} – {dateLabel(endDate)}
            </h1>
            <p className="payroll-page__period-meta">
              <span className={`payroll-status payroll-status--${periodState}`}>
                {periodState === "closed"
                  ? "Closed"
                  : periodState === "open"
                    ? `In progress · ends ${shortDate(endDate)}`
                    : "Upcoming"}
              </span>
              <Link href={periodHref(shiftDate(startDate, -1))}>← Previous period</Link>
              <Link href={periodHref(shiftDate(endDate, 1))}>Next period →</Link>
              {periodState !== "closed" || startDate !== lastClosed.startDate ? (
                <Link href={periodHref(lastClosed.startDate)}>
                  Last closed period ({shortDate(lastClosed.startDate)}–
                  {shortDate(lastClosed.endDate)})
                </Link>
              ) : null}
            </p>
          </div>
          <div className="report-titlebar__actions">
            <span className={`report-date-chip${syncIncomplete ? " payroll-sync--stale" : ""}`}>
              {report.lastSyncAt
                ? `Data as of ${reportingTimestamp(report.lastSyncAt)}`
                : "No successful sync yet"}
            </span>
          </div>
        </section>

        <nav className="time-reporting-subnav" aria-label="Time & Payroll sections">
          <Link href="/time-reporting" className="time-reporting-subnav__item">
            <strong>Overview</strong>
            <span>Utilization &amp; employee time</span>
          </Link>

          <Link href="/time-reporting/pto" className="time-reporting-subnav__item">
            <strong>My PTO</strong>
            <span>My annual PTO balance</span>
          </Link>

          <Link href="/time-reporting/pto/all" className="time-reporting-subnav__item">
            <strong>All PTO</strong>
            <span>Balances &amp; allowances</span>
          </Link>
        </nav>
        {invalidDate ? <p role="alert">Invalid date; showing the current pay period.</p> : null}
        <PayrollFilters
          date={startDate}
          ptoOnly={report.ptoOnly}
          employee={report.employee}
          project={report.project}
          employees={employees}
          projects={projects}
        />

        {syncIncomplete ? (
          <p className="payroll-warning" role="note">
            <strong>▲ Data incomplete:</strong>{" "}
            {syncDate
              ? `the last sync was ${dateLabel(syncDate)}, before this period ends on ${dateLabel(endDate)}. Time logged since then is not included.`
              : "Teamwork has not been synchronized yet."}
          </p>
        ) : null}
        {changes > 0 ? (
          <p className="payroll-warning" role="note">
            <strong>
              ◆ {changes} locked {changes === 1 ? "entry has" : "entries have"} source changes
            </strong>{" "}
            to review; they are tagged in the entries below. Deletions can only be flagged once
            received by the sync.
          </p>
        ) : null}

        <section className="notice payroll-summary">
          <div className="payroll-summary__total">
            <strong>{report.rows.length || !syncIncomplete ? hoursText(hours) : "—"}</strong>
            <span>
              {report.rows.length} {kind} {report.rows.length === 1 ? "entry" : "entries"} · {scope}
            </span>
          </div>
          <div className="payroll-actions">
            {report.rows.length ? (
              <PayrollExportButton
                csvUrl={csv}
                pdfUrl={pdf}
                label={`Export ${kind} · ${periodShort} · ${scope}`}
                periodLabel={`${dateLabel(startDate)} – ${dateLabel(endDate)}`}
              />
            ) : (
              <span className="payroll-export-empty" role="status">
                Nothing to export: no {report.ptoOnly ? "PTO " : ""}time
                {syncIncomplete ? " has been synchronized" : " is logged"} for {periodShort}
                {scope !== "all employees" ? ` (${scope})` : ""}.{" "}
                <Link href={periodHref(lastClosed.startDate)}>Go to the last closed period</Link>
              </span>
            )}
          </div>
          <details className="payroll-summary__about">
            <summary>About the export files</summary>
            <p>
              The CSV includes exact hours, earning type, and source employee IDs. Your ADP
              administrator can finalize its account-specific field mapping from the ADP template.
              The PDF is a branded summary of the same entries.
            </p>
          </details>
        </section>

        {perEmployee.length ? (
          <>
            {/* Payroll checks each person's total first; every entry is one click away. */}
            <div className="table-wrap">
              <table className="data-table payroll-people">
                <caption className="visually-hidden">Hours by employee for {periodShort}</caption>
                <thead>
                  <tr>
                    <th scope="col">Employee</th>
                    <th scope="col" className="num">
                      {report.ptoOnly ? "PTO" : "Hours"}
                    </th>
                    <th scope="col" className="num">
                      Entries
                    </th>
                    <th scope="col">Flags</th>
                  </tr>
                </thead>
                <tbody>
                  {perEmployee.map((person) => (
                    <tr key={person.name}>
                      <td>{person.name}</td>
                      <td className="num">{hoursText(person.minutes / 60)}</td>
                      <td className="num">{person.entries}</td>
                      <td>
                        {person.flagged ? (
                          <span className="payroll-flag">
                            ◆ {person.flagged} changed after lock
                          </span>
                        ) : (
                          <span className="payroll-flag--none">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <details className="payroll-entries">
              <summary>All {report.rows.length} entries</summary>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Employee</th>
                      <th scope="col">Work date</th>
                      <th scope="col">Project / task</th>
                      <th scope="col">Type</th>
                      <th scope="col" className="num">
                        Hours
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.rows.map((row) => (
                      <tr key={row.teamwork_id}>
                        <td>
                          {row.employee_name}
                          {row.changed_after_lock ? (
                            <span className="payroll-flag">◆ Changed after lock</span>
                          ) : null}
                        </td>
                        <td>{dateLabel(row.logged_date)}</td>
                        <td>
                          {row.project_name}
                          <br />
                          <small>{row.task_name}</small>
                        </td>
                        <td>{row.is_pto ? "PTO" : "Time"}</td>
                        <td className="num">{(row.minutes / 60).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        ) : null}
      </main>
    </AppShell>
  );
}
