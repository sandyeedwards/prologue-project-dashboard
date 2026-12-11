"use client";

import { useId, useState, type MouseEvent } from "react";

import type { HostingReportRow, HostingView } from "@/lib/hosting/reporting";
import { hostingPeriodStatus } from "@/lib/hosting/period-status";
import { HOSTING_REPORT_START_YEAR } from "@/lib/hosting/report-start";

const HEIGHT = 360;
const MARGIN = { top: 34, right: 30, bottom: 58, left: 76 };

type HostingChartPoint = HostingReportRow & {
  displayedRevenue: number;
  displayedIvionCost: number;
  displayedBenacoCost: number;
  displayedNet: number;
  /** IVION invoices are not loaded: the IVION cost is unknown, not $0. */
  incomplete: boolean;
};

function compactCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Math.abs(value) >= 1000 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(value) >= 1000 ? 1 : 0,
  }).format(value);
}

function fullCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

function niceStep(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const power = 10 ** exponent;
  const fraction = value / power;
  return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * power;
}

function periodLabel(period: string): string {
  const [year, month] = period.split("-").map(Number);
  if (!year || !month) return period;
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}

/** Axis label for a month period: "2025-01" → "Jan 2025". Other period formats pass through. */
export function shortPeriodLabel(period: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) return period;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1)));
}

export function HostingFinancialChart({
  rows,
  view,
}: {
  rows: HostingReportRow[];
  view: HostingView;
}) {
  const [hovered, setHovered] = useState<{ index: number; x: number; y: number } | null>(null);

  if (!rows.length) {
    return <div className="chart-empty">No hosting periods are available for this range.</div>;
  }

  const points: HostingChartPoint[] = rows.map((row) => ({
    ...row,
    displayedRevenue:
      view === "ivion" ? row.ivionRevenue : view === "benaco" ? row.benacoRevenue : row.revenue,
    displayedIvionCost: view === "benaco" ? 0 : row.ivionCost,
    displayedBenacoCost: view === "ivion" ? 0 : row.benacoCost,
    displayedNet:
      view === "ivion" ? row.ivionNet : view === "benaco" ? row.benacoNet : row.netProfit,
    incomplete: hostingPeriodStatus(row, view) === "IVION invoices not loaded",
  }));
  // A fixed drawing width that scales to the page: every period fits without side-scrolling.
  const width = 1000;
  const plotWidth = width - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const values = points.flatMap((point) => [
    point.displayedRevenue,
    point.displayedIvionCost + point.displayedBenacoCost,
    point.displayedNet,
  ]);
  const rawMinimum = Math.min(0, ...values);
  const rawMaximum = Math.max(1, ...values);
  const step = niceStep(Math.max((rawMaximum - rawMinimum) / 5, 1));
  const minimum = Math.floor(rawMinimum / step) * step;
  const maximum = Math.max(step, Math.ceil(rawMaximum / step) * step);
  const y = (value: number) =>
    MARGIN.top + ((maximum - value) / Math.max(maximum - minimum, 1)) * plotHeight;
  const zeroY = y(0);
  const slot = plotWidth / points.length;
  const barWidth = Math.min(28, Math.max(5, slot * 0.32));
  const x = (index: number) => MARGIN.left + slot * (index + 0.5);
  const yTicks = Array.from(
    { length: Math.round((maximum - minimum) / step) + 1 },
    (_, index) => minimum + index * step,
  );
  const labelEvery = Math.max(1, Math.ceil(points.length / 10));
  const firstForecastIndex = points.findIndex((point) => point.forecast);
  const hoveredPoint = hovered === null ? null : points[hovered.index];
  const tooltipRows = hoveredPoint
    ? [
        {
          label: "Contracted revenue",
          value: fullCurrency(hoveredPoint.displayedRevenue),
          tone: "revenue",
        },
        ...(view !== "benaco"
          ? [
              {
                label: "IVION / NavVis vendor costs",
                value: hoveredPoint.incomplete
                  ? "Not loaded"
                  : fullCurrency(hoveredPoint.displayedIvionCost),
                tone: "ivion",
              },
            ]
          : []),
        ...(view !== "ivion"
          ? [
              {
                label: "Direct cost – Benaco + subscription",
                value: fullCurrency(hoveredPoint.displayedBenacoCost),
                tone: "pano",
              },
            ]
          : []),
        ...(view === "combined"
          ? [
              {
                label: hoveredPoint.incomplete
                  ? "Total direct costs (excl. IVION)"
                  : "Total direct costs",
                value: fullCurrency(
                  hoveredPoint.displayedIvionCost + hoveredPoint.displayedBenacoCost,
                ),
                tone: "cost",
              },
            ]
          : []),
        {
          label: "Net activity this period",
          // Missing IVION costs make the period's result unknown, so no loss or profit is shown.
          value: hoveredPoint.incomplete ? "Incomplete" : fullCurrency(hoveredPoint.displayedNet),
          tone: hoveredPoint.incomplete
            ? "net"
            : hoveredPoint.displayedNet < 0
              ? "negative-net"
              : "net",
        },
      ]
    : [];
  const tooltipWidth = 330;
  const tooltipHeight = 48 + tooltipRows.length * 20;
  const tooltipX = hovered
    ? hovered.x + 14 + tooltipWidth <= width - MARGIN.right
      ? Math.max(MARGIN.left, hovered.x + 14)
      : Math.max(MARGIN.left, hovered.x - tooltipWidth - 14)
    : 0;
  // Keep the tooltip off the line: put it in the half of the plot away from the hovered point.
  const hoveredLineY = hoveredPoint ? y(hoveredPoint.displayedNet) : 0;
  const tooltipY = hovered
    ? hoveredLineY > MARGIN.top + plotHeight / 2
      ? MARGIN.top
      : HEIGHT - MARGIN.bottom - tooltipHeight
    : 0;
  const inspectAtPointer = (event: MouseEvent<SVGRectElement>, index: number) => {
    const svg = event.currentTarget.ownerSVGElement;
    if (!svg) return;
    const bounds = svg.getBoundingClientRect();
    setHovered({
      index,
      x: ((event.clientX - bounds.left) / Math.max(bounds.width, 1)) * width,
      y: ((event.clientY - bounds.top) / Math.max(bounds.height, 1)) * HEIGHT,
    });
  };

  return (
    <div className="hosting-chart" role="region" aria-label="Hosting financial performance chart">
      <div className="hosting-chart__legend" aria-hidden="true">
        <span>
          <i className="hosting-chart-key hosting-chart-key--revenue" />
          Revenue
        </span>
        {view !== "benaco" ? (
          <span>
            <i className="hosting-chart-key hosting-chart-key--ivion" />
            IVION costs
          </span>
        ) : null}
        {view !== "ivion" ? (
          <span>
            <i className="hosting-chart-key hosting-chart-key--pano" />
            Benaco costs
          </span>
        ) : null}
        <span>
          <i className="hosting-chart-key hosting-chart-key--net" />
          Contribution
        </span>
        {firstForecastIndex >= 0 ? (
          <span>
            <i className="hosting-chart-key hosting-chart-key--forecast" />
            Forecast
          </span>
        ) : null}
      </div>
      <div className="hosting-chart__scroller">
        <svg
          className="hosting-chart__svg"
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label="Contracted revenue, hosting costs, and hosting contribution"
          aria-describedby="hosting-chart-description"
          onMouseLeave={() => setHovered(null)}
        >
          <desc id="hosting-chart-description">
            One-time contracted fees and stacked hosting cost bars by period, with a contribution
            line. Hover or focus a period to see exact values.
          </desc>
          {yTicks.map((tick) => (
            <g key={tick}>
              <line
                x1={MARGIN.left}
                x2={width - MARGIN.right}
                y1={y(tick)}
                y2={y(tick)}
                className={tick === 0 ? "hosting-chart__zero" : "hosting-chart__grid"}
              />
              <text
                x={MARGIN.left - 10}
                y={y(tick) + 4}
                textAnchor="end"
                className="hosting-chart__axis-label"
              >
                {compactCurrency(tick)}
              </text>
            </g>
          ))}
          {firstForecastIndex > 0 ? (
            <g>
              <line
                x1={x(firstForecastIndex) - slot / 2}
                x2={x(firstForecastIndex) - slot / 2}
                y1={MARGIN.top - 6}
                y2={HEIGHT - MARGIN.bottom + 8}
                className="hosting-chart__forecast-divider"
              />
              <text
                x={x(firstForecastIndex) - slot / 2 + 7}
                y={MARGIN.top - 11}
                className="hosting-chart__forecast-label"
              >
                Forecast
              </text>
            </g>
          ) : null}
          {points.map((point, index) => {
            const center = x(index);
            const opacity = point.forecast ? 0.48 : 1;
            const revenueY = y(Math.max(point.displayedRevenue, 0));
            const ivionTop = y(point.displayedIvionCost);
            const benacoTop = y(point.displayedIvionCost + point.displayedBenacoCost);

            return (
              <g key={point.period} opacity={opacity}>
                <rect
                  x={center - barWidth - 2}
                  y={revenueY}
                  width={barWidth}
                  height={Math.max(zeroY - revenueY, 0)}
                  rx="2"
                  className="hosting-chart__bar hosting-chart__bar--revenue"
                />
                {point.displayedIvionCost > 0 ? (
                  <rect
                    x={center + 2}
                    y={ivionTop}
                    width={barWidth}
                    height={Math.max(zeroY - ivionTop, 0)}
                    className="hosting-chart__bar hosting-chart__bar--ivion"
                  />
                ) : null}
                {point.displayedBenacoCost > 0 ? (
                  <rect
                    x={center + 2}
                    y={benacoTop}
                    width={barWidth}
                    height={Math.max(ivionTop - benacoTop, 0)}
                    className="hosting-chart__bar hosting-chart__bar--pano"
                  />
                ) : null}
                {index % labelEvery === 0 || index === points.length - 1 ? (
                  <text
                    x={center}
                    y={HEIGHT - MARGIN.bottom + 22}
                    textAnchor="middle"
                    className="hosting-chart__period-label"
                  >
                    {point.period}
                  </text>
                ) : null}
                <rect
                  x={center - slot / 2}
                  y={MARGIN.top}
                  width={slot}
                  height={plotHeight}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${periodLabel(point.period)}: contracted revenue ${fullCurrency(point.displayedRevenue)}, IVION platform cost ${fullCurrency(point.displayedIvionCost)}, Benaco and subscription cost ${fullCurrency(point.displayedBenacoCost)}, total direct costs ${fullCurrency(point.displayedIvionCost + point.displayedBenacoCost)}, hosting contribution ${fullCurrency(point.displayedNet)}`}
                  onMouseEnter={(event) => inspectAtPointer(event, index)}
                  onMouseMove={(event) => inspectAtPointer(event, index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onFocus={() => setHovered({ index, x: center, y: y(point.displayedNet) })}
                  onBlur={() => setHovered(null)}
                />
              </g>
            );
          })}
          {points.slice(1).flatMap((point, index) => {
            const previous = points[index];
            const startX = x(index);
            const endX = x(index + 1);
            const startY = y(previous.displayedNet);
            const endY = y(point.displayedNet);
            if (point.incomplete || previous.incomplete) {
              return [
                <path
                  key={`${point.period}-segment-incomplete`}
                  d={`M${startX.toFixed(2)},${startY.toFixed(2)} L${endX.toFixed(2)},${endY.toFixed(2)}`}
                  className="hosting-chart__net-line hosting-chart__net-line--incomplete"
                />,
              ];
            }
            if (
              previous.displayedNet !== 0 &&
              point.displayedNet !== 0 &&
              Math.sign(previous.displayedNet) !== Math.sign(point.displayedNet)
            ) {
              const ratio =
                Math.abs(previous.displayedNet) /
                (Math.abs(previous.displayedNet) + Math.abs(point.displayedNet));
              const crossX = startX + (endX - startX) * ratio;
              return [
                <path
                  key={`${point.period}-segment-before-zero`}
                  d={`M${startX.toFixed(2)},${startY.toFixed(2)} L${crossX.toFixed(2)},${zeroY.toFixed(2)}`}
                  className={
                    previous.displayedNet < 0
                      ? "hosting-chart__net-line hosting-chart__net-line--negative"
                      : "hosting-chart__net-line"
                  }
                />,
                <path
                  key={`${point.period}-segment-after-zero`}
                  d={`M${crossX.toFixed(2)},${zeroY.toFixed(2)} L${endX.toFixed(2)},${endY.toFixed(2)}`}
                  className={
                    point.displayedNet < 0
                      ? "hosting-chart__net-line hosting-chart__net-line--negative"
                      : "hosting-chart__net-line"
                  }
                />,
              ];
            }
            return [
              <path
                key={`${point.period}-segment`}
                d={`M${startX.toFixed(2)},${startY.toFixed(2)} L${endX.toFixed(2)},${endY.toFixed(2)}`}
                className={
                  point.displayedNet < 0
                    ? "hosting-chart__net-line hosting-chart__net-line--negative"
                    : "hosting-chart__net-line"
                }
              />,
            ];
          })}
          {points.map((point, index) => (
            <circle
              key={`${point.period}-net`}
              cx={x(index)}
              cy={y(point.displayedNet)}
              r={point.forecast ? 3 : 4.5}
              className={
                point.incomplete
                  ? "hosting-chart__net-point hosting-chart__net-point--incomplete"
                  : point.displayedNet < 0
                    ? "hosting-chart__net-point hosting-chart__net-point--negative"
                    : "hosting-chart__net-point"
              }
              opacity={point.forecast ? 0.55 : 1}
            />
          ))}
          {hoveredPoint && hovered ? (
            <g className="hosting-chart__tooltip" pointerEvents="none">
              <line
                x1={hovered.x}
                x2={hovered.x}
                y1={MARGIN.top}
                y2={HEIGHT - MARGIN.bottom}
                className="hosting-chart__cursor-line"
              />
              <rect x={tooltipX} y={tooltipY} width={tooltipWidth} height={tooltipHeight} rx={8} />
              <text x={tooltipX + 16} y={tooltipY + 23} className="hosting-chart__tooltip-title">
                {periodLabel(hoveredPoint.period)} · {hostingPeriodStatus(hoveredPoint, view)}
              </text>
              <line
                x1={tooltipX + 16}
                x2={tooltipX + tooltipWidth - 16}
                y1={tooltipY + 34}
                y2={tooltipY + 34}
                className="hosting-chart__tooltip-divider"
              />
              {tooltipRows.map((row, index) => {
                const rowY = tooltipY + 55 + index * 20;
                return (
                  <g key={row.label}>
                    <circle
                      cx={tooltipX + 20}
                      cy={rowY}
                      r={3.5}
                      className={`hosting-chart__tooltip-key hosting-chart__tooltip-key--${row.tone}`}
                    />
                    <text
                      x={tooltipX + 32}
                      y={rowY + 4}
                      className={
                        row.tone.includes("net") ? "hosting-chart__tooltip-net" : undefined
                      }
                    >
                      {row.label}
                    </text>
                    <text
                      x={tooltipX + tooltipWidth - 16}
                      y={rowY + 4}
                      textAnchor="end"
                      className={`hosting-chart__tooltip-value${row.tone.includes("net") ? " hosting-chart__tooltip-net" : ""}`}
                    >
                      {row.value}
                    </text>
                  </g>
                );
              })}
            </g>
          ) : null}
        </svg>
      </div>
      <p className="hosting-chart__note">
        Hover or focus a period for exact values. Fees count once, when paid hosting starts.
      </p>
    </div>
  );
}

type CumulativeHostingPoint = HostingReportRow & {
  periodRevenue: number;
  periodCost: number;
  periodNet: number;
  cumulativeRevenue: number;
  cumulativeCost: number;
  cumulativeNet: number;
};

export function HostingCumulativeChart({
  rows,
  view,
  compact = false,
}: {
  rows: HostingReportRow[];
  view: HostingView;
  /** Contribution line only, sized for a half-width card. */
  compact?: boolean;
}) {
  const fillId = useId();
  const [hovered, setHovered] = useState<{ index: number; x: number; y: number } | null>(null);

  if (!rows.length) {
    return <div className="chart-empty">No historical hosting periods are available.</div>;
  }

  const points = rows.reduce<CumulativeHostingPoint[]>((previousPoints, row) => {
    const periodRevenue =
      view === "ivion" ? row.ivionRevenue : view === "benaco" ? row.benacoRevenue : row.revenue;
    const periodCost =
      (view === "benaco" ? 0 : row.ivionCost) + (view === "ivion" ? 0 : row.benacoCost);
    const periodNet = periodRevenue - periodCost;
    const previous = previousPoints.at(-1);
    return [
      ...previousPoints,
      {
        ...row,
        periodRevenue,
        periodCost,
        periodNet,
        cumulativeRevenue: (previous?.cumulativeRevenue ?? 0) + periodRevenue,
        cumulativeCost: (previous?.cumulativeCost ?? 0) + periodCost,
        cumulativeNet: (previous?.cumulativeNet ?? 0) + periodNet,
      },
    ];
  }, []);

  const width = compact ? 640 : 1000;
  const plotWidth = width - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const values = points.flatMap((point) =>
    compact
      ? [point.cumulativeNet]
      : [point.cumulativeRevenue, point.cumulativeCost, point.cumulativeNet],
  );
  const rawMinimum = Math.min(0, ...values);
  const rawMaximum = Math.max(1, ...values);
  const step = niceStep(Math.max((rawMaximum - rawMinimum) / 5, 1));
  const minimum = Math.floor(rawMinimum / step) * step;
  const maximum = Math.max(step, Math.ceil(rawMaximum / step) * step);
  const y = (value: number) =>
    MARGIN.top + ((maximum - value) / Math.max(maximum - minimum, 1)) * plotHeight;
  const slot = plotWidth / points.length;
  const x = (index: number) => MARGIN.left + slot * (index + 0.5);
  const yTicks = Array.from(
    { length: Math.round((maximum - minimum) / step) + 1 },
    (_, index) => minimum + index * step,
  );
  const labelEvery = Math.max(1, Math.ceil(points.length / (compact ? 6 : 10)));
  const path = (value: (point: CumulativeHostingPoint) => number) =>
    points
      .map(
        (point, index) =>
          `${index === 0 ? "M" : "L"}${x(index).toFixed(2)},${y(value(point)).toFixed(2)}`,
      )
      .join(" ");
  const hoveredPoint = hovered === null ? null : points[hovered.index];
  const tooltipRows = hoveredPoint
    ? [
        {
          label: "Total contracted revenue",
          value: fullCurrency(hoveredPoint.cumulativeRevenue),
          tone: "revenue",
        },
        {
          label: "Total direct costs",
          value: fullCurrency(hoveredPoint.cumulativeCost),
          tone: "pano",
        },
        {
          label: "Hosting contribution to date",
          value: fullCurrency(hoveredPoint.cumulativeNet),
          tone: hoveredPoint.cumulativeNet < 0 ? "negative-net" : "net",
        },
        {
          label: "Net activity this period",
          value: fullCurrency(hoveredPoint.periodNet),
          tone: hoveredPoint.periodNet < 0 ? "negative-net" : "net",
        },
      ]
    : [];
  const netArea = `${path((point) => point.cumulativeNet)} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const zeroOffset = `${((y(0) - MARGIN.top) / plotHeight) * 100}%`;
  const tooltipWidth = 330;
  const tooltipHeight = 48 + tooltipRows.length * 20;
  const tooltipX = hovered
    ? hovered.x + 14 + tooltipWidth <= width - MARGIN.right
      ? Math.max(MARGIN.left, hovered.x + 14)
      : Math.max(MARGIN.left, hovered.x - tooltipWidth - 14)
    : 0;
  // Keep the tooltip off the contribution line: use the half of the plot away from its point.
  const hoveredNetY = hoveredPoint ? y(hoveredPoint.cumulativeNet) : 0;
  const tooltipY = hovered
    ? hoveredNetY > MARGIN.top + plotHeight / 2
      ? MARGIN.top
      : HEIGHT - MARGIN.bottom - tooltipHeight
    : 0;
  const inspectAtPointer = (event: MouseEvent<SVGRectElement>, index: number) => {
    const svg = event.currentTarget.ownerSVGElement;
    if (!svg) return;
    const bounds = svg.getBoundingClientRect();
    setHovered({
      index,
      x: ((event.clientX - bounds.left) / Math.max(bounds.width, 1)) * width,
      y: ((event.clientY - bounds.top) / Math.max(bounds.height, 1)) * HEIGHT,
    });
  };

  return (
    <div className="hosting-chart" role="region" aria-label="All-history hosting totals chart">
      {compact ? null : (
        <div className="hosting-chart__legend" aria-hidden="true">
          <span>
            <i className="hosting-chart-key hosting-chart-key--revenue" />
            Revenue to date
          </span>
          <span>
            <i className="hosting-chart-key hosting-chart-key--pano" />
            Costs to date
          </span>
          <span>
            <i className="hosting-chart-key hosting-chart-key--net" />
            Contribution to date
          </span>
        </div>
      )}
      <div className="hosting-chart__scroller">
        <svg
          className="hosting-chart__svg"
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label="Cumulative hosting financial totals"
          aria-describedby="hosting-cumulative-chart-description"
          onMouseLeave={() => setHovered(null)}
        >
          <defs>
            <linearGradient
              id={fillId}
              x1="0"
              y1={MARGIN.top}
              x2="0"
              y2={HEIGHT - MARGIN.bottom}
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" className="hosting-chart__fill-gain" stopOpacity="0.2" />
              <stop offset={zeroOffset} className="hosting-chart__fill-gain" stopOpacity="0.06" />
              <stop offset={zeroOffset} className="hosting-chart__fill-loss" stopOpacity="0.08" />
              <stop offset="100%" className="hosting-chart__fill-loss" stopOpacity="0.22" />
            </linearGradient>
          </defs>
          <desc id="hosting-cumulative-chart-description">
            Running contracted revenue, hosting costs, and contribution from January{" "}
            {HOSTING_REPORT_START_YEAR} through the current period.
          </desc>
          {yTicks.map((tick) => (
            <g key={tick}>
              <line
                x1={MARGIN.left}
                x2={width - MARGIN.right}
                y1={y(tick)}
                y2={y(tick)}
                className={tick === 0 ? "hosting-chart__zero" : "hosting-chart__grid"}
              />
              <text
                x={MARGIN.left - 10}
                y={y(tick) + 4}
                textAnchor="end"
                className="hosting-chart__axis-label"
              >
                {compactCurrency(tick)}
              </text>
            </g>
          ))}
          <path d={netArea} fill={`url(#${fillId})`} pointerEvents="none" />
          {compact ? null : (
            <>
              <path
                d={path((point) => point.cumulativeRevenue)}
                className="hosting-chart__cumulative-line hosting-chart__cumulative-line--revenue"
              />
              <path
                d={path((point) => point.cumulativeCost)}
                className="hosting-chart__cumulative-line hosting-chart__cumulative-line--cost"
              />
            </>
          )}
          <path
            d={path((point) => point.cumulativeNet)}
            className="hosting-chart__cumulative-line hosting-chart__cumulative-line--net"
          />
          {points.map((point, index) => {
            const center = x(index);
            return (
              <g key={point.period}>
                {(index % labelEvery === 0 && points.length - 1 - index > labelEvery / 2) ||
                index === points.length - 1 ? (
                  <text
                    x={center}
                    y={HEIGHT - MARGIN.bottom + 22}
                    textAnchor="middle"
                    className="hosting-chart__period-label"
                  >
                    {shortPeriodLabel(point.period)}
                  </text>
                ) : null}
                <rect
                  x={center - slot / 2}
                  y={MARGIN.top}
                  width={slot}
                  height={plotHeight}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${periodLabel(point.period)}: total contracted revenue ${fullCurrency(point.cumulativeRevenue)}, total hosting costs ${fullCurrency(point.cumulativeCost)}, hosting contribution ${fullCurrency(point.cumulativeNet)}, contribution this period ${fullCurrency(point.periodNet)}`}
                  onMouseEnter={(event) => inspectAtPointer(event, index)}
                  onMouseMove={(event) => inspectAtPointer(event, index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onFocus={() => setHovered({ index, x: center, y: y(point.cumulativeNet) })}
                  onBlur={() => setHovered(null)}
                />
              </g>
            );
          })}
          {hoveredPoint && hovered ? (
            <g className="hosting-chart__tooltip" pointerEvents="none">
              <line
                x1={hovered.x}
                x2={hovered.x}
                y1={MARGIN.top}
                y2={HEIGHT - MARGIN.bottom}
                className="hosting-chart__cursor-line"
              />
              <circle
                cx={x(hovered.index)}
                cy={y(hoveredPoint.cumulativeNet)}
                r={4}
                className="hosting-chart__net-point"
              />
              <rect x={tooltipX} y={tooltipY} width={tooltipWidth} height={tooltipHeight} rx={8} />
              <text x={tooltipX + 16} y={tooltipY + 23} className="hosting-chart__tooltip-title">
                Through {periodLabel(hoveredPoint.period)}
              </text>
              <line
                x1={tooltipX + 16}
                x2={tooltipX + tooltipWidth - 16}
                y1={tooltipY + 34}
                y2={tooltipY + 34}
                className="hosting-chart__tooltip-divider"
              />
              {tooltipRows.map((row, index) => {
                const rowY = tooltipY + 55 + index * 20;
                return (
                  <g key={row.label}>
                    <circle
                      cx={tooltipX + 20}
                      cy={rowY}
                      r={3.5}
                      className={`hosting-chart__tooltip-key hosting-chart__tooltip-key--${row.tone}`}
                    />
                    <text x={tooltipX + 32} y={rowY + 4}>
                      {row.label}
                    </text>
                    <text
                      x={tooltipX + tooltipWidth - 16}
                      y={rowY + 4}
                      textAnchor="end"
                      className="hosting-chart__tooltip-value"
                    >
                      {row.value}
                    </text>
                  </g>
                );
              })}
            </g>
          ) : null}
        </svg>
      </div>
      {compact ? null : (
        <p className="hosting-chart__note">
          Running totals from January 1, {HOSTING_REPORT_START_YEAR} through today. Contribution
          equals revenue minus hosting costs.
        </p>
      )}
    </div>
  );
}
