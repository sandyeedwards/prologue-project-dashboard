import { describe, expect, it } from "vitest";
import { emptyNotes } from "./agenda";
import { diffNotes } from "./history-diff";

function notes(overrides: Partial<ReturnType<typeof emptyNotes>>) {
  return { ...emptyNotes(), ...overrides };
}

describe("diffNotes", () => {
  it("marks nothing as added for the oldest save", () => {
    const diff = diffNotes(notes({ announcements: [{ id: "a", text: "Office closed" }] }), null);
    expect(diff.compared).toBe(false);
    expect(diff.added).toBe(0);
    expect(diff.sections.find((s) => s.key === "announcements")?.items[0].change).toBe("unchanged");
  });

  it("finds added and removed items by text", () => {
    const previous = notes({
      announcements: [
        { id: "a", text: "Office closed Friday" },
        { id: "b", text: "Parking lot repaving" },
      ],
    });
    const current = notes({
      announcements: [
        { id: "a", text: "Office closed Friday " },
        { id: "c", text: "New coffee machine" },
      ],
    });
    const diff = diffNotes(current, previous);
    const section = diff.sections.find((s) => s.key === "announcements");
    expect(section?.items.map((item) => item.change)).toEqual(["unchanged", "added"]);
    expect(section?.removed).toEqual(["Parking lot repaving"]);
    expect(diff.added).toBe(1);
    expect(diff.removed).toBe(1);
  });

  it("notes completed action items and free-text changes", () => {
    const previous = notes({
      actionItems: [{ id: "x", text: "Call Ritz", done: false }],
      calendar: "KEK WFH Tue",
    });
    const current = notes({
      actionItems: [{ id: "x", text: "Call Ritz", done: true }],
      calendar: "KEK WFH Wed",
    });
    const diff = diffNotes(current, previous);
    expect(diff.actionItems.items[0].change).toBe("completed");
    expect(diff.calendarChanged).toBe(true);
    expect(diff.longRangeChanged).toBe(false);
  });
});
