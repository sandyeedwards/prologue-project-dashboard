import { AppShell } from "@/components/app-shell";
import { MeetingWorkspace } from "@/components/meeting-workspace";
import { getMeetingWorkspaceData } from "@/lib/reporting/meeting-workspace-data";
import Link from "next/link";
import { DashboardPortfolioFilters } from "@/components/dashboard-portfolio-filters";
import { PortfolioFinancialComposition } from "@/components/portfolio-financial-composition";
import { requireUser } from "@/lib/auth/session";
import {
  filterAndSortProjects,
  getAvailableProjectTypes,
  getPortfolioOperationalGroups,
  getProjectRows,
  summarizeProjects,
  type ProjectFilter,
  type ProjectReportRow,
} from "@/lib/reporting/dashboard-data";
import { combineProjectForecasts } from "@/lib/reporting/forecast-position";
import {
  estimateAccuracy,
  estimateAccuracyByGroup,
  projectedAccuracy,
  projectedAccuracyByGroup,
} from "@/lib/reporting/estimate-accuracy";
import {
  ActiveEstimateSection,
  EstimateAccuracySection,
} from "@/components/estimate-accuracy-section";
import { dataAsOfLabel, dateLabel, hours, money } from "@/lib/reporting/format";
import {
  compareProjectIdentity,
  formatHoursUsed,
  hoursUsedPercent,
  MISSING,
  REPORT_LABELS,
} from "@/lib/reporting/labels";
import {
  isActiveProject,
  parseProjectScope,
  PROJECT_SCOPES,
  projectFinishedOn,
  projectInScope,
  type ProjectScope,
} from "@/lib/reporting/project-scope";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function many(value: string | string[] | undefined): string[] {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

// Shown on the Eastern business day, whatever the server's time zone.
function displayDate(value: Date | null): string {
  return dataAsOfLabel(value);
}

function numberValue(value: string | number | null): number | null {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function percent(value: number | null): string {
  return value === null || !Number.isFinite(value) ? MISSING : `${value.toFixed(1)}%`;
}

// Keeps every other setting in the URL and changes only the project scope.
function scopeHref(
  params: Record<string, string | string[] | undefined>,
  scope: ProjectScope,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === "scope" || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) query.append(key, item);
  }
  if (scope !== "active") query.set("scope", scope);
  const text = query.toString();
  return text ? `/dashboard?${text}` : "/dashboard";
}

const SCOPE_INTRO: Record<ProjectScope, string> = {
  active: "Active projects: profitability, delivery health, the forecast and what is left to do.",
  completed: "Completed projects: how each one finished, and the combined result.",
  all: "Every reporting project: active, completed, and those in neither group (such as on hold).",
};

function finishedProjectsTable(rows: ProjectReportRow[]) {
  const sorted = [...rows]
    .map((project) => ({ project, finished: projectFinishedOn(project) }))
    .sort((left, right) => {
      const a = left.finished ? new Date(left.finished.date).getTime() : 0;
      const b = right.finished ? new Date(right.finished.date).getTime() : 0;
      return b - a || compareProjectIdentity(left.project, right.project);
    });
  return (
    <div className="table-wrap ds-scroll-table">
      <table className="data-table finished-projects-table">
        <thead>
          <tr>
            <th>Project</th>
            <th>
              Finished
              <small className="th-note">completed, archived or end date</small>
            </th>
            <th className="num">Client fee</th>
            <th className="num">
              Cost
              <small className="th-note">forecast at latest calculation</small>
            </th>
            <th className="num">Profit</th>
            <th className="num">Margin</th>
            <th className="num">
              {REPORT_LABELS.hoursUsed}
              <small className="th-note">logged of estimate</small>
            </th>
            <th className="num">Reporting issues</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map(({ project, finished }) => {
            const profit = numberValue(project.forecastProfit);
            return (
              <tr key={project.id}>
                <td>
                  <Link className="project-link" href={`/projects/${project.id}`}>
                    <strong>{project.name}</strong>
                  </Link>
                  <small>{project.companyName ?? project.projectNumber ?? "Project"}</small>
                </td>
                <td>
                  {finished ? dateLabel(finished.date) : MISSING}
                  {finished ? <small>{finished.basis}</small> : null}
                </td>
                <td className="num">{money(project.clientFee)}</td>
                <td className="num">{money(project.forecastCost)}</td>
                <td
                  className={`num ${profit === null ? "" : profit < 0 ? "finished-projects-table__loss" : "finished-projects-table__profit"}`}
                >
                  {money(project.forecastProfit)}
                </td>
                <td className="num">{percent(numberValue(project.forecastMarginPercent))}</td>
                <td className="num">
                  {formatHoursUsed(
                    hoursUsedPercent(project.loggedMinutes, project.canonicalEstimatedMinutes),
                  )}
                  <small>
                    {hours(project.loggedMinutes)} of {hours(project.canonicalEstimatedMinutes)}
                  </small>
                </td>
                <td className="num">
                  {project.dataQualityIssueCount ? (
                    <span className="issue-count issue-count--warning">
                      {project.dataQualityIssueCount}
                    </span>
                  ) : (
                    "0"
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await requireUser("/dashboard");
  const params = await searchParams;
  const scope = parseProjectScope(one(params.scope));
  const [allProjects, activeWork] = await Promise.all([
    getProjectRows(),
    // The active-project list loads task detail, so only when active projects are shown.
    scope === "completed" ? Promise.resolve(null) : getMeetingWorkspaceData(),
  ]);
  const scopedProjects = allProjects.filter((project) => projectInScope(project, scope));
  const filter: ProjectFilter = {
    clients: many(params.client),
    healths: many(params.health),
    statuses: many(params.status),
    types: many(params.type),
    dateFrom: one(params.dateFrom),
    dateTo: one(params.dateTo),
  };
  const projects = filterAndSortProjects(scopedProjects, filter);
  // Completed (and, under All, anything not active) is listed with its final figures.
  const finishedProjects = scope === "active" ? [] : projects.filter((p) => !isActiveProject(p));
  const summary = summarizeProjects(projects);
  // One consistent project set for revenue, costs and profit: missing values are excluded and
  // counted, never added as zero.
  const companyForecast = combineProjectForecasts(projects);
  const statuses = [...new Set(allProjects.map((row) => row.status).filter(Boolean))].sort();
  const clients = [
    ...new Set(
      allProjects.map((row) => row.companyName).filter((value): value is string => Boolean(value)),
    ),
  ].sort();
  const types = getAvailableProjectTypes(allProjects);
  // Hours used = all logged hours (planned and unplanned) ÷ estimated hours.
  const hoursProgress = hoursUsedPercent(summary.totalLoggedMinutes, summary.totalEstimatedMinutes);
  const attentionCount = summary.amberCount + summary.redCount;
  const finalResults = scope === "completed";
  // Completed projects: how each did against its hours estimate. Work groups use only the
  // projects that were scored (flagged and unestimated projects would skew them).
  const accuracy = finalResults ? estimateAccuracy(finishedProjects) : null;
  const scoredIds = new Set(
    (accuracy?.projects ?? [])
      .filter((row) => row.outcome === "on" || row.outcome === "over" || row.outcome === "under")
      .map((row) => row.id),
  );
  const accuracyGroups = accuracy
    ? estimateAccuracyByGroup(
        (
          await getPortfolioOperationalGroups(
            finishedProjects.filter((project) => scoredIds.has(project.id)),
          )
        ).map((group) => ({
          groupName: group.groupName,
          estimatedMinutes: group.estimatedMinutes,
          loggedMinutes: group.loggedMinutes,
        })),
      )
    : [];
  // Active projects: where each is heading (logged + remaining estimates vs the estimate), for
  // the active projects that pass the page filters.
  const filteredIds = new Set(projects.map((project) => project.id));
  const activeForOutlook =
    scope === "active" && activeWork
      ? activeWork.projects.filter((project) => filteredIds.has(project.id))
      : [];
  const outlook =
    scope === "active"
      ? projectedAccuracy(
          activeForOutlook.map((project) => ({
            id: project.id,
            name: project.name,
            projectNumber: project.projectNumber,
            estimatedMinutes: project.metrics?.canonicalEstimatedMinutes ?? 0,
            loggedMinutes: project.metrics?.loggedMinutes ?? 0,
            projectedMinutes: project.forecastMinutes,
            unplannedMinutes: project.metrics?.unplannedLoggedMinutes ?? 0,
            tasksToEstimate: project.missingEstimateTasks.length,
          })),
        )
      : null;
  // Active projects with no saved calculation can't be judged; say how many, so they aren't
  // silently missing (only without filters, since filters can't be applied to them).
  const filtersApplied =
    [filter.clients, filter.healths, filter.statuses, filter.types].some((values) =>
      Boolean(values?.length),
    ) ||
    Boolean(filter.dateFrom) ||
    Boolean(filter.dateTo);
  const uncalculatedActive =
    scope === "active" && activeWork && !filtersApplied
      ? activeWork.projects.filter((project) => !filteredIds.has(project.id)).length
      : 0;
  const outlookGroups = outlook
    ? projectedAccuracyByGroup(
        activeForOutlook.flatMap((project) =>
          project.stages
            .filter((stage) => !stage.unbudgeted)
            .map((stage) => ({
              groupName: stage.label,
              estimatedMinutes: stage.estimatedMinutes,
              loggedMinutes: stage.loggedMinutes,
              projectedMinutes: stage.forecastMinutes,
            })),
        ),
      )
    : [];
  const calculatedLabel = `${summary.projectCount} calculated project${summary.projectCount === 1 ? "" : "s"}`;
  const companyPulse = !summary.projectCount
    ? "No projects match this view. Adjust the filters to restore the company snapshot."
    : summary.redCount
      ? `${summary.redCount} project${summary.redCount === 1 ? " needs" : "s need"} immediate attention; review delivery risk before relying on the forecast.`
      : summary.amberCount
        ? `The portfolio is generally healthy, with ${summary.amberCount} project${summary.amberCount === 1 ? "" : "s"} to watch.`
        : finalResults
          ? "No completed project finished at risk or unhealthy."
          : "The current portfolio is healthy with no projects flagged at risk or unhealthy.";
  const companyProfitabilityRow = companyForecast
    ? {
        label: finalResults ? "Completed projects" : "Company forecast",
        detail: companyForecast.excludedCount
          ? `${companyForecast.includedCount} of ${summary.projectCount} projects · ${companyForecast.excludedCount} excluded: client fee or costs missing`
          : `${companyForecast.includedCount} project${companyForecast.includedCount === 1 ? "" : "s"}`,
        revenue: companyForecast.revenue,
        cost: companyForecast.forecastCost,
        actualCost: companyForecast.actualCost,
        remainingCost: companyForecast.remainingCost,
        profit: companyForecast.profit,
        margin: companyForecast.margin,
        projectCount: companyForecast.includedCount,
        provisional: companyForecast.provisionalCount > 0,
      }
    : null;

  return (
    <AppShell user={session.user} contentTone="portfolio">
      <main className="shell shell--wide executive-dashboard">
        <section className="report-titlebar report-titlebar--executive overview-summary">
          <div className="report-titlebar__copy">
            <p className="eyebrow">Company reporting</p>
            <h1>Company Overview</h1>
            <p>{SCOPE_INTRO[scope]}</p>
            <nav className="scope-switch" aria-label="Projects shown">
              {PROJECT_SCOPES.map((option) => (
                <Link
                  key={option.value}
                  href={scopeHref(params, option.value)}
                  className="scope-switch__option"
                  aria-current={option.value === scope ? "page" : undefined}
                >
                  {option.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="report-titlebar__actions">
            <Link
              className="button button--secondary"
              href="/all-hands"
              title="Monday all-hands agenda"
            >
              All-Hands
            </Link>
            <span className="report-date-chip">
              Data as of {displayDate(summary.latestCalculatedAt)}
            </span>
            <DashboardPortfolioFilters
              action="/dashboard"
              filter={filter}
              clients={clients}
              statuses={statuses}
              types={types}
              resetHref={scopeHref({}, scope)}
              hiddenFields={scope === "active" ? {} : { scope }}
              triggerLabel="Filters"
            />
          </div>
        </section>

        <section
          id="company-snapshot"
          className="company-pulse company-pulse--executive overview-summary"
          aria-label="Company performance at a glance"
        >
          <div className="company-pulse__summary">
            <p className="eyebrow">Company pulse</p>
            <h2>{companyPulse}</h2>
            {summary.projectCount ? (
              <p className="company-pulse__basis">Based on {calculatedLabel}.</p>
            ) : null}
            <Link href={attentionCount ? "/projects?health=AMBER&health=RED" : "/projects"}>
              {attentionCount
                ? `Review ${attentionCount} flagged project${attentionCount === 1 ? "" : "s"}`
                : "View all projects"}
            </Link>
          </div>
          <div className="company-pulse__stat">
            <span>Cost coverage</span>
            <strong>
              {summary.projectCount
                ? `${summary.actualCostKnownCount} of ${summary.projectCount}`
                : MISSING}
            </strong>
            <small>
              {summary.actualCostPartialCount
                ? `${summary.actualCostPartialCount} partial or missing`
                : "all project costs complete"}
            </small>
          </div>
          <div className="company-pulse__stat">
            <span>Delivery health</span>
            <strong>
              {summary.projectCount ? `${summary.greenCount} of ${summary.projectCount}` : MISSING}
            </strong>
            <small>
              {finalResults ? "projects healthy at finish" : "projects currently healthy"}
            </small>
          </div>
          <div className="company-pulse__stat">
            <span>{REPORT_LABELS.hoursUsed}</span>
            <strong>{formatHoursUsed(hoursProgress)}</strong>
            <small>
              {hours(summary.totalLoggedMinutes)} logged of {hours(summary.totalEstimatedMinutes)}{" "}
              estimated
            </small>
          </div>
          <div className="company-pulse__stat">
            <span>Forecast confidence</span>
            <strong>
              {summary.projectCount
                ? `${summary.projectCount - summary.provisionalCount} of ${summary.projectCount}`
                : MISSING}
            </strong>
            <small>
              {summary.provisionalCount
                ? `${summary.provisionalCount} provisional`
                : "all projects fully costed"}
            </small>
          </div>
        </section>

        <section
          id="profit-forecast"
          className="report-section company-forecast-strip company-forecast-strip--full overview-summary"
        >
          <div className="company-forecast-strip__heading">
            <div>
              <p className="eyebrow">{finalResults ? "Financial result" : "Financial outlook"}</p>
              <h2>{finalResults ? "Final profit" : "Profit Forecast"}</h2>
              <p>
                {finalResults
                  ? "What the completed projects cost against their fees, from each one's latest calculation."
                  : "How current cost and remaining work translate into the company's expected outcome."}
              </p>
            </div>
            <span>Every figure follows the filters.</span>
          </div>
          {companyProfitabilityRow ? (
            <PortfolioFinancialComposition
              rows={[companyProfitabilityRow]}
              variant="total"
              showHeroMetrics
              outcome={finalResults ? "final" : "forecast"}
            />
          ) : (
            <div className="chart-empty">
              {summary.projectCount
                ? "No project in this view has a client fee, current costs and forecast cost, so a profit forecast cannot be shown."
                : "No financial data matches these filters."}
            </div>
          )}
        </section>

        {outlook ? (
          <ActiveEstimateSection
            accuracy={outlook}
            groups={outlookGroups}
            uncalculatedCount={uncalculatedActive}
          />
        ) : null}

        {/* The same list All-Hands shows under Project updates. Company-wide hosting issues stay
            on Reporting Issues. */}
        {activeWork ? (
          <MeetingWorkspace
            embedded
            compact
            projects={activeWork.projects}
            window={activeWork.window}
            teamworkBase={activeWork.teamworkBase}
            reportingIssues={activeWork.reportingIssues}
            companyIssues={[]}
            isAdmin={session.user.role === "ADMIN"}
            userId={session.user.id}
          />
        ) : null}

        {accuracy ? <EstimateAccuracySection accuracy={accuracy} groups={accuracyGroups} /> : null}

        {scope !== "active" ? (
          <section id="finished-projects" className="report-section overview-summary">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Final results</p>
                <h2>
                  {scope === "completed" ? "Completed projects" : "Completed and inactive projects"}
                </h2>
                <p className="section-description">
                  How each project finished, from its latest saved calculation. Most recently
                  finished first.
                  {scope === "all"
                    ? " Projects that are neither active nor completed (such as on hold) are listed here too."
                    : ""}
                </p>
              </div>
              <span className="section-meta">
                {finishedProjects.length} project{finishedProjects.length === 1 ? "" : "s"}
              </span>
            </div>
            {finishedProjects.length ? (
              finishedProjectsTable(finishedProjects)
            ) : (
              <p className="empty-panel">No completed projects match these filters.</p>
            )}
          </section>
        ) : null}

        <footer className="report-footer">
          <span>Currency: USD</span>
          <span>All amounts rounded</span>
          <span>Data as of {displayDate(summary.latestCalculatedAt)}</span>
        </footer>
      </main>
    </AppShell>
  );
}
