import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { MarginBadge } from "@/components/reporting-ui";
import { requireUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

const ROLE_LABEL = { VIEWER: "Viewer", MANAGER: "Manager", ADMIN: "Admin" } as const;

export default async function HelpPage() {
  const session = await requireUser("/help");
  const role = session.user.role;
  const canManageLabor = role === "MANAGER" || role === "ADMIN";
  const isAdmin = role === "ADMIN";

  return (
    <AppShell user={session.user}>
      <main className="shell shell--wide guide-page forecast-palette">
        <section className="report-titlebar report-titlebar--executive">
          <div className="report-titlebar__copy">
            <p className="eyebrow">Help</p>
            <h1>Guide</h1>
            <p>
              What the colours and shapes mean, what to do when a number looks wrong, and what each
              page shows.
            </p>
          </div>
          <div className="report-titlebar__actions">
            <Link className="button button--primary" href="/dashboard">
              Open Company Overview
            </Link>
          </div>
        </section>

        <nav className="guide-topics" aria-label="Guide topics">
          <a href="#reading">Reading the numbers</a>
          <a href="#missing">Missing or wrong numbers</a>
          <a href="#pages">Pages</a>
          <a href="#costs">How costs are counted</a>
          {canManageLabor ? <a href="#tools">Tools</a> : null}
        </nav>

        <section id="reading" className="guide-section" aria-labelledby="reading-title">
          <h2 id="reading-title">Reading the numbers</h2>
          <div className="guide-grid">
            <article className="guide-card">
              <h3>Status shapes</h3>
              <p>Every status has a word and a shape, so it reads without colour.</p>
              <dl className="guide-key">
                <div>
                  <dt>
                    <span className="guide-shape guide-shape--good">●</span>
                  </dt>
                  <dd>Good, complete or held: for example Healthy, Closed, Held.</dd>
                </div>
                <div>
                  <dt>
                    <span className="guide-shape guide-shape--watch">◆</span>
                  </dt>
                  <dd>
                    Watch: provisional, near a limit, in progress or partial, for example At risk,
                    Near allowance, Provisional.
                  </dd>
                </div>
                <div>
                  <dt>
                    <span className="guide-shape guide-shape--problem">▲</span>
                  </dt>
                  <dd>
                    Needs attention: a problem, loss or overrun, for example Unhealthy, Over
                    allowance, Not marked held.
                  </dd>
                </div>
                <div>
                  <dt>
                    <span className="guide-shape guide-shape--missing">—</span>
                  </dt>
                  <dd>Missing or not yet known. It is never a zero.</dd>
                </div>
              </dl>
            </article>

            <article className="guide-card">
              <h3>Margin and health</h3>
              <p>
                <strong>Forecast margin</strong> badges:
              </p>
              <dl className="guide-key">
                <div>
                  <dt>
                    <MarginBadge value={62} />
                  </dt>
                  <dd>50% or more.</dd>
                </div>
                <div>
                  <dt>
                    <MarginBadge value={42} />
                  </dt>
                  <dd>
                    Above 35% and below 50%, or a provisional figure (missing inputs may lower it).
                  </dd>
                </div>
                <div>
                  <dt>
                    <MarginBadge value={30} />
                  </dt>
                  <dd>35% or lower. A low margin is not necessarily a loss.</dd>
                </div>
              </dl>
              <p>
                <strong>Project health</strong> comes from a health score (margin, tasks against
                schedule, hours used, overdue tasks and data completeness): <b>Healthy</b> at 80 or
                more, <b>At risk</b> from 60 to 79, <b>Unhealthy</b> below 60 or when a forecast
                loss or a missed end date forces it. <b>Not scored</b> means the financial data is
                not complete enough.
              </p>
            </article>

            <article className="guide-card">
              <h3>Chart colours</h3>
              <p>One colour per idea on the money and hours charts.</p>
              <dl className="guide-key">
                <div>
                  <dt>
                    <i className="guide-swatch guide-swatch--revenue" />
                  </dt>
                  <dd>Revenue and fee</dd>
                </div>
                <div>
                  <dt>
                    <i className="guide-swatch guide-swatch--cost" />
                  </dt>
                  <dd>Cost spent so far</dd>
                </div>
                <div>
                  <dt>
                    <i className="guide-swatch guide-swatch--remaining" />
                  </dt>
                  <dd>Estimated remaining cost (light, hatched)</dd>
                </div>
                <div>
                  <dt>
                    <i className="guide-swatch guide-swatch--profit" />
                  </dt>
                  <dd>Profit</dd>
                </div>
                <div>
                  <dt>
                    <i className="guide-swatch guide-swatch--loss" />
                  </dt>
                  <dd>Loss (red, always with a − sign)</dd>
                </div>
                <div>
                  <dt>
                    <i className="guide-swatch guide-swatch--hours" />
                  </dt>
                  <dd>Hours logged (time over the estimate is hatched red)</dd>
                </div>
              </dl>
              <p>
                Dashed lines are forecasts; solid lines are recorded. Time &amp; Payroll colours its
                own time categories, each named in its legend.
              </p>
            </article>
          </div>
        </section>

        <div className="guide-columns">
          <section id="missing" className="guide-section" aria-labelledby="missing-title">
            <h2 id="missing-title">Missing or wrong numbers</h2>
            <div className="guide-card guide-card--wide">
              <p>
                <strong>— means missing.</strong> A figure shows a dash when its inputs are missing
                or it cannot be worked out yet. It is never counted as zero, and totals say which
                projects or people they leave out.
              </p>
              <p>
                <strong>When a number looks wrong</strong>, open the project and its reporting
                issues, follow the link to Teamwork (or HubSpot for hosting), and correct the source
                there. Teamwork syncs automatically at 7 AM and 4 PM Eastern; the fix shows after
                the next sync. The date at the top of each page says when its figures were last
                calculated.
              </p>
              {isAdmin ? (
                <p>
                  <strong>Admins:</strong> <Link href="/teamwork-issues">Reporting Issues</Link>{" "}
                  lists what needs fixing. To update sooner, run a sync from{" "}
                  <Link href="/admin/teamwork">Teamwork connection</Link>, then check{" "}
                  <Link href="/admin/calculations">Calculations</Link>.
                </p>
              ) : (
                <p>If you cannot fix the source yourself, ask an Admin to look at it.</p>
              )}
            </div>
          </section>

          <section id="costs" className="guide-section" aria-labelledby="costs-title">
            <h2 id="costs-title">How costs are counted</h2>
            <dl className="guide-card guide-card--wide guide-rules">
              <div>
                <dt>Profit</dt>
                <dd>The client fee minus all labor and all expenses.</dd>
              </div>
              <div>
                <dt>Vendor bills</dt>
                <dd>
                  Outsourced modeling vendor bills count as actual cost once they are entered as
                  expenses in Teamwork Finance; they are never estimated. Outsourced Modeling hours
                  are left out of remaining hours and remaining cost.
                </dd>
              </div>
              <div>
                <dt>Budgets</dt>
                <dd>
                  Task-list budgets cover Prologue cost only, so work-group budget comparisons leave
                  vendor bills out and show them on their own line.
                </dd>
              </div>
              <div>
                <dt>Admin</dt>
                <dd>
                  Admin has no budget and no share of the fee (the admin fee is profit), on old and
                  new projects alike: its hours are cost, shown as a share of all hours. Operational
                  Performance leaves Admin out and tracks delivery work only.
                </dd>
              </div>
              <div>
                <dt>Ready Set and Data Hall</dt>
                <dd>
                  There is no Admin: their Admin, Project Setup and Project Management lists count
                  as Fieldwork (project management), never as a mobilization or an area.
                </dd>
              </div>
            </dl>
          </section>
        </div>

        <section id="pages" className="guide-section" aria-labelledby="pages-title">
          <h2 id="pages-title">Pages</h2>
          <ul className="guide-pages">
            <li>
              <Link href="/dashboard">Company Overview</Link>
              <span>
                Company profit, project health and data confidence for active projects. The
                outstanding work on each project is in All-Hands, under Project updates. Switch
                between Active, Completed and All projects at the top; every figure follows the
                switch. Hours estimates show how completed projects finished against their estimate
                (within ±10% counts as on estimate) and where active projects are heading.
              </span>
            </li>
            <li>
              <Link href="/all-hands">All-Hands</Link>
              <span>
                The weekly agenda: host, wins, calendar, pipeline and project updates, with Present
                mode for the room. Past weeks are in the Archive; Edit history shows who changed the
                notes.
              </span>
            </li>
            <li>
              <Link href="/revenue-trends">Revenue Trends</Link>
              <span>
                Gross revenue, actual and anticipated cost, net profit and forecast net profit over
                time. Pick a range, choose Custom, or drag across the chart to zoom.
              </span>
            </li>
            <li>
              <Link href="/operational-performance">Operational Performance</Link>
              <span>
                The company total, then revenue, cost, remaining work and forecast profit for each
                work group, with logged against estimated hours.
              </span>
            </li>
            <li>
              <Link href="/projects">All Projects</Link>
              <span>
                Search and filter every project and open one for full detail. Tick projects to
                Compare them side by side or Combine them into one report.
              </span>
            </li>
            <li>
              <Link href="/time-reporting">Time &amp; Payroll</Link>
              <span>
                Employee hours and billable utilization against expected hours, and your PTO
                balance.
                {isAdmin
                  ? " Admins also see everyone's PTO and, on the Payroll tab, the pay-period export."
                  : ""}
              </span>
            </li>
            <li>
              <Link href="/hosting">Hosting</Link>
              <span>
                Today answers whether hosting is making money right now, as a yearly run rate. Over
                time shows revenue and costs by period, renewals due, and the clients behind them.
              </span>
            </li>
            {isAdmin ? (
              <li>
                <Link href="/teamwork-issues">Reporting Issues</Link>
                <span>
                  Admins only: source-data problems in Teamwork and HubSpot that affect the reports,
                  with links to fix each one.
                </span>
              </li>
            ) : null}
          </ul>
        </section>

        {canManageLabor ? (
          <section id="tools" className="guide-section" aria-labelledby="tools-title">
            <div className="section-heading">
              <h2 id="tools-title">Tools</h2>
              <span className="section-meta">Signed in as {ROLE_LABEL[role]}</span>
            </div>
            <div className="tool-grid">
              <Link className="tool-card" href="/manager">
                <span className="tool-card__icon">
                  <svg
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
                  </svg>
                </span>
                <div>
                  <strong>Labor analysis</strong>
                  <p>Hours and labor cost by employee, and who is missing a cost rate.</p>
                </div>
              </Link>
              {isAdmin ? (
                <>
                  <Link className="tool-card" href="/admin/users">
                    <span className="tool-card__icon">
                      <svg
                        viewBox="0 0 24 24"
                        width="20"
                        height="20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <circle cx="9" cy="8" r="3.5" />
                        <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" />
                      </svg>
                    </span>
                    <div>
                      <strong>User access</strong>
                      <p>Set each employee’s role: Viewer, Manager or Admin.</p>
                    </div>
                  </Link>
                  <Link className="tool-card" href="/admin/calculations">
                    <span className="tool-card__icon">
                      <svg
                        viewBox="0 0 24 24"
                        width="20"
                        height="20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <rect x="5" y="2.5" width="14" height="19" rx="2" />
                        <path d="M8 7h8M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01" />
                      </svg>
                    </span>
                    <div>
                      <strong>Calculations</strong>
                      <p>
                        Check the figures were recalculated after the latest sync, with a spot
                        check.
                      </p>
                    </div>
                  </Link>
                  <Link className="tool-card" href="/admin/teamwork">
                    <span className="tool-card__icon">
                      <svg
                        viewBox="0 0 24 24"
                        width="20"
                        height="20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 3v5h5M4 13a8 8 0 0 0 14.3 4.9L20 16M20 21v-5h-5" />
                      </svg>
                    </span>
                    <div>
                      <strong>Teamwork connection</strong>
                      <p>Sync status and history, and when the next automatic sync runs.</p>
                    </div>
                  </Link>
                  <Link className="tool-card" href="/admin/all-hands">
                    <span className="tool-card__icon">
                      <svg
                        viewBox="0 0 24 24"
                        width="20"
                        height="20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <rect x="3" y="4.5" width="18" height="16" rx="2" />
                        <path d="M3 9.5h18M8 2.5v4M16 2.5v4" />
                      </svg>
                    </span>
                    <div>
                      <strong>All-Hands settings</strong>
                      <p>Open deal stages, billable staff and the billable target.</p>
                    </div>
                  </Link>
                </>
              ) : null}
            </div>
          </section>
        ) : null}
      </main>
    </AppShell>
  );
}
