import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { shortPeriodLabel } from "./hosting-financial-chart";

describe("hosting chart labels", () => {
  it("shows month periods as words on the axis", () => {
    expect(shortPeriodLabel("2025-01")).toBe("Jan 2025");
    expect(shortPeriodLabel("2026-11")).toBe("Nov 2026");
    expect(shortPeriodLabel("2025 Q3")).toBe("2025 Q3");
  });

  it("uses no SVG <title>, so the browser never stacks a second tooltip on ours", () => {
    const source = readFileSync(path.join(__dirname, "hosting-financial-chart.tsx"), "utf8");
    expect(source).not.toMatch(/<title[\s>]/);
  });
});
