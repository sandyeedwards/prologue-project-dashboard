import { describe, expect, it } from "vitest";
import { spreadEndLabels } from "./end-labels";

describe("spreadEndLabels", () => {
  it("keeps labels that already have room where they are", () => {
    const result = spreadEndLabels(
      [
        { key: "a", y: 100 },
        { key: "b", y: 40 },
      ],
      { gap: 16, top: 0, bottom: 400 },
    );
    expect(result).toEqual([
      { key: "b", y: 40 },
      { key: "a", y: 100 },
    ]);
  });

  it("pushes crowded labels apart by at least the gap", () => {
    const result = spreadEndLabels(
      [
        { key: "a", y: 200 },
        { key: "b", y: 202 },
        { key: "c", y: 205 },
      ],
      { gap: 16, top: 0, bottom: 400 },
    );
    expect(result.map((label) => label.y)).toEqual([200, 216, 232]);
  });

  it("shifts the stack back inside the plot when it runs off the bottom", () => {
    const result = spreadEndLabels(
      [
        { key: "a", y: 395 },
        { key: "b", y: 398 },
      ],
      { gap: 16, top: 0, bottom: 400 },
    );
    expect(result.map((label) => label.y)).toEqual([384, 400]);
  });
});
