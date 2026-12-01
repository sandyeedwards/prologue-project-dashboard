import { describe, expect, it } from "vitest";

import { hostingPropertiesToFetch, resolveHostingPropertyMap } from "./property-map";

describe("resolveHostingPropertyMap", () => {
  it("matches the current complimentary Benaco end-date label", () => {
    const map = resolveHostingPropertyMap([
      { name: "dealname", label: "Deal Name" },
      {
        name: "complimentary_benaco_hosting_end",
        label: "Complimentary Benaco Hosting End",
      },
    ]);

    expect(map.benacoCompEnd).toBe("complimentary_benaco_hosting_end");
    expect(hostingPropertiesToFetch(map)).toContain("complimentary_benaco_hosting_end");
  });

  it("keeps quarterly IVION detail separate from paid term revenue", () => {
    const map = resolveHostingPropertyMap([
      { name: "ivion_quarterly_fee", label: "Ivion Contracted Fee/quarterly" },
      { name: "ivion_term_fee", label: "Ivion Contracted Term Fee" },
    ]);

    expect(map.ivionContractedFee).toBe("ivion_term_fee");
    expect(map.ivionContractedQuarterlyFee).toBe("ivion_quarterly_fee");
    expect(hostingPropertiesToFetch(map)).toContain("ivion_quarterly_fee");
  });

  it("maps the HubSpot Counted Grid-Pano field", () => {
    const map = resolveHostingPropertyMap([
      { name: "counted_grid_pano", label: "Counted Grid-Pano" },
    ]);

    expect(map.benacoCountedGridPanos).toBe("counted_grid_pano");
    expect(hostingPropertiesToFetch(map)).toContain("counted_grid_pano");
  });

  it("fetches safe hosting detail fields without requesting credentials", () => {
    const map = resolveHostingPropertyMap([
      { name: "site_name", label: "Site Name" },
      { name: "benaco_url", label: "Benaco URL" },
      { name: "hosting_notes", label: "Hosting Notes" },
      { name: "hosting_contact", label: "Hosting Communications Contact" },
      { name: "benaco_password", label: "Benaco Password" },
    ]);
    const properties = hostingPropertiesToFetch(map);

    expect(properties).toEqual(
      expect.arrayContaining(["site_name", "benaco_url", "hosting_notes", "hosting_contact"]),
    );
    expect(properties).not.toContain("benaco_password");
  });

  describe("fee labels renamed in HubSpot on 2026-12-01", () => {
    const renamed = [
      {
        key: "ivionCalculatedQuarterlyFee",
        name: "ivion_calculated_fee_mo",
        label: "IVION Quarterly Fee – Calculated (customer price)",
        oldLabel: "IVION Calculated Fee/quarterly",
      },
      {
        key: "ivionContractedQuarterlyFee",
        name: "ivion_contracted_fee",
        label: "IVION Quarterly Fee – Contracted (customer price)",
        oldLabel: "IVION Contracted Fee/quarterly",
      },
      {
        key: "benacoContractedFee",
        name: "y__benaco_contracted_fee",
        label: "Benaco Term Fee – Contracted (customer price)",
        oldLabel: "Benaco Contracted Fee",
      },
      {
        key: "benacoAnnualFee",
        name: "benaco_calculated_fee",
        label: "Benaco Annual Fee - Calculated (customer price)",
        oldLabel: "Benaco Annual Fee",
      },
      {
        key: "ivionContractedFee",
        name: "ivion_contracted_term_fee",
        label: "IVION Term Fee – Contracted (customer total)",
        oldLabel: "IVION Contracted Term Fee",
      },
      {
        key: "benacoCalculatedCost",
        name: "benaco_cost_calculated",
        label: "Benaco Cost – INTERNAL",
        oldLabel: "Benaco Calculated Cost",
      },
    ] as const;

    it("resolves every fee key from the full set of renamed HubSpot properties", () => {
      const map = resolveHostingPropertyMap(renamed.map(({ name, label }) => ({ name, label })));
      const properties = hostingPropertiesToFetch(map);

      for (const { key, name } of renamed) {
        expect(map[key], key).toBe(name);
        expect(properties).toContain(name);
      }
    });

    it.each(renamed)("resolves $key from its new label", ({ key, label }) => {
      const map = resolveHostingPropertyMap([{ name: "some_other_internal_name", label }]);

      expect(map[key]).toBe("some_other_internal_name");
    });

    it.each(renamed)("resolves $key from its internal name alone", ({ key, name }) => {
      const map = resolveHostingPropertyMap([{ name, label: "Unrecognised label" }]);

      expect(map[key]).toBe(name);
    });

    it.each(renamed)("still resolves $key from its old label", ({ key, oldLabel }) => {
      const map = resolveHostingPropertyMap([{ name: "legacy_internal_name", label: oldLabel }]);

      expect(map[key]).toBe("legacy_internal_name");
    });
  });
});
