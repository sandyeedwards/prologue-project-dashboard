import { describe, expect, it } from "vitest";
import type { HostingDealRow, HostingIvionSite } from "./reporting";
import { BENACO_ANNUAL_SUBSCRIPTION, hostingToday } from "./today";

const now = new Date("2026-12-07T15:00:00Z");

function deal(fields: Partial<HostingDealRow>): HostingDealRow {
  return {
    id: fields.hubspot_deal_id ?? "d",
    hubspot_deal_id: "d",
    deal_name: null,
    site_name: null,
    hubspot_url: null,
    ivion_instance: null,
    ivion_hosting_start: null,
    ivion_hosting_end: null,
    ivion_contracted_fee: null,
    ivion_total_panos: null,
    ivion_active_panos: null,
    ivion_comp_start: null,
    ivion_comp_end: null,
    ivion_calculated_quarterly_fee: null,
    ivion_contracted_quarterly_fee: null,
    ivion_date_added: null,
    ivion_date_sent_to_client: null,
    ivion_bundle_archive_date: null,
    benaco_hosting_start: null,
    benaco_hosting_end: null,
    benaco_contracted_fee: null,
    benaco_total_panos: null,
    benaco_counted_grid_panos: null,
    benaco_comp_start: null,
    benaco_comp_end: null,
    benaco_url: null,
    benaco_calculated_cost: null,
    benaco_annual_fee: null,
    hosting_notes: null,
    hosting_communications_contact: null,
    ...fields,
  };
}

function site(fields: Partial<HostingIvionSite>): HostingIvionSite {
  return {
    id: "s",
    label: "P1",
    url: "https://p1",
    started_on: "2024-01-01",
    ended_on: null,
    is_active: true,
    sort_order: 1,
    cost_history: [{ effective_on: "2024-01-01", annual_cost: 12000 }],
    ...fields,
  };
}

describe("hostingToday", () => {
  it("annualises active paid terms and ignores expired and future ones", () => {
    const result = hostingToday(
      [
        // A one-year term (365 days) at $1,200 earns $1,200 a year.
        deal({
          hubspot_deal_id: "a",
          ivion_hosting_start: "2026-06-01",
          ivion_hosting_end: "2027-05-31",
          ivion_contracted_fee: 1200,
        }),
        deal({
          hubspot_deal_id: "old",
          ivion_hosting_start: "2025-01-01",
          ivion_hosting_end: "2025-12-31",
          ivion_contracted_fee: 5000,
        }),
        deal({
          hubspot_deal_id: "later",
          ivion_hosting_start: "2027-01-01",
          ivion_hosting_end: "2027-12-31",
          ivion_contracted_fee: 5000,
        }),
      ],
      [],
      now,
    );
    expect(result.ivion.paidTerms).toBe(1);
    expect(result.ivion.revenue).toBeCloseTo(1200, 0);
  });

  it("uses each running instance's current price, not ended ones", () => {
    const result = hostingToday(
      [],
      [
        site({
          id: "p1",
          cost_history: [
            { effective_on: "2024-01-01", annual_cost: 10000 },
            { effective_on: "2026-01-01", annual_cost: 15000 },
          ],
        }),
        site({ id: "p2", ended_on: "2026-06-30", is_active: false }),
      ],
      now,
    );
    expect(result.ivion.instances).toBe(1);
    expect(result.ivion.cost).toBe(15000);
    expect(result.ivion.contribution).toBe(-15000);
  });

  it("counts a missing fee instead of treating it as $0", () => {
    const result = hostingToday(
      [
        deal({
          ivion_hosting_start: "2026-06-01",
          ivion_hosting_end: "2027-05-31",
          ivion_contracted_fee: null,
        }),
      ],
      [],
      now,
    );
    expect(result.ivion.paidTerms).toBe(1);
    expect(result.ivion.missingFee).toBe(1);
    expect(result.total.missingInputs).toBe(1);
  });

  it("costs each Benaco tour once, plus the subscription; complimentary earns nothing", () => {
    const shared = "https://benaco.com/view/abc12345";
    const result = hostingToday(
      [
        deal({
          hubspot_deal_id: "b1",
          benaco_url: shared,
          benaco_hosting_start: "2026-01-01",
          benaco_hosting_end: "2026-12-31",
          benaco_contracted_fee: 500,
          benaco_counted_grid_panos: 1000,
        }),
        deal({
          hubspot_deal_id: "b2",
          benaco_url: shared,
          benaco_comp_start: "2026-01-01",
          benaco_comp_end: "2026-12-31",
          benaco_counted_grid_panos: 1000,
        }),
      ],
      [],
      now,
    );
    expect(result.benaco.tours).toBe(1);
    expect(result.benaco.paidTerms).toBe(1);
    expect(result.benaco.complimentaryTerms).toBe(1);
    expect(result.benaco.revenue).toBeCloseTo(500, 0);
    expect(result.benaco.cost).toBeCloseTo(1000 * 0.38 + BENACO_ANNUAL_SUBSCRIPTION, 2);
  });
});
