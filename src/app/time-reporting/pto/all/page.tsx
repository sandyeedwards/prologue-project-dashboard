import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth/session";
import {
  ptoDays,
  ptoDaysLabel,
  ptoDaysLongLabel,
  ptoHoursLabel,
} from "@/lib/reporting/pto-display";
import { getTimeReportingReport } from "@/lib/reporting/time-reporting-data";
import { PtoAllowanceForm } from "./allowance-form";

/** Fewer than 2 days left counts as near the allowance (owner's threshold). */
const NEAR_ALLOWANCE_MINUTES = 2 * 8 * 60;

export const dynamic = "force-dynamic";

function allowanceDaysInput(minutes: number): string {
  const days = ptoDays(minutes);

  return Number.isInteger(days) ? String(days) : days.toFixed(1);
}

export default async function AllPtoPage() {
  const session = await requireRole("ADMIN", "/time-reporting/pto/all");

  const report = await getTimeReportingReport();

  return (
    <AppShell user={session.user} contentTone="portfolio">
      <main className="shell shell--wide time-reporting-page">
        <section className="report-titlebar report-titlebar--executive">
          <div className="report-titlebar__copy">
            <p className="eyebrow">Calendar year {report.ptoYear}</p>

            <h1>All PTO</h1>

            <p>
              Review PTO usage across the team and manage individual annual allowances directly from
              each employee card.
            </p>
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

          <Link
            href="/time-reporting/pto/all"
            className="time-reporting-subnav__item time-reporting-subnav__item--active"
            aria-current="page"
          >
            <strong>All PTO</strong>
            <span>Balances &amp; allowances</span>
          </Link>
        </nav>

        <section className="pto-admin-heading">
          <div>
            <p className="eyebrow">Administrator view</p>
            <h2>Employee PTO Balances</h2>

            <p>
              The standard allowance is 120 hours, or 15 eight-hour days. Individual annual
              allowances can be changed below.
            </p>
          </div>

          <span className="report-date-chip">{report.employees.length} employees</span>
        </section>

        <section className="pto-admin-grid">
          {/* Who needs attention first: over allowance, then fewest days left. */}
          {[...report.employees]
            .sort(
              (a, b) =>
                a.ptoRemainingMinutes - b.ptoRemainingMinutes || a.name.localeCompare(b.name),
            )
            .map((employee) => {
              const hasAllowance = employee.ptoAllowanceMinutes > 0;
              const usedPercent = hasAllowance
                ? (employee.ptoUsedMinutes / employee.ptoAllowanceMinutes) * 100
                : null;

              const overAllowance = employee.ptoRemainingMinutes < 0;
              const overMinutes = Math.abs(Math.min(employee.ptoRemainingMinutes, 0));
              const nearAllowance =
                !overAllowance &&
                hasAllowance &&
                employee.ptoRemainingMinutes < NEAR_ALLOWANCE_MINUTES;
              // No allowance: a dash, never 0%; any PTO used is already over, drawn as a full bar.
              const cappedUsedPercent =
                usedPercent === null
                  ? employee.ptoUsedMinutes > 0
                    ? 100
                    : 0
                  : Math.max(0, Math.min(100, usedPercent));

              return (
                <article
                  className={
                    overAllowance ? "pto-admin-card pto-admin-card--warning" : "pto-admin-card"
                  }
                  key={employee.personId}
                >
                  <header className="pto-admin-card__header">
                    <div>
                      <h3>{employee.name}</h3>
                      <span>
                        {usedPercent === null
                          ? "— No allowance set"
                          : `${usedPercent.toFixed(1)}% of allowance used`}
                      </span>
                    </div>

                    <div className="pto-admin-card__status">
                      <strong className={overAllowance ? "pto-value--warning" : undefined}>
                        {overAllowance
                          ? `${ptoDaysLongLabel(overMinutes)} over`
                          : `${ptoDaysLongLabel(employee.ptoRemainingMinutes)} left`}
                      </strong>
                      {/* Status in a word and a shape, like My PTO. */}
                      {overAllowance ? (
                        <span className="margin-badge margin-badge--red">Over allowance</span>
                      ) : nearAllowance ? (
                        <span className="margin-badge margin-badge--yellow">Near allowance</span>
                      ) : null}
                    </div>
                  </header>

                  <div className="pto-admin-progress" aria-hidden="true">
                    <span
                      className={
                        overAllowance
                          ? "pto-admin-progress__used pto-admin-progress__used--over"
                          : "pto-admin-progress__used"
                      }
                      style={{
                        width: `${cappedUsedPercent}%`,
                      }}
                    />
                  </div>

                  <div className="pto-admin-card__metrics">
                    <div>
                      <span>Used</span>
                      <strong className={overAllowance ? "pto-value--warning" : undefined}>
                        {ptoDaysLabel(employee.ptoUsedMinutes)}
                      </strong>
                      <small>{ptoHoursLabel(employee.ptoUsedMinutes)}</small>
                    </div>

                    <div>
                      <span>Allowance</span>
                      <strong>{ptoDaysLabel(employee.ptoAllowanceMinutes)}</strong>
                      <small>{ptoHoursLabel(employee.ptoAllowanceMinutes)}</small>
                    </div>

                    <div>
                      <span>{overAllowance ? "Over by" : "Remaining"}</span>
                      <strong className={overAllowance ? "pto-value--warning" : undefined}>
                        {ptoDaysLabel(overAllowance ? overMinutes : employee.ptoRemainingMinutes)}
                      </strong>
                      <small>
                        {ptoHoursLabel(overAllowance ? overMinutes : employee.ptoRemainingMinutes)}
                      </small>
                    </div>
                  </div>

                  <PtoAllowanceForm
                    personId={employee.personId}
                    personName={employee.name}
                    calendarYear={report.ptoYear}
                    defaultDays={allowanceDaysInput(employee.ptoAllowanceMinutes)}
                  />
                </article>
              );
            })}
        </section>
      </main>
    </AppShell>
  );
}
