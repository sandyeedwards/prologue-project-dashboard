import { describe, expect, it } from "vitest";
import { lastScheduledSync, nextScheduledSync, syncFreshness, timeAgo } from "./sync-freshness";

// 2026-12-03 is in Eastern Standard Time (UTC-5): 7 AM = 12:00Z, 4 PM = 21:00Z.
const at = (iso: string) => new Date(iso);

describe("scheduled syncs", () => {
  it("finds the last and next 7 AM / 4 PM Eastern runs", () => {
    const now = at("2026-12-03T15:00:00Z"); // 10 AM Eastern
    expect(lastScheduledSync(now).toISOString()).toBe("2026-12-03T12:00:00.000Z");
    expect(nextScheduledSync(now).toISOString()).toBe("2026-12-03T21:00:00.000Z");
  });

  it("handles daylight saving time", () => {
    const now = at("2026-07-15T15:00:00Z"); // 11 AM EDT
    expect(lastScheduledSync(now).toISOString()).toBe("2026-07-15T11:00:00.000Z");
  });
});

describe("syncFreshness", () => {
  const now = at("2026-12-03T15:00:00Z"); // 10 AM Eastern, 7 AM run long finished

  it("is current when the latest scheduled run succeeded", () => {
    expect(syncFreshness(at("2026-12-03T12:20:00Z"), "SUCCEEDED", now)).toBe("current");
  });

  it("is stale once a scheduled run has been missed", () => {
    expect(syncFreshness(at("2026-08-26T13:27:00Z"), "SUCCEEDED", now)).toBe("stale");
    expect(syncFreshness(at("2026-12-02T21:20:00Z"), "SUCCEEDED", now)).toBe("stale");
  });

  it("gives a scheduled run time to finish", () => {
    const justAfter = at("2026-12-03T12:30:00Z"); // 7:30 AM, the 7 AM run may still be going
    expect(syncFreshness(at("2026-12-02T21:20:00Z"), "SUCCEEDED", justAfter)).toBe("current");
  });

  it("reports never, failed and running", () => {
    expect(syncFreshness(null, null, now)).toBe("never");
    expect(syncFreshness(at("2026-12-03T12:20:00Z"), "FAILED", now)).toBe("failed");
    expect(syncFreshness(at("2026-12-03T12:20:00Z"), "RUNNING", now)).toBe("running");
  });
});

describe("timeAgo", () => {
  it("reads in minutes, hours or days", () => {
    const now = at("2026-12-03T15:00:00Z");
    expect(timeAgo(at("2026-12-03T14:59:30Z"), now)).toBe("just now");
    expect(timeAgo(at("2026-12-03T14:20:00Z"), now)).toBe("40 minutes ago");
    expect(timeAgo(at("2026-12-03T12:00:00Z"), now)).toBe("3 hours ago");
    expect(timeAgo(at("2026-08-26T13:27:00Z"), now)).toBe("99 days ago");
  });
});
