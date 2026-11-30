import { describe, expect, it, vi } from "vitest";
import { mapOutlookEvent, outlookConfig, readOutlookCalendar } from "./outlook";

const people = [
  { personId: "p1", initials: "AEE", email: "aee@example.com" },
  { personId: "p2", initials: "CPS", email: "cps@example.com" },
];
const categories = ["WFH", "PTO", "Office closed", "Holiday", "Travel / Fieldwork", "Other"];

describe("Outlook settings", () => {
  it("is off unless every setting is present", () => {
    expect(outlookConfig({})).toBeNull();
    expect(
      outlookConfig({
        OUTLOOK_TENANT_ID: "t",
        OUTLOOK_CLIENT_ID: "c",
        OUTLOOK_CALENDAR_MAILBOX: "calendar@example.com",
      }),
    ).toBeNull();
    expect(
      outlookConfig({
        OUTLOOK_TENANT_ID: "t",
        OUTLOOK_CLIENT_ID: "c",
        OUTLOOK_CLIENT_SECRET: "s",
        OUTLOOK_CALENDAR_MAILBOX: "calendar@example.com",
      }),
    ).not.toBeNull();
  });

  it("does not call Microsoft at all when not configured", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await expect(
      readOutlookCalendar(null, "2026-11-30", "2026-12-31", categories, people),
    ).resolves.toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

describe("Outlook event mapping", () => {
  it("maps keyword, initials and tentative status; all-day end dates are exclusive", () => {
    const mapped = mapOutlookEvent(
      {
        id: "1",
        subject: "CPS PTO",
        isAllDay: true,
        showAs: "tentative",
        start: { dateTime: "2026-12-02T00:00:00.0000000" },
        end: { dateTime: "2026-12-05T00:00:00.0000000" },
      },
      categories,
      people,
    );
    expect(mapped).toEqual({
      entry: expect.objectContaining({
        category: "PTO",
        people: [{ personId: "p2", label: "CPS" }],
        startDate: "2026-12-02",
        endDate: "2026-12-04",
        status: "TENTATIVE",
        source: "outlook",
      }),
    });
  });

  it("uses Outlook categories and attendees; busy/out of office are confirmed", () => {
    const mapped = mapOutlookEvent(
      {
        id: "2",
        subject: "Home day",
        categories: ["wfh"],
        showAs: "oof",
        start: { dateTime: "2026-12-01T09:00:00" },
        end: { dateTime: "2026-12-01T17:00:00" },
        attendees: [{ emailAddress: { address: "AEE@example.com" } }],
      },
      categories,
      people,
    );
    expect("entry" in mapped && mapped.entry.category).toBe("WFH");
    expect("entry" in mapped && mapped.entry.status).toBe("CONFIRMED");
    expect("entry" in mapped && mapped.entry.people[0].label).toBe("AEE");
  });

  it("sends unclear events to Needs review instead of guessing", () => {
    const noCategory = mapOutlookEvent(
      {
        id: "3",
        subject: "AEE lunch",
        start: { dateTime: "2026-12-01T12:00:00" },
        end: { dateTime: "2026-12-01T13:00:00" },
      },
      categories,
      people,
    );
    expect(noCategory).toEqual({ review: expect.objectContaining({ reason: "Category unclear" }) });
    const noPeople = mapOutlookEvent(
      {
        id: "4",
        subject: "PTO",
        start: { dateTime: "2026-12-01T00:00:00" },
        end: { dateTime: "2026-12-02T00:00:00" },
        isAllDay: true,
      },
      categories,
      people,
    );
    expect(noPeople).toEqual({ review: expect.objectContaining({ reason: "People unclear" }) });
    const closed = mapOutlookEvent(
      {
        id: "5",
        subject: "Office closed",
        start: { dateTime: "2026-12-24T00:00:00" },
        end: { dateTime: "2026-12-26T00:00:00" },
        isAllDay: true,
      },
      categories,
      people,
    );
    expect("entry" in closed && closed.entry.people).toEqual([
      { personId: null, label: "Whole office" },
    ]);
  });
});
