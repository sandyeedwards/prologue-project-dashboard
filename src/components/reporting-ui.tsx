import Link from "next/link";
import type { ReactNode } from "react";
import {
  getProjectTypeFacets,
  type Coverage,
  type ProjectReportRow,
} from "@/lib/reporting/dashboard-data";
import { hours, money } from "@/lib/reporting/format";
import { MISSING, projectedProfitLabel, REPORT_LABELS } from "@/lib/reporting/labels";
import { marginTone } from "@/lib/reporting/margin-status";
import { projectDisplayName } from "@/lib/reporting/project-number";

export function MarginBadge({
  value,
  digits = 1,
  provisional = false,
}: {
  value: string | number | null | undefined;
  digits?: number;
  /** Provisional margins are ceilings and are never coloured as a confirmed (green) result. */
  provisional?: boolean;
}) {
  const tone = marginTone(value, { provisional });
  const parsed = value === null || value === undefined || value === "" ? null : Number(value);
  const label = parsed !== null && Number.isFinite(parsed) ? `${parsed.toFixed(digits)}%` : MISSING;
  const known = label !== MISSING;

  return (
    <span
      className={`margin-badge margin-badge--${tone}`}
      aria-label={`Margin ${label}${provisional && known ? ", provisional" : ""}`}
    >
      {label}
    </span>
  );
}

export function MarginText({
  value,
  digits = 1,
  provisional = false,
  neutral = false,
}: {
  value: string | number | null | undefined;
  digits?: number;
  provisional?: boolean;
  /**
   * Render without the forecast-margin colour thresholds. Use for figures that are not a
   * forecast margin (e.g. margin to date, which is naturally high early in a project).
   */
  neutral?: boolean;
}) {
  const tone = neutral ? "neutral" : marginTone(value, { provisional });
  const parsed = value === null || value === undefined || value === "" ? null : Number(value);
  const label = parsed !== null && Number.isFinite(parsed) ? `${parsed.toFixed(digits)}%` : MISSING;

  return <span className={`margin-text margin-text--${tone}`}>{label}</span>;
}

/**
 * Data coverage status. Pass `subject` where the badge sits beside progress figures, so
 * "COMPLETE" cannot be read as "the work is complete" (for example "Budget data complete").
 */
const COVERAGE_LABEL: Record<string, string> = {
  COMPLETE: "Complete",
  PARTIAL: "Partial",
  MISSING: "Missing",
  NOT_EXPECTED: "Not needed",
};

/** Coverage in words: Complete, Partial, Missing, Not needed. */
export function coverageLabel(value: string): string {
  return COVERAGE_LABEL[value] ?? value.replaceAll("_", " ").toLowerCase();
}

export function CoverageBadge({ value, subject }: { value: Coverage; subject?: string }) {
  const status = coverageLabel(value);
  return (
    <span className={`coverage-badge coverage-badge--${value.toLowerCase()}`}>
      {subject ? `${subject} ${status.toLowerCase()}` : status}
    </span>
  );
}

export function MetricCard({
  label,
  value,
  detail,
  help,
  tone,
  accent,
  priority = "secondary",
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  help?: ReactNode;
  tone?: string;
  accent?: "navy" | "gray" | "blue" | "amber" | "green" | "red" | "purple";
  priority?: "primary" | "secondary";
}) {
  return (
    <article
      className={`metric-card metric-card--${priority}${tone ? ` metric-card--${tone}` : ""}${accent ? ` metric-card--accent-${accent}` : ""}${help ? " metric-card--has-help" : ""}`}
    >
      <header className="metric-card__header">
        <span className="metric-card__indicator" aria-hidden="true" />
        <p className="metric-card__label">{label}</p>
      </header>
      <div className="metric-card__value">{value}</div>
      {detail ? <p className="metric-card__detail">{detail}</p> : null}
      {help ? (
        <span className="metric-card__help">
          <button
            className="metric-card__help-trigger"
            type="button"
            aria-label={`Information about ${label}`}
          >
            ?
          </button>
          <span className="metric-card__help-panel" role="tooltip">
            {help}
          </span>
        </span>
      ) : null}
    </article>
  );
}

export function ProvisionalNotice({ row }: { row: ProjectReportRow }) {
  if (!row.isProvisional) return null;
  const missing = [
    row.laborCoverage !== "COMPLETE"
      ? `labor ${coverageLabel(row.laborCoverage).toLowerCase()}`
      : null,
    row.assignmentCoverage !== "COMPLETE"
      ? `assignments ${coverageLabel(row.assignmentCoverage).toLowerCase()}`
      : null,
    row.taskListBudgetCoverage !== "COMPLETE" && row.taskListBudgetCoverage !== "NOT_EXPECTED"
      ? `task-list budgets ${coverageLabel(row.taskListBudgetCoverage).toLowerCase()}`
      : null,
    row.expenseCoverage !== "COMPLETE" && row.expenseCoverage !== "NOT_EXPECTED"
      ? `expenses ${coverageLabel(row.expenseCoverage).toLowerCase()}`
      : null,
  ].filter(Boolean);
  return (
    <div className="provisional-notice">
      <strong>Provisional financial result</strong>
      <span>
        Actual costs already returned by Teamwork are included. The forecast is labeled provisional
        because at least one input needed to price expected or remaining work is incomplete
        {missing.length ? `: ${missing.join(", ")}` : ""}. The known forecast cost is therefore a
        minimum and the displayed margin is a ceiling.
      </span>
    </div>
  );
}

function numericMoney(value: string | number | null | undefined): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function remainingCost(
  actual: string | number | null | undefined,
  forecast: string | number | null | undefined,
): number | null {
  const actualValue = numericMoney(actual);
  const forecastValue = numericMoney(forecast);
  if (actualValue === null || forecastValue === null) return null;
  return Math.max(forecastValue - actualValue, 0);
}

export function ProjectTable({
  rows,
  selectable = false,
  selectedProjectIds = [],
}: {
  rows: ProjectReportRow[];
  selectable?: boolean;
  selectedProjectIds?: string[];
}) {
  return (
    <div className="table-wrap report-table-wrap project-table-wrap ds-scroll-table">
      <table className="data-table project-table project-table--financial-first">
        <thead>
          <tr>
            {selectable ? <th aria-label="Select project">Select</th> : null}
            <th>Project</th>
            {/* Cost to outcome, in the same order as the Company Overview forecast. */}
            <th className="num">
              {REPORT_LABELS.currentCosts}
              <small className="th-note">to date</small>
            </th>
            <th className="num">
              {REPORT_LABELS.estimatedRemainingCosts}
              <small className="th-note">to complete</small>
            </th>
            <th className="num">{REPORT_LABELS.projectedProfit}</th>
            <th className="num">{REPORT_LABELS.forecastMargin}</th>
            <th className="num">
              Hours
              <small className="th-note">logged of estimate</small>
            </th>
            <th className="num">Data Issues</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const remaining = remainingCost(row.actualTotalCost, row.forecastCost);
            const profitValue = numericMoney(row.forecastProfit);
            // Green only for a known, non-provisional profit.
            const profitTone =
              profitValue === null
                ? "missing"
                : profitValue < 0
                  ? "loss"
                  : row.isProvisional
                    ? "provisional"
                    : "profit";
            return (
              <tr className="project-table__row" key={row.id}>
                {selectable ? (
                  <td>
                    {/* The label gives the small checkbox a comfortable 40px tap area. */}
                    <label className="project-table__pick">
                      <input
                        type="checkbox"
                        name="project"
                        value={row.id}
                        data-project-label={row.name}
                        defaultChecked={selectedProjectIds.includes(row.id)}
                        aria-label={`Select ${row.name}`}
                      />
                    </label>
                  </td>
                ) : null}
                <td>
                  <Link className="project-link" href={`/projects/${row.id}`}>
                    <strong>{projectDisplayName(row.name, row.projectNumber)}</strong>
                  </Link>
                  {/* Client and tags share one line so each row stays compact. */}
                  <div className="tag-row project-table__meta">
                    <span className="project-table__client">
                      {row.companyName ?? "No client company"}
                    </span>
                    {getProjectTypeFacets(row).map((type) => (
                      <span className="tag" key={type}>
                        {type}
                      </span>
                    ))}
                    {row.archivedAt || row.status.toLowerCase() === "archived" ? (
                      <span className="tag tag--status">Archived</span>
                    ) : null}
                    {row.isProvisional ? (
                      <span className="tag tag--warning">Provisional</span>
                    ) : null}
                  </div>
                </td>
                <td className="num project-table__money">
                  <strong>{money(row.actualTotalCost)}</strong>
                </td>
                <td className="num project-table__money">
                  <strong>{money(remaining)}</strong>
                </td>
                <td className={`num project-table__money project-table__money--${profitTone}`}>
                  <strong>{money(row.forecastProfit)}</strong>
                  {/* The header already says Projected Profit; only a loss or a provisional figure needs its own label. */}
                  {profitTone === "provisional" || profitTone === "loss" ? (
                    <small className="table-subvalue">
                      {profitTone === "provisional"
                        ? REPORT_LABELS.knownProjectedProfit
                        : projectedProfitLabel(profitValue)}
                    </small>
                  ) : null}
                </td>
                <td className="num">
                  <MarginBadge value={row.forecastMarginPercent} provisional={row.isProvisional} />
                  {row.isProvisional ? (
                    <small className="table-subvalue table-subvalue--warning">Ceiling</small>
                  ) : null}
                </td>
                <td className="num">
                  {hours(row.loggedMinutes)}
                  <small className="table-subvalue">
                    of {hours(row.canonicalEstimatedMinutes)} est.
                  </small>
                </td>
                <td className="num">
                  {row.dataQualityIssueCount ? (
                    <Link
                      className="issue-count issue-count--warning issue-count--link"
                      href={`/teamwork-issues?project=${row.id}&scope=DATA_ISSUES`}
                      aria-label={`View ${row.dataQualityIssueCount} reporting issues for ${row.name}`}
                    >
                      {row.dataQualityIssueCount}
                    </Link>
                  ) : (
                    <span className="issue-count">0</span>
                  )}
                </td>
              </tr>
            );
          })}
          {!rows.length ? (
            <tr>
              <td colSpan={selectable ? 8 : 7} className="empty-state">
                No projects match these filters.
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
