import { AppShell } from "@/components/app-shell";
import { FinancialReportFilters } from "@/components/financial-report-filters";
import { HoursCompletionSummary } from "@/components/hours-completion-summary";
import { PortfolioFinancialComposition } from "@/components/portfolio-financial-composition";
import {
  ChartPanel,
  OperationalTotals,
  PortfolioAnalysisDisclosure,
} from "@/components/reporting-charts";
import { requireUser } from "@/lib/auth/session";
import { getFinancialPageData } from "@/lib/reporting/financial-page-data";
import { dataAsOfLabel } from "@/lib/reporting/format";

export const dynamic = "force-dynamic";
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function OperationalPerformancePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const session = await requireUser("/operational-performance");
  const data = await getFinancialPageData(await searchParams);
  // Operational Performance tracks delivery work only: Admin (cost, no fee) is left out of the
  // totals, the group rows and the hours chart here. Revenue Trends still counts it.
  const profitabilityRows = data.profitabilityRows.filter((row) => row.label !== "Admin");
  const effortRows = data.effortRows.filter((row) => row.label !== "Admin");
  return (
    <AppShell user={session.user} contentTone="portfolio">
      <main className="shell shell--wide focused-report focused-report--compact forecast-palette">
        <section className="report-titlebar report-titlebar--executive">
          <div className="report-titlebar__copy">
            <p className="eyebrow">Company delivery view</p>
            <h1>Operational Performance</h1>
            <p>Compare revenue, cost, remaining work and projected profit across work groups.</p>
          </div>
          <div className="report-titlebar__actions">
            <span className="report-date-chip">
              Data as of {dataAsOfLabel(data.summary.latestCalculatedAt)}
            </span>
            <FinancialReportFilters action="/operational-performance" {...data} />
          </div>
        </section>
        <section className="report-section focused-report__primary">
          {/* The company total first: what a profitability review asks for before the groups. */}
          {profitabilityRows.length ? (
            <div className="operational-breakdown operational-breakdown--summary">
              <OperationalTotals rows={profitabilityRows} />
            </div>
          ) : null}
          <PortfolioFinancialComposition
            rows={profitabilityRows}
            variant="groups"
            emptyMessage="No operational-group data matches these filters."
          />
        </section>
        <ChartPanel
          eyebrow="Effort exposure"
          title="Logged vs Estimated Hours by Group"
          description="Compare workload and overrun exposure across work groups. Solid bars are logged hours; the hatched end is time beyond the estimate."
          help="Estimated hours come from the reporting estimate baseline for each work group. Logged hours come from synchronized Teamwork time entries."
        >
          <HoursCompletionSummary rows={effortRows} />
        </ChartPanel>
        <PortfolioAnalysisDisclosure rows={profitabilityRows} showProjectAttention={false} />
      </main>
    </AppShell>
  );
}
