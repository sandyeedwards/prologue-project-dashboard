import { describe, expect, it } from "vitest";
import { hostingSyncMessage } from "./sync";

describe("hostingSyncMessage", () => {
  it("says the sync completed when there were no warnings", () => {
    expect(hostingSyncMessage({ companyLookupError: null, missingDealIds: [] })).toBe(
      "Hosting synchronization completed.",
    );
  });

  it("names the company lookup failure and its reason", () => {
    expect(
      hostingSyncMessage({
        companyLookupError: "HubSpot request failed 403 Forbidden: missing scopes",
        missingDealIds: [],
      }),
    ).toBe(
      "Hosting synchronization completed, but client companies could not be read from HubSpot, so stored client names were kept (HubSpot request failed 403 Forbidden: missing scopes).",
    );
  });

  it("lists deals that could not be read, up to ten", () => {
    const ids = Array.from({ length: 12 }, (_, index) => String(index + 1));
    expect(hostingSyncMessage({ companyLookupError: null, missingDealIds: ["7"] })).toBe(
      "Hosting synchronization completed, but 1 deal on the hosting list could not be read from HubSpot (7).",
    );
    expect(hostingSyncMessage({ companyLookupError: "x", missingDealIds: ids })).toContain(
      "; and 12 deals on the hosting list could not be read from HubSpot (1, 2, 3, 4, 5, 6, 7, 8, 9, 10 and 2 more).",
    );
  });
});
