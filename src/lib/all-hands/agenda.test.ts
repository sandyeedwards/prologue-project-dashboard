import { describe, expect, it } from "vitest";
import {
  addWeeks,
  carryForward,
  easternMidnight,
  emptyNotes,
  hasItems,
  mondayOf,
  NOTHING_THIS_WEEK,
  parseNotes,
  parseWeek,
  scheduledHost,
  textToItems,
} from "./agenda";

describe("all-hands weeks and host rotation", () => {
  it("finds the Monday of any day", () => {
    expect(mondayOf("2026-11-23")).toBe("2026-11-23");
    expect(mondayOf("2026-11-29")).toBe("2026-11-23");
    expect(parseWeek("2026-11-25")).toBe("2026-11-23");
    expect(parseWeek("2026-02-30")).toBeNull();
    expect(parseWeek("nope")).toBeNull();
  });

  it("follows the rotation from the anchor, both directions", () => {
    expect(scheduledHost("2026-11-30")).toBe("KEK");
    expect(scheduledHost("2026-11-23")).toBe("AEE");
    expect(scheduledHost("2026-12-07")).toBe("CPS");
    expect(scheduledHost("2026-12-14")).toBe("RBT");
    expect(scheduledHost("2026-12-21")).toBe("FSR");
    expect(scheduledHost(addWeeks("2026-11-30", -7))).toBe("KEK");
  });
});

describe("all-hands notes", () => {
  it("loads notes saved as free text before the list layout, one item per line", () => {
    const notes = parseNotes({
      missionMoment: "Thank you to the field team\r\n\r\n  Client loved the model  ",
      announcements: "Office closed Friday",
      projectUpdates: "",
      technology: "IVION 11 is out\nRTC360 firmware",
      longRange: "CPS 12/2",
    });
    expect(notes.missionMoment.map((item) => item.text)).toEqual([
      "Thank you to the field team",
      "Client loved the model",
    ]);
    expect(notes.announcements.map((item) => item.text)).toEqual(["Office closed Friday"]);
    expect(notes.projectUpdates).toEqual([]);
    expect(notes.technology).toHaveLength(2);
    expect(notes.longRange).toBe("CPS 12/2");
    expect(textToItems("a\n\nb").map((item) => item.id)).toEqual(["earlier-0", "earlier-1"]);
  });

  it("reads damaged or partial notes as blank sections", () => {
    const notes = parseNotes({ missionMoment: 42, longRange: "CPS 12/2", actionItems: "x" });
    expect(notes.missionMoment).toEqual([]);
    expect(notes.longRange).toBe("CPS 12/2");
    expect(notes.actionItems).toEqual([]);
    expect(parseNotes(null)).toEqual(emptyNotes());
  });

  it("knows when a list section has something in it", () => {
    expect(hasItems([])).toBe(false);
    expect(hasItems([{ text: "  " }])).toBe(false);
    expect(hasItems([{ text: "x" }])).toBe(true);
  });

  it("carries ongoing items marked 'from last week', not week-specific ones", () => {
    const next = carryForward(
      {
        ...emptyNotes(),
        missionMoment: [{ id: "m", text: "Story" }],
        calendar: "Tue AEE WFH",
        hostOverride: "AEE",
        longRange: "RBT 12/10",
        technology: [
          { id: "t1", text: "IVION release" },
          { id: "t2", text: "older", fromWeek: "2026-11-16" },
          { id: "t3", text: " " },
        ],
        actionItems: [
          { id: "a", text: "Virginia Housing HQ follow-up", done: false },
          { id: "b", text: "Jefferson Hotel", done: true },
          { id: "c", text: "  ", done: false },
        ],
      },
      "2026-11-23",
    );
    expect(next.missionMoment).toEqual([]);
    expect(next.calendar).toBe("");
    expect(next.hostOverride).toBe("");
    expect(next.longRange).toBe("RBT 12/10");
    expect(next.technology).toEqual([
      { id: "t1", text: "IVION release", fromWeek: "2026-11-23" },
      { id: "t2", text: "older", fromWeek: "2026-11-16" },
    ]);
    expect(next.actionItems).toEqual([
      { id: "a", text: "Virginia Housing HQ follow-up", done: false, fromWeek: "2026-11-23" },
    ]);
  });
  it("does not carry a section marked Nothing this week", () => {
    const next = carryForward(
      { ...emptyNotes(), breakouts: [{ id: "n", text: NOTHING_THIS_WEEK }] },
      "2026-11-23",
    );
    expect(next.breakouts).toEqual([]);
  });
});

describe("easternMidnight", () => {
  it("is 05:00 UTC in winter and 04:00 UTC in summer", () => {
    expect(easternMidnight("2026-11-23").toISOString()).toBe("2026-11-23T05:00:00.000Z");
    expect(easternMidnight("2026-07-06").toISOString()).toBe("2026-07-06T04:00:00.000Z");
  });
});
