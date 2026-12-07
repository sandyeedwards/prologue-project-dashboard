/**
 * Hosting today: is hosting making money right now? A run rate, not history.
 *
 * - Revenue per year: each paid term active today, at its contracted fee spread over the term
 *   (fee x 365 / term days, end date inclusive). Complimentary terms earn nothing.
 * - IVION cost per year: each IVION instance running today at its current contract price
 *   (the instance settings), not the NavVis bills, which cannot yet be split by purpose.
 * - Benaco cost per year: each active tour's grid panos x the Benaco annual grid rate, plus
 *   the company subscription. A tour shared by several deals counts once.
 *
 * Missing inputs are counted and shown, never treated as $0 silently.
 */
import { BENACO_VERIFIED_ANNUAL_GRID_RATE, benacoTourId } from "./benaco-billing-history";
import { benacoPanoBasis, type HostingDealRow, type HostingIvionSite } from "./reporting";
import { easternIsoDate } from "@/lib/reporting/format";

const DAY = 86_400_000;
export const BENACO_ANNUAL_SUBSCRIPTION = 1200;

export type HostingPlatformToday = {
  revenue: number;
  cost: number;
  contribution: number;
  /** Paid terms active today. */
  paidTerms: number;
  /** Complimentary terms active today (no revenue). */
  complimentaryTerms: number;
  /** Paid terms active today with no contracted fee: their revenue is unknown. */
  missingFee: number;
};

export type HostingToday = {
  asOf: string;
  ivion: HostingPlatformToday & { instances: number };
  benaco: HostingPlatformToday & { tours: number; missingGrid: number };
  total: { revenue: number; cost: number; contribution: number; missingInputs: number };
};

function day(value: string | Date | null | undefined): number | null {
  if (!value) return null;
  const parsed =
    value instanceof Date ? value.getTime() : Date.parse(`${String(value).slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(parsed) ? parsed : null;
}

function fee(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/** The term's length in days when it covers today; null otherwise. */
function activeTermDays(
  start: string | Date | null,
  end: string | Date | null,
  today: number,
): number | null {
  const from = day(start);
  const to = day(end);
  if (from === null || to === null || to < from || from > today || to < today) return null;
  return Math.round((to - from) / DAY) + 1;
}

/** An instance's annual price today: the latest price that has taken effect. */
function instanceAnnualCost(site: HostingIvionSite, today: number): number {
  const prices = site.cost_history
    .map((entry) => ({ from: day(entry.effective_on), cost: Number(entry.annual_cost) }))
    .filter((entry): entry is { from: number; cost: number } => entry.from !== null)
    .sort((a, b) => a.from - b.from);
  const current = prices.filter((entry) => entry.from <= today).at(-1) ?? prices[0];
  return current && Number.isFinite(current.cost) ? current.cost : 0;
}

function instanceRunningToday(site: HostingIvionSite, today: number): boolean {
  const started = day(site.started_on);
  const ended = day(site.ended_on);
  if (started !== null && started > today) return false;
  if (ended !== null) return ended >= today;
  return site.is_active;
}

function platform(): HostingPlatformToday {
  return {
    revenue: 0,
    cost: 0,
    contribution: 0,
    paidTerms: 0,
    complimentaryTerms: 0,
    missingFee: 0,
  };
}

export function hostingToday(
  deals: readonly HostingDealRow[],
  ivionSites: readonly HostingIvionSite[],
  now: Date = new Date(),
): HostingToday {
  const asOf = easternIsoDate(now);
  const today = day(asOf)!;
  const ivion = { ...platform(), instances: 0 };
  const benaco = { ...platform(), tours: 0, missingGrid: 0 };
  const tours = new Map<string, number | null>();

  for (const deal of deals) {
    const ivionPaid = activeTermDays(deal.ivion_hosting_start, deal.ivion_hosting_end, today);
    if (ivionPaid) {
      ivion.paidTerms += 1;
      const amount = fee(deal.ivion_contracted_fee);
      if (amount === null) ivion.missingFee += 1;
      else ivion.revenue += (amount * 365) / ivionPaid;
    } else if (activeTermDays(deal.ivion_comp_start, deal.ivion_comp_end, today)) {
      ivion.complimentaryTerms += 1;
    }

    const benacoPaid = activeTermDays(deal.benaco_hosting_start, deal.benaco_hosting_end, today);
    const benacoComp = activeTermDays(deal.benaco_comp_start, deal.benaco_comp_end, today);
    if (benacoPaid) {
      benaco.paidTerms += 1;
      const amount = fee(deal.benaco_contracted_fee);
      if (amount === null) benaco.missingFee += 1;
      else benaco.revenue += (amount * 365) / benacoPaid;
    } else if (benacoComp) {
      benaco.complimentaryTerms += 1;
    }
    if (benacoPaid || benacoComp) {
      const tour = benacoTourId(deal.benaco_url) ?? `deal:${deal.hubspot_deal_id}`;
      if (!tours.has(tour)) {
        const basis = benacoPanoBasis(deal);
        tours.set(tour, basis.source === "missing" ? null : basis.count);
      }
    }
  }

  for (const site of ivionSites) {
    if (!instanceRunningToday(site, today)) continue;
    ivion.instances += 1;
    ivion.cost += instanceAnnualCost(site, today);
  }

  benaco.tours = tours.size;
  for (const grid of tours.values()) {
    if (grid === null) benaco.missingGrid += 1;
    else benaco.cost += grid * BENACO_VERIFIED_ANNUAL_GRID_RATE;
  }
  if (tours.size) benaco.cost += BENACO_ANNUAL_SUBSCRIPTION;

  ivion.contribution = ivion.revenue - ivion.cost;
  benaco.contribution = benaco.revenue - benaco.cost;
  return {
    asOf,
    ivion,
    benaco,
    total: {
      revenue: ivion.revenue + benaco.revenue,
      cost: ivion.cost + benaco.cost,
      contribution: ivion.contribution + benaco.contribution,
      missingInputs: ivion.missingFee + benaco.missingFee + benaco.missingGrid,
    },
  };
}
