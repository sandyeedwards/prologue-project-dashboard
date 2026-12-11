import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { LiveFilterForm } from "@/components/live-filter-form";
import { UnplannedReviewForm } from "@/components/unplanned-review-form";
import { requireRole } from "@/lib/auth/session";
import {
  getLatestTeamworkSyncDiagnostics,
  getTeamworkIssueCenterCounts,
  getTeamworkIssueCenterRows,
  getTeamworkUnplannedIssueCenterRows,
} from "@/lib/reporting/dashboard-data";
import { dateLabel, hours, money, reportingTimestamp } from "@/lib/reporting/format";
import { dismissUnplannedWork, reopenUnplannedWork } from "@/app/projects/[projectId]/actions";
import { getHostingDataIssues } from "@/lib/hosting/data-issues-server";
import { filterHostingDataIssues } from "@/lib/hosting/data-issues";
import { HostingDataIssues } from "@/components/hosting-data-issues";
import { projectDisplayName } from "@/lib/reporting/project-number";
import { MISSING } from "@/lib/reporting/labels";
import {
  conciseIssueAction,
  conciseIssueMessage,
  isAttentionIssue,
  issueLocation,
  issueStatusLabel,
  plainIssueTitle,
} from "@/lib/reporting/reporting-issues";
import { issueGroupLimit, issueViewHref, showMoreIssuesHref } from "./issue-links";
import { PhoneFilterFold } from "@/components/phone-filter-fold";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function ageInDays(value: Date): number {
  return Math.max(0, Math.floor((Date.now() - value.getTime()) / 86_400_000));
}

function diagnosticContext(details: Record<string, unknown> | null): string | null {
  const taskListName = details?.taskListName;
  if (typeof taskListName === "string" && taskListName.trim()) {
    return `Task list: ${taskListName}`;
  }
  return null;
}

export default async function TeamworkIssuesPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await requireRole("ADMIN", "/teamwork-issues");
  const isAdmin = true;
  const params = await searchParams;
  const query = one(params.q)?.trim() ?? "";
  // An unknown view value falls back to Needs Attention, so one tab is always current.
  const ISSUE_VIEWS = ["ATTENTION", "REVIEW_UNPLANNED", "REVIEWED", "ALL", "HOSTING"];
  const requestedView = one(params.view) ?? "ATTENTION";
  const view = ISSUE_VIEWS.includes(requestedView) ? requestedView : "ATTENTION";
  const status = one(params.status) ?? "ALL";
  const severity = one(params.severity) ?? "ALL";
  const code = one(params.code) ?? "ALL";
  const correctionPath = one(params.path) ?? "ALL";
  const projectId = one(params.project);
  const scope = one(params.scope) ?? "ALL";
  const normalizedQuery = query.toLowerCase();
  const useUnplannedFastPath =
    (view === "REVIEW_UNPLANNED" || view === "REVIEWED") &&
    !query &&
    status === "ALL" &&
    severity === "ALL" &&
    code === "ALL" &&
    correctionPath === "ALL" &&
    !projectId &&
    scope === "ALL";
  const hostingView = view === "HOSTING";
  const [allIssues, syncDiagnostics, fastCounts, hostingDataIssues] = await Promise.all([
    hostingView
      ? Promise.resolve([])
      : useUnplannedFastPath
        ? getTeamworkUnplannedIssueCenterRows()
        : getTeamworkIssueCenterRows(),
    getLatestTeamworkSyncDiagnostics(),
    useUnplannedFastPath || hostingView ? getTeamworkIssueCenterCounts() : Promise.resolve(null),
    getHostingDataIssues(),
  ]);
  const hostingPlatform = one(params.platform) ?? "ALL";
  const scopedHostingIssues = filterHostingDataIssues(hostingDataIssues, {
    query,
    severity,
    code,
    platform: hostingPlatform,
  }).filter(
    (issue) =>
      !projectId &&
      status !== "REVIEWED" &&
      (correctionPath === "ALL" ||
        (correctionPath === "HUBSPOT_REQUIRED" && issue.source === "HUBSPOT") ||
        (correctionPath === "HOSTING_SETTINGS_REQUIRED" && issue.source === "HOSTING_SETTINGS")),
  );
  const visibleHostingIssues =
    hostingView || view === "ALL"
      ? scopedHostingIssues
      : view === "ATTENTION"
        ? scopedHostingIssues.filter((issue) => issue.severity !== "INFO")
        : [];
  const hostingAttentionCount = scopedHostingIssues.filter(
    (issue) => issue.severity !== "INFO",
  ).length;

  const filteredProject = projectId
    ? allIssues.find((issue) => issue.projectId === projectId)
    : undefined;

  const scopedIssues =
    scope === "DATA_ISSUES"
      ? allIssues.filter((issue) => issue.code !== "UNPLANNED_ACTUAL_WORK")
      : allIssues;

  const issueCodes = [
    ...new Set([
      ...scopedIssues.map((issue) => issue.code),
      ...hostingDataIssues.map((issue) => issue.code),
    ]),
  ].sort();

  const statusScopedIssues = scopedIssues.filter((issue) => {
    if (projectId && issue.projectId !== projectId) return false;
    if (severity !== "ALL" && issue.severity !== severity) return false;
    if (code !== "ALL" && issue.code !== code) return false;
    if (correctionPath !== "ALL" && issue.resolutionPath !== correctionPath) return false;

    if (normalizedQuery) {
      const searchable = [
        issue.projectNumber,
        issue.projectName,
        issue.companyName,
        issue.taskListName,
        issue.taskName,
        issue.code,
        issue.message,
        issue.recommendedAction,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      if (!searchable.includes(normalizedQuery)) return false;
    }

    return true;
  });

  const statusFilteredIssues =
    status === "ALL"
      ? statusScopedIssues
      : statusScopedIssues.filter((issue) => issue.status === status);
  const issues = statusFilteredIssues.filter((issue) => {
    if (hostingView) return false;
    if (view === "ALL") return true;
    if (view === "REVIEWED") return issue.status === "REVIEWED";
    if (view === "REVIEW_UNPLANNED") {
      return issue.status === "OPEN" && issue.code === "UNPLANNED_ACTUAL_WORK";
    }
    if (view === "ATTENTION") return isAttentionIssue(issue);
    return issue.status === "OPEN";
  });

  const openIssues = statusScopedIssues.filter((issue) => issue.status === "OPEN");
  const reviewedIssues = statusScopedIssues.filter((issue) => issue.status === "REVIEWED");
  const attentionIssues = openIssues.filter(isAttentionIssue);
  const unplannedReviewIssues = openIssues.filter(
    (issue) => issue.code === "UNPLANNED_ACTUAL_WORK",
  );
  const issueGroups = [
    ...issues
      .reduce(
        (groups, issue) => {
          const group = groups.get(issue.projectId) ?? {
            projectId: issue.projectId,
            projectName: issue.projectName,
            projectNumber: issue.projectNumber,
            companyName: issue.companyName,
            issues: [] as typeof issues,
          };
          group.issues.push(issue);
          groups.set(issue.projectId, group);
          return groups;
        },
        new Map<
          string,
          {
            projectId: string;
            projectName: string;
            projectNumber: string | null;
            companyName: string | null;
            issues: typeof issues;
          }
        >(),
      )
      .values(),
  ];
  const groupLimit = issueGroupLimit(params.limit);
  const visibleIssueGroups = issueGroups.slice(0, groupLimit);
  const hiddenIssueGroupCount = issueGroups.length - visibleIssueGroups.length;
  const dataAsOf = syncDiagnostics?.lastSuccessfulCompletedAt ?? null;
  // Filters narrow every tab. When any is on, each tab shows "N of total" so a filtered zero is
  // never read as "nothing needs attention".
  const activeFilters = [
    query ? { key: "q", label: `Search “${query}”` } : null,
    status !== "ALL" ? { key: "status", label: `Status ${status.toLowerCase()}` } : null,
    severity !== "ALL" ? { key: "severity", label: `Severity ${severity.toLowerCase()}` } : null,
    code !== "ALL" ? { key: "code", label: plainIssueTitle(code) } : null,
    correctionPath !== "ALL"
      ? { key: "path", label: `Path ${correctionPath.replaceAll("_", " ").toLowerCase()}` }
      : null,
    projectId ? { key: "project", label: "One project" } : null,
    hostingPlatform !== "ALL" ? { key: "platform", label: hostingPlatform } : null,
  ].filter((item): item is { key: string; label: string } => item !== null);
  const filtersActive = activeFilters.length > 0;
  const unfilteredOpen = scopedIssues.filter((issue) => issue.status === "OPEN");
  const totals: Record<string, number | null> =
    filtersActive && !hostingView
      ? {
          ATTENTION:
            unfilteredOpen.filter(isAttentionIssue).length +
            hostingDataIssues.filter((issue) => issue.severity !== "INFO").length,
          REVIEW_UNPLANNED: unfilteredOpen.filter((issue) => issue.code === "UNPLANNED_ACTUAL_WORK")
            .length,
          REVIEWED: scopedIssues.filter((issue) => issue.status === "REVIEWED").length,
          ALL: scopedIssues.length + hostingDataIssues.length,
          HOSTING: hostingDataIssues.length,
        }
      : filtersActive
        ? { HOSTING: hostingDataIssues.length }
        : {};
  const tabs = [
    {
      view: "ATTENTION",
      active: view === "ATTENTION",
      label: "Needs Attention",
      count: (fastCounts?.attention ?? attentionIssues.length) + hostingAttentionCount,
    },
    {
      view: "REVIEW_UNPLANNED",
      active: view === "REVIEW_UNPLANNED",
      label: "Review Unplanned Time",
      count: fastCounts?.unplannedOpen ?? unplannedReviewIssues.length,
    },
    {
      view: "REVIEWED",
      active: view === "REVIEWED",
      label: "Reviewed",
      count: fastCounts?.reviewed ?? reviewedIssues.length,
    },
    {
      view: "ALL",
      active: view === "ALL",
      label: "All Issues",
      count: (fastCounts?.total ?? statusScopedIssues.length) + scopedHostingIssues.length,
    },
    {
      view: "HOSTING",
      active: hostingView,
      label: "Hosting Data",
      count: filtersActive ? scopedHostingIssues.length : hostingDataIssues.length,
    },
  ];

  return (
    <AppShell user={session.user}>
      <main className="shell shell--wide">
        <section className="report-titlebar report-titlebar--executive">
          <div className="report-titlebar__copy">
            <p className="eyebrow">Administration {"\u00b7"} Reporting data</p>
            <h1>Reporting Issues</h1>
            <p>
              Review Teamwork project issues and hosting-data checks. Correct project records in
              Teamwork and hosting properties in HubSpot. Reviewed unplanned-work items remain
              available separately.
            </p>
          </div>
          <div className="report-titlebar__actions">
            <span className="report-date-chip">
              {dataAsOf
                ? `Data as of ${reportingTimestamp(dataAsOf)}`
                : "No successful Teamwork sync yet"}
            </span>
          </div>
        </section>

        <section className="report-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Current issues</p>
              <h2>All open reporting issues</h2>
              <p className="section-description">
                Open items require source correction or review. Once corrected, an item disappears
                after its next source sync and reporting check. Reviewed unplanned-work items remain
                available for reference and can be reopened when needed.
              </p>
            </div>
            <span className="section-meta">
              {(fastCounts?.attention ?? attentionIssues.length) + hostingAttentionCount} need
              attention {"\u00b7"} {fastCounts?.unplannedOpen ?? unplannedReviewIssues.length}{" "}
              awaiting review {"\u00b7"} {fastCounts?.reviewed ?? reviewedIssues.length} reviewed
              {filtersActive ? " (filtered)" : ""}
            </span>
          </div>

          <div className="issue-workflow" role="note">
            <strong>Close the loop</strong>
            <span>1. Open the linked source record in Teamwork or HubSpot.</span>
            <span>
              2. Correct the affected dates, counts, fees, estimates, budgets, or rates there.
            </span>
            <span>
              3. Run the next sync. Corrected items close automatically when the source is
              re-checked.
            </span>
            <small>
              Source records remain authoritative. The dashboard flags issues without silently
              changing Teamwork or HubSpot records.
            </small>
          </div>

          <nav className="issue-view-tabs" aria-label="Issue work queues">
            {tabs.map((tab) => (
              <Link
                key={tab.view}
                className={tab.active ? "is-active" : ""}
                href={issueViewHref(params, tab.view)}
                aria-current={tab.active ? "page" : undefined}
              >
                {tab.label}{" "}
                <b>
                  {typeof totals[tab.view] === "number"
                    ? `${tab.count} of ${totals[tab.view]}`
                    : tab.count}
                </b>
              </Link>
            ))}
          </nav>

          {filtersActive ? (
            <div className="issue-active-filters" role="status">
              <span>Filters on:</span>
              {activeFilters.map((filter) => (
                <Link
                  key={filter.key}
                  className="issue-active-filters__chip"
                  href={issueViewHref({ ...params, [filter.key]: undefined }, view)}
                  aria-label={`Remove filter: ${filter.label}`}
                >
                  {filter.label} <span aria-hidden="true">×</span>
                </Link>
              ))}
              <Link href={issueViewHref({}, view)}>Clear filters</Link>
            </div>
          ) : null}

          {projectId && !hostingView ? (
            <p className="section-description">
              Showing one project
              {filteredProject
                ? `: ${projectDisplayName(filteredProject.projectName, filteredProject.projectNumber)}`
                : ""}
              .{" "}
              <Link href={issueViewHref({ ...params, project: undefined }, view)}>
                Show all projects
              </Link>
            </p>
          ) : null}

          {!hostingView ? (
            <PhoneFilterFold activeCount={activeFilters.length}>
              <LiveFilterForm
                className="filter-panel teamwork-issues-filter-panel"
                action="/teamwork-issues"
              >
                <div className="filter-panel__heading">
                  <div>
                    <p className="eyebrow">Issue filters</p>
                    <h2>Find issues that need attention</h2>
                    <p>
                      Search project and task context, then narrow by status, severity, issue type,
                      or correction path.
                    </p>
                  </div>
                  <Link className="filter-panel__reset" href="/teamwork-issues">
                    Reset all
                  </Link>
                </div>

                <div className="teamwork-issues-filter-grid">
                  <label className="filter-field teamwork-issues-filter-grid__search">
                    <span>Search</span>
                    <input
                      name="q"
                      defaultValue={query}
                      placeholder="Project, client, task, issue, or action"
                      autoComplete="off"
                    />
                  </label>

                  <label className="filter-field">
                    <span>Status</span>
                    <select name="status" defaultValue={status}>
                      <option value="ALL">All statuses</option>
                      <option value="OPEN">Open</option>
                      <option value="REVIEWED">Reviewed</option>
                    </select>
                  </label>
                  <input type="hidden" name="view" value={view} />

                  <label className="filter-field">
                    <span>Severity</span>
                    <select name="severity" defaultValue={severity}>
                      <option value="ALL">All severities</option>
                      <option value="ERROR">Error</option>
                      <option value="WARNING">Warning</option>
                      <option value="INFO">Info</option>
                    </select>
                  </label>

                  <label className="filter-field">
                    <span>Issue type</span>
                    <select name="code" defaultValue={code}>
                      <option value="ALL">All issue types</option>
                      {issueCodes.map((value) => (
                        <option key={value} value={value}>
                          {plainIssueTitle(value)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="filter-field">
                    <span>Correction path</span>
                    <select name="path" defaultValue={correctionPath}>
                      <option value="ALL">All correction paths</option>
                      <option value="TEAMWORK_REQUIRED">Teamwork required</option>
                      <option value="TEAMWORK_OR_REVIEW">Teamwork or Admin review</option>
                      <option value="HUBSPOT_REQUIRED">HubSpot required</option>
                      <option value="HOSTING_SETTINGS_REQUIRED">Hosting settings</option>
                    </select>
                  </label>

                  {projectId ? <input type="hidden" name="project" value={projectId} /> : null}
                  {scope !== "ALL" ? <input type="hidden" name="scope" value={scope} /> : null}

                  <div className="teamwork-issues-filter-grid__actions">
                    <Link className="button button--secondary" href="/teamwork-issues">
                      Clear
                    </Link>
                  </div>
                </div>
              </LiveFilterForm>
            </PhoneFilterFold>
          ) : null}

          <div className="issue-list">
            {hostingView ? (
              <HostingDataIssues
                issues={visibleHostingIssues}
                allIssues={hostingDataIssues}
                showFilters
                query={query}
                severity={severity}
                code={code}
                platform={hostingPlatform}
              />
            ) : null}
            {/* Two sources in one queue: counts first, project data before hosting data. */}
            {!hostingView && visibleHostingIssues.length ? (
              <p className="issue-source-summary">
                <a href="#project-issues">Project data ({issues.length})</a>
                {" \u00b7 "}
                <a href="#hosting-issues">Hosting data ({visibleHostingIssues.length})</a>
              </p>
            ) : null}
            {!hostingView && visibleHostingIssues.length && issues.length ? (
              <h3 id="project-issues" className="issue-source-heading">
                Project data <span>{issues.length}</span>
              </h3>
            ) : null}
            {visibleIssueGroups.map((group) => (
              <section className="issue-project-group" key={group.projectId}>
                <header className="issue-project-group__header">
                  <div>
                    <strong>{projectDisplayName(group.projectName, group.projectNumber)}</strong>
                    {group.companyName ? <span>{group.companyName}</span> : null}
                  </div>
                  <span>
                    {group.issues.length} issue{group.issues.length === 1 ? "" : "s"}
                  </span>
                </header>
                <div className="issue-project-group__list">
                  {group.issues.map((issue) => (
                    <article
                      key={issue.id}
                      className={`issue-card issue-card--simple issue-card--${issue.severity.toLowerCase()}`}
                    >
                      <div className="issue-card__simple-heading">
                        <div>
                          <strong>{plainIssueTitle(issue.code)}</strong>
                          {/* Severity in words and a shape, not only the card's edge colour. */}
                          <span
                            className={`issue-severity issue-severity--${issue.severity.toLowerCase()}`}
                          >
                            {issue.severity === "ERROR"
                              ? "Error"
                              : issue.severity === "WARNING"
                                ? "Warning"
                                : "Info"}
                          </span>
                          {issue.taskListName || issue.taskName ? (
                            <span>
                              {[issue.taskListName, issue.taskName].filter(Boolean).join(" · ")}
                            </span>
                          ) : null}
                        </div>
                        <span>{issueStatusLabel(issue)}</span>
                      </div>

                      <div className="issue-card__explanation">
                        <p>
                          <strong>Issue</strong>
                          <span>{conciseIssueMessage(issue.code, issue.message)}</span>
                        </p>
                        <p>
                          <strong>Action</strong>
                          <span>{conciseIssueAction(issue.code, issue.recommendedAction)}</span>
                        </p>
                        <p>
                          <strong>Location</strong>
                          <span>{issueLocation(issue.code)}</span>
                        </p>
                      </div>

                      <div className="issue-card__actions">
                        {issue.teamworkUrl ? (
                          <a
                            className="button button--primary button--small"
                            href={issue.teamworkUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Fix in Teamwork
                          </a>
                        ) : (
                          <Link
                            className="button button--secondary button--small"
                            href={`/projects/${issue.projectId}`}
                          >
                            View report details
                          </Link>
                        )}
                        {isAdmin && issue.code === "UNPLANNED_ACTUAL_WORK" && issue.taskId ? (
                          issue.status === "REVIEWED" ? (
                            <UnplannedReviewForm
                              action={reopenUnplannedWork}
                              projectId={issue.projectId}
                              taskId={issue.taskId}
                              label="Reopen"
                            />
                          ) : (
                            <UnplannedReviewForm
                              action={dismissUnplannedWork}
                              projectId={issue.projectId}
                              taskId={issue.taskId}
                              label="Confirm and close"
                            />
                          )
                        ) : null}
                      </div>

                      <details className="issue-technical-details">
                        <summary>
                          Technical details
                          {issue.evidence.length
                            ? ` · ${issue.evidence.length} affected records`
                            : ""}
                        </summary>
                        <small>
                          {issue.code.replaceAll("_", " ")} · {issue.severity} · Project status{" "}
                          {issue.projectStatus} · Age {ageInDays(issue.lastDetectedAt)} days · Last
                          detected {dateLabel(issue.lastDetectedAt)}
                          {issue.reviewedAt
                            ? ` · Reviewed ${dateLabel(issue.reviewedAt)} by ${issue.reviewedByName ?? "Admin"}`
                            : ""}
                        </small>
                        {issue.code === "UNPLANNED_ACTUAL_WORK" && issue.details ? (
                          <dl>
                            <div>
                              <dt>Unplanned hours</dt>
                              <dd>{hours(Number(issue.details.loggedMinutes ?? 0))}</dd>
                            </div>
                            <div>
                              <dt>Historical labor</dt>
                              <dd>{money(String(issue.details.laborCost ?? ""))}</dd>
                            </div>
                          </dl>
                        ) : null}
                        {issue.evidence.length ? (
                          <div className="issue-evidence__table-wrap">
                            <table className="data-table issue-evidence__table">
                              <thead>
                                <tr>
                                  <th>Source record</th>
                                  <th>Person / date</th>
                                  <th>Hours</th>
                                  <th>Labor cost</th>
                                  <th>Teamwork</th>
                                </tr>
                              </thead>
                              <tbody>
                                {issue.evidence.map((item) => (
                                  <tr key={item.id}>
                                    <td>
                                      <strong>{item.label}</strong>
                                      {item.description ? (
                                        <small className="table-subvalue">{item.description}</small>
                                      ) : null}
                                    </td>
                                    <td>
                                      {item.personName ?? "—"}
                                      <small className="table-subvalue">
                                        {dateLabel(item.loggedDate)}
                                      </small>
                                    </td>
                                    <td>{item.minutes === null ? MISSING : hours(item.minutes)}</td>
                                    <td>{money(item.laborCost)}</td>
                                    <td>
                                      {item.teamworkUrl ? (
                                        <a href={item.teamworkUrl} target="_blank" rel="noreferrer">
                                          Open in Teamwork
                                        </a>
                                      ) : (
                                        "—"
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : null}
                      </details>
                    </article>
                  ))}
                </div>
              </section>
            ))}

            {!hostingView && visibleHostingIssues.length ? (
              <details id="hosting-issues" className="issue-source" open>
                <summary className="issue-source-heading">
                  Hosting data <span>{visibleHostingIssues.length}</span>
                </summary>
                <HostingDataIssues
                  issues={visibleHostingIssues}
                  allIssues={hostingDataIssues}
                  showFilters={false}
                  query={query}
                  severity={severity}
                  code={code}
                  platform={hostingPlatform}
                />
              </details>
            ) : null}

            {hiddenIssueGroupCount > 0 ? (
              <div className="empty-panel">
                Showing {visibleIssueGroups.length} of {issueGroups.length} projects.{" "}
                <Link href={showMoreIssuesHref(params, groupLimit)}>Show more</Link>
              </div>
            ) : null}

            {!issues.length && !visibleHostingIssues.length && !hostingView ? (
              <div className="empty-panel">
                {/* A filter that matches nothing is not the same as nothing to fix. */}
                {filtersActive ? (
                  <>
                    No issues match these filters in {tabs.find((tab) => tab.active)?.label}.{" "}
                    {typeof totals[view] === "number" && totals[view]
                      ? `${totals[view]} ${totals[view] === 1 ? "is" : "are"} hidden by filters. `
                      : ""}
                    <Link href={issueViewHref({}, view)}>Clear filters</Link>
                  </>
                ) : view === "REVIEW_UNPLANNED" ? (
                  "No unplanned-time items are waiting for review."
                ) : view === "REVIEWED" ? (
                  "No items have been reviewed yet."
                ) : (
                  `Nothing needs attention.${dataAsOf ? ` Checked against data as of ${reportingTimestamp(dataAsOf)}.` : ""}`
                )}
              </div>
            ) : null}
          </div>
        </section>

        <section className="report-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Sync warnings</p>
              <h2>Warnings from the latest Teamwork sync</h2>
              <p className="section-description">
                Examples of warnings from the latest sync, up to 10 of each kind. This is not a full
                count, and it is separate from the reporting issues above.
              </p>
            </div>
            <span className="section-meta">
              {syncDiagnostics
                ? `${syncDiagnostics.diagnostics.length} saved samples`
                : "No sync run"}
            </span>
          </div>

          {syncDiagnostics ? (
            <>
              <p className="section-description">
                {syncDiagnostics.kind.replaceAll("_", " ")} {"\u00b7"}{" "}
                {syncDiagnostics.status.replaceAll("_", " ")} {"\u00b7"} Started{" "}
                {dateLabel(syncDiagnostics.startedAt)} {"\u00b7"} {syncDiagnostics.recordsRead}{" "}
                records read {"\u00b7"} {syncDiagnostics.warnings} warnings {"\u00b7"}{" "}
                {syncDiagnostics.errors} errors
              </p>

              <div className="issue-list">
                {syncDiagnostics.diagnostics.map((diagnostic) => (
                  <article
                    key={diagnostic.id}
                    className={`issue-card issue-card--${diagnostic.severity.toLowerCase()}`}
                  >
                    <div>
                      <strong>{diagnostic.code.replaceAll("_", " ")}</strong>
                      <span>{diagnostic.severity}</span>
                    </div>
                    <p>{diagnostic.message}</p>
                    {diagnosticContext(diagnostic.details) ? (
                      <p>
                        <strong>{diagnosticContext(diagnostic.details)}</strong>
                      </p>
                    ) : null}
                    <small>
                      {[diagnostic.entityType, diagnostic.teamworkEntityId]
                        .filter((value) => value !== null)
                        .join(" \u00b7 ")}
                    </small>
                  </article>
                ))}

                {!syncDiagnostics.diagnostics.length ? (
                  <div className="empty-panel">
                    No diagnostic samples were saved for the latest sync run.
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <div className="empty-panel">No Teamwork sync has run yet.</div>
          )}
        </section>
      </main>
    </AppShell>
  );
}
