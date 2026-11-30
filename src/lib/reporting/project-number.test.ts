import { describe, expect, it } from "vitest";
import { parseProjectNumber, projectDisplayName } from "./project-number";

describe("parseProjectNumber", () => {
  it("preserves a hyphenated leading project number", () => {
    expect(parseProjectNumber("26-120 - Four Seasons Jackson Hole - BDT")).toBe("26-120");
  });

  it("supports a simple numeric project number", () => {
    expect(parseProjectNumber("1024 - Municipal Building")).toBe("1024");
  });

  it("returns null when a project name has no leading number", () => {
    expect(parseProjectNumber("Internal Administration")).toBeNull();
  });
});

describe("projectDisplayName", () => {
  it("does not repeat a number the Teamwork name already starts with", () => {
    expect(projectDisplayName("26-149 - Ritz Carlton Sarasota - G&T", "26-149")).toBe(
      "26-149 - Ritz Carlton Sarasota - G&T",
    );
    expect(projectDisplayName("26-149 Ritz Carlton", "26-149")).toBe("26-149 Ritz Carlton");
  });

  it("prefixes the number when the name does not carry it", () => {
    expect(projectDisplayName("Ritz Carlton Sarasota", "26-149")).toBe(
      "26-149 - Ritz Carlton Sarasota",
    );
    // A longer number that merely starts with the same digits is a different number.
    expect(projectDisplayName("26-1490 - Other", "26-149")).toBe("26-149 - 26-1490 - Other");
  });

  it("returns the name alone without a project number", () => {
    expect(projectDisplayName("Internal Administration", null)).toBe("Internal Administration");
    expect(projectDisplayName("Internal Administration", "")).toBe("Internal Administration");
  });
});
