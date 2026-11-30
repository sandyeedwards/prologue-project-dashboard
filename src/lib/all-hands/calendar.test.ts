import { describe, expect, it } from "vitest";
import {
  calendarEntryInputSchema,
  dateRangeLabel,
  entryLabel,
  placeCalendarEntries,
  ptoEntriesFromPayroll,
  type CalendarEntry,
} from "./calendar";

const entry = (fields: Partial<CalendarEntry>): CalendarEntry => ({
  id: "e",
  category: "WFH",
  people: [{ personId: "1", label: "AEE" }],
  startDate: "2026-12-01",
  endDate: "2026-12-01",
  halfDay: null,
  status: "CONFIRMED",
  note: null,
  source: "manual",
  ...fields,
});

describe("calendar placement", () => {
  const week = "2026-11-30";

  it("puts entries touching the week into each day they cover, later ones in Long range", () => {
    const placed = placeCalendarEntries(
      [
        entry({ id: "tue", startDate: "2026-12-01", endDate: "2026-12-01" }),
        entry({ id: "span", category: "PTO", startDate: "2026-11-27", endDate: "2026-12-02" }),
        entry({ id: "later", category: "PTO", startDate: "2026-12-02", endDate: "2026-12-04" }),
        entry({ id: "next", startDate: "2026-12-10", endDate: "2026-12-11" }),
      ],
      week,
    );
    expect(placed.byDay["2026-11-30"].map((row) => row.id)).toEqual(["span"]);
    expect(placed.byDay["2026-12-01"].map((row) => row.id)).toEqual(["span", "tue"]);
    expect(placed.byDay["2026-12-02"].map((row) => row.id)).toEqual(["span", "later"]);
    expect(placed.byDay["2026-12-04"].map((row) => row.id)).toEqual(["later"]);
    expect(placed.longRange.map((row) => row.id)).toEqual(["next"]);
  });

  it("hides entries once their end date has passed (no copy-forward needed)", () => {
    const placed = placeCalendarEntries(
      [entry({ id: "old", startDate: "2026-11-20", endDate: "2026-11-27" })],
      week,
    );
    expect(Object.values(placed.byDay).flat()).toEqual([]);
    expect(placed.longRange).toEqual([]);
  });

  it("labels entries in words: people, category, dates, half day, tentative", () => {
    expect(entryLabel(entry({}))).toBe("AEE · WFH");
    expect(
      entryLabel(
        entry({
          category: "PTO",
          people: [{ personId: "2", label: "CPS" }],
          startDate: "2026-12-02",
          endDate: "2026-12-04",
          status: "TENTATIVE",
        }),
        true,
      ),
    ).toBe("CPS · PTO · Dec 2–4 (tentative)");
    expect(entryLabel(entry({ halfDay: "PM" }))).toBe("AEE · WFH (PM)");
    expect(dateRangeLabel("2026-11-30", "2026-12-02")).toBe("Nov 30 – Dec 2");
  });

  it("validates quick-add entries", () => {
    const base = {
      category: "WFH",
      people: ["Whole office"],
      startDate: "2026-12-01",
      endDate: "2026-12-01",
      status: "CONFIRMED",
    };
    expect(calendarEntryInputSchema.safeParse(base).success).toBe(true);
    expect(calendarEntryInputSchema.safeParse({ ...base, people: [] }).success).toBe(false);
    expect(calendarEntryInputSchema.safeParse({ ...base, endDate: "2026-11-30" }).success).toBe(
      false,
    );
    expect(
      calendarEntryInputSchema.safeParse({ ...base, endDate: "2026-12-02", halfDay: "AM" }).success,
    ).toBe(false);
  });
});

describe("PTO from Time & Payroll", () => {
  it("joins consecutive work days (across a weekend) and marks short days", () => {
    const entries = ptoEntriesFromPayroll(
      [
        { personId: "p1", name: "Ann Example", date: "2026-12-04", minutes: 480 },
        { personId: "p1", name: "Ann Example", date: "2026-12-07", minutes: 480 },
        { personId: "p1", name: "Ann Example", date: "2026-12-09", minutes: 240 },
        { personId: "p1", name: "Ann Example", date: "2026-12-09", minutes: 0 },
      ],
      () => "AE",
    );
    expect(entries.map((row) => [row.startDate, row.endDate, row.note])).toEqual([
      ["2026-12-04", "2026-12-07", "From Time & Payroll"],
      ["2026-12-09", "2026-12-09", "Half day · from Time & Payroll"],
    ]);
    expect(entries.every((row) => row.source === "payroll" && row.category === "PTO")).toBe(true);
  });
});
