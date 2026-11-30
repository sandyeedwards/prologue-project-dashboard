import { describe, expect, it } from "vitest";
import { closeDateValue, summarizePipelines, summarizeWonDeals } from "./pipeline";
import { hubspotPipelineUrl, parseAllHandsSettings, stageCountsAsOpen } from "./settings";

const pipelines = [
  {
    id: "sales",
    label: "Sales",
    stages: [
      { id: "qualified", label: "Qualified", displayOrder: 1 },
      { id: "proposal", label: "Proposal sent", displayOrder: 2 },
    ],
  },
  {
    id: "hosting",
    label: "Hosting",
    stages: [
      { id: "active", label: "Hosting - Active", displayOrder: 1 },
      { id: "terminated", label: "Hosting – Terminated", displayOrder: 2 },
    ],
  },
];
const deal = (id: string, pipeline: string, props: Record<string, unknown>) => ({
  id,
  properties: { pipeline, ...props },
});
const deals = [
  deal("1", "sales", { dealname: "Jefferson Hotel", dealstage: "proposal", amount: "12000" }),
  deal("2", "sales", { dealname: "Virginia Housing HQ", dealstage: "qualified", amount: "" }),
  deal("3", "sales", { dealname: "St. Christophers", dealstage: "qualified", amount: "5000" }),
  deal("4", "hosting", { dealname: "Old site", dealstage: "terminated", amount: "1000" }),
  deal("5", "hosting", { dealname: "Old site 2", dealstage: "terminated", amount: "1500" }),
  deal("6", "hosting", { dealname: "Live site", dealstage: "active", amount: "800" }),
];

describe("pipeline summary", () => {
  it("keeps HubSpot plain close dates on their day and Eastern-dates timestamps", () => {
    expect(closeDateValue("2026-12-01T00:00:00.000Z")).toBe("2026-12-01");
    expect(closeDateValue("2026-12-01T03:30:00.000Z")).toBe("2026-11-30");
    expect(closeDateValue("")).toBeNull();
  });

  it("totals stages in order and never counts a missing amount as $0", () => {
    const { pipelines: rows } = summarizePipelines(deals, pipelines);
    const sales = rows.find((row) => row.id === "sales")!;
    expect(sales.openCount).toBe(3);
    expect(sales.amount).toBe(17000);
    expect(sales.unpriced).toBe(1);
    expect(sales.stages.map((stage) => [stage.label, stage.count, stage.unpriced])).toEqual([
      ["Qualified", 2, 1],
      ["Proposal sent", 1, 0],
    ]);
  });

  it("leaves Hosting - Terminated out of open pipeline by default and says so", () => {
    const settings = parseAllHandsSettings({});
    const overview = summarizePipelines(deals, pipelines, (stage) =>
      stageCountsAsOpen(stage, settings),
    );
    const hosting = overview.pipelines.find((row) => row.id === "hosting")!;
    expect(hosting.openCount).toBe(1);
    expect(hosting.amount).toBe(800);
    expect(overview.excluded).toEqual([
      { pipeline: "Hosting", stage: "Hosting – Terminated", count: 2, amount: 2500 },
    ]);
    const total = overview.pipelines.reduce((sum, row) => sum + row.amount, 0);
    expect(total).toBe(17800);
  });

  it("uses the admin's saved stage choice once there is one", () => {
    const settings = parseAllHandsSettings({ excludedStageIds: ["qualified"] });
    expect(stageCountsAsOpen({ id: "terminated", label: "Hosting - Terminated" }, settings)).toBe(
      true,
    );
    expect(stageCountsAsOpen({ id: "qualified", label: "Qualified" }, settings)).toBe(false);
  });

  it("builds the Go to pipeline link from the portal id, never a guess", () => {
    expect(hubspotPipelineUrl("12345678")).toBe(
      "https://app.hubspot.com/contacts/12345678/objects/0-3/views/all/board",
    );
    expect(hubspotPipelineUrl(undefined)).toBeNull();
    expect(hubspotPipelineUrl("abc")).toBeNull();
  });
});

describe("won deals", () => {
  it("sorts biggest first and keeps a missing amount missing", () => {
    const won = summarizeWonDeals([
      { id: "a", properties: { dealname: "Small", amount: "500" } },
      { id: "b", properties: { dealname: "No amount", amount: "" } },
      { id: "c", properties: { dealname: "Big", amount: "20000" } },
    ]);
    expect(won.deals.map((row) => row.name)).toEqual(["Big", "Small", "No amount"]);
    expect(won.amount).toBe(20500);
    expect(won.unpriced).toBe(1);
  });
});
