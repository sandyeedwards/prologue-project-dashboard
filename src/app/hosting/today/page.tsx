import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/lib/auth/session";
import { getHostingDashboardData } from "@/lib/hosting/reporting";
import { hostingToday, type HostingPlatformToday } from "@/lib/hosting/today";
import { dateLabel, money } from "@/lib/reporting/format";
import { HostingSubnav } from "../hosting-subnav";
import styles from "./today.module.css";

export const dynamic = "force-dynamic";

function signed(value: number): string {
  return `${value < 0 ? "−" : "+"}${money(Math.abs(value))}`;
}

function terms(platform: HostingPlatformToday): string {
  const parts = [`${platform.paidTerms} paid`];
  if (platform.complimentaryTerms) parts.push(`${platform.complimentaryTerms} complimentary`);
  return parts.join(" · ");
}

export default async function HostingTodayPage() {
  const session = await requireUser("/hosting/today");
  const data = await getHostingDashboardData({ grouping: "month", range: "12m" });
  const today = hostingToday(data.deals, data.ivionSites);
  const making = today.total.contribution >= 0;

  const rows = [
    {
      key: "IVION",
      platform: today.ivion,
      revenueNote: terms(today.ivion),
      costNote: `${today.ivion.instances} instance${today.ivion.instances === 1 ? "" : "s"} at contract price`,
    },
    {
      key: "Benaco",
      platform: today.benaco,
      revenueNote: terms(today.benaco),
      costNote: `${today.benaco.tours} tour${today.benaco.tours === 1 ? "" : "s"} × $0.38 per grid pano, plus $1,200 subscription`,
    },
  ];

  return (
    <AppShell user={session.user} contentTone="portfolio">
      <main className="shell shell--wide forecast-palette">
        <section className="report-titlebar report-titlebar--executive">
          <div className="report-titlebar__copy">
            <h1>Hosting today</h1>
            <p>
              What active hosting brings in per year against what it costs per year to run, as of{" "}
              {dateLabel(today.asOf)}. A run rate, not history.
            </p>
          </div>
        </section>

        <HostingSubnav current="today" />

        <section className={styles.verdict} data-making={making} aria-label="Hosting today">
          <p className={styles.answer}>
            {making ? "Making money" : "Losing money"}
            <span>{signed(today.total.contribution)} a year</span>
          </p>
          <dl className={styles.figures}>
            <div>
              <dt>Coming in</dt>
              <dd>{money(today.total.revenue)} / yr</dd>
            </div>
            <div>
              <dt>Going out</dt>
              <dd>{money(today.total.cost)} / yr</dd>
            </div>
            <div>
              <dt>Per month</dt>
              <dd>{signed(today.total.contribution / 12)}</dd>
            </div>
          </dl>
          {today.total.missingInputs ? (
            <p className={styles.missing}>
              ◆ Not complete: {today.ivion.missingFee + today.benaco.missingFee} active paid term
              {today.ivion.missingFee + today.benaco.missingFee === 1 ? " has" : "s have"} no fee
              {today.benaco.missingGrid
                ? ` and ${today.benaco.missingGrid} Benaco tour${today.benaco.missingGrid === 1 ? " has" : "s have"} no grid pano count`
                : ""}
              , so the real figure may differ. Fix them in HubSpot.
            </p>
          ) : null}
        </section>

        <section className="panel panel--single" aria-labelledby="by-service">
          <h2 id="by-service">By service</h2>
          <div className={`table-wrap ${styles.byService}`}>
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Service</th>
                  <th scope="col" className="num">
                    Revenue / yr
                  </th>
                  <th scope="col" className="num">
                    Cost / yr
                  </th>
                  <th scope="col" className="num">
                    Contribution / yr
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ key, platform, revenueNote, costNote }) => (
                  <tr key={key}>
                    <th scope="row" className={styles.service}>
                      {key}
                    </th>
                    <td className="num">
                      {money(platform.revenue)}
                      <small className="table-subvalue">{revenueNote}</small>
                    </td>
                    <td className="num">
                      {money(platform.cost)}
                      <small className="table-subvalue">{costNote}</small>
                    </td>
                    <td className="num">
                      <strong className={platform.contribution < 0 ? styles.loss : styles.gain}>
                        {signed(platform.contribution)}
                      </strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className={styles.how}>
            <summary>How this is worked out</summary>
            <ul>
              <li>
                Revenue: each paid term active today, at its contracted fee spread over the term (a
                $1,200 one-year term counts as $1,200 a year). Complimentary terms earn nothing.
              </li>
              <li>
                IVION cost: each instance running today at its contract price from the instance
                settings. NavVis bills are not used here because they cannot yet be split between
                hosting and processing.
              </li>
              <li>
                Benaco cost: each active tour&apos;s grid panos × $0.38 a year (a tour shared by
                several deals counts once), plus the $1,200 yearly subscription.
              </li>
              <li>
                For revenue and costs over time, see <Link href="/hosting">Over time</Link>.
              </li>
            </ul>
          </details>
        </section>
      </main>
    </AppShell>
  );
}
