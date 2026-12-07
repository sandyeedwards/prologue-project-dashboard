import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Source-level checks for the MMM page: what it must no longer show or link to.
const root = path.resolve(__dirname, "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
const workspace = read("components/meeting-workspace.tsx");
const css = read("app/mmm/mmm.module.css");
const page = read("app/mmm/page.tsx");

describe("MMM page source", () => {
  it("sends old /mmm links to All-Hands, where Outstanding work now lives", () => {
    expect(page).toContain('redirect("/all-hands#section-projects")');
    expect(workspace).not.toContain("/all-hands");
  });

  it("has no coloured status classes on rows, cells or badges", () => {
    for (const pattern of [
      "data-tone",
      "statusBadge",
      "styles.positive",
      "styles.negative",
      "styles.warning",
      "styles.legend",
      "projectTone",
      "PortfolioFinancialComposition",
      "data-status",
    ]) {
      expect(workspace).not.toContain(pattern);
    }
    for (const pattern of [
      "[data-tone",
      "[data-status",
      ".statusBadge",
      ".legend",
      ".positive",
      ".negative",
      ".warning",
      "inset 4px",
    ]) {
      expect(css).not.toContain(pattern);
    }
  });

  it("drops the removed Action needed lines and the duplicate task-review summary row", () => {
    expect(workspace).not.toContain("Estimate Hours&rdquo; but no estimate entered");
    expect(workspace).not.toContain("reviewShortcuts");
    expect(workspace).not.toContain("need an estimate");
    // One row of filter buttons with counts, drawn by a single component.
    expect(workspace.match(/<TaskFilterButtons/g)).toHaveLength(1);
    expect(workspace).toContain("actionBoxSignals(");
  });

  it("collapses only from the project header, with no separate Close button", () => {
    expect(workspace).not.toMatch(/Close \{project\.projectNumber/);
    expect(workspace).not.toContain("Project breakdown");
    expect(workspace).toContain("Expand all");
    expect(workspace).toContain("Collapse all");
  });

  it("wraps every browser-storage access in try/catch", () => {
    const uses = workspace.split("localStorage").length - 1;
    expect(uses).toBe(2);
    for (const fn of ["function readOpenState", "function writeOpenState"]) {
      const body = workspace.slice(workspace.indexOf(fn), workspace.indexOf(fn) + 400);
      expect(body).toContain("try {");
    }
  });
});

describe("primary navigation", () => {
  const navigation = read("components/primary-navigation.tsx");
  it("lists Company Overview for active projects and All-Hands as the Monday meeting", () => {
    expect(navigation).toContain(
      '{ href: "/dashboard", label: "Company Overview", shortLabel: "Active projects" }',
    );
    expect(navigation).not.toContain('href: "/mmm"');
    expect(navigation).toContain(
      '{ href: "/all-hands", label: "All-Hands", shortLabel: "Monday meeting" }',
    );
  });
});
