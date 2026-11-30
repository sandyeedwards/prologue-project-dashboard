import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { emptyNotes } from "./agenda";
import {
  emailSummary,
  emptySectionTitles,
  keyNumbersLine,
  reviveSnapshot,
  withoutPeople,
  type AgendaNumbers,
  type MeetingSnapshot,
} from "./meeting";
import { summarizePipelines, summarizeWonDeals } from "./pipeline";

const numbers: AgendaNumbers = {
  highlights: {
    lastWeekStart: "2026-11-23",
    lastWeekEnd: "2026-11-29",
    tasksCompleted: 48,
    finishedByProject: [],
    projectsCompleted: [],
    projectsStarted: [],
    dueThisWeek: [],
    dueThisWeekCount: 15,
    overdueCount: 40,
  },
  utilization: {
    startDate: "2026-11-23",
    endDate: "2026-11-29",
    totalMinutes: 271.1 * 60,
    priorTotalMinutes: 294.7 * 60,
    team: {
      totalMinutes: 200 * 60,
      billableMinutes: 54 * 60,
      expectedMinutes: 240 * 60,
      billablePercent: 27,
      priorBillablePercent: 30,
    },
    targetPercent: null,
    staff: [
      {
        personId: "1",
        name: "A",
        totalMinutes: 60,
        billableMinutes: 30,
        expectedMinutes: 60,
        billablePercent: 50,
        priorBillablePercent: null,
      },
    ],
    otherRoles: [],
  },
  pipeline: {
    ok: true,
    loadedAt: new Date("2026-11-30T14:00:00Z"),
    overview: summarizePipelines(
      [{ id: "1", properties: { pipeline: "s", dealstage: "a", amount: "91800" } }],
      [{ id: "s", label: "Sales", stages: [{ id: "a", label: "Qualified", displayOrder: 1 }] }],
    ),
    wonLastWeek: summarizeWonDeals([]),
  },
  calendar: null,
};

describe("meeting snapshot", () => {
  it("prints the key numbers on one line, leaving out anything missing", () => {
    expect(keyNumbersLine(numbers)).toBe(
      "271.1 h logged (−8%) · 27% billable · 48 tasks finished · 15 due, 40 overdue · $91.8K open pipeline",
    );
    expect(
      keyNumbersLine({
        ...numbers,
        highlights: null,
        utilization: null,
        pipeline: { ok: false, message: "x" },
      }),
    ).toBe("");
  });

  it("round-trips through JSON (as stored) and revives dates", () => {
    const snapshot: MeetingSnapshot = {
      version: 1,
      weekStart: "2026-11-30",
      takenAt: "2026-11-30T15:00:00.000Z",
      host: "KEK",
      nextHost: "CPS",
      numbers,
      notes: emptyNotes(),
    };
    const revived = reviveSnapshot(JSON.parse(JSON.stringify(snapshot)));
    expect(revived?.numbers.pipeline.ok && revived.numbers.pipeline.loadedAt).toEqual(
      new Date("2026-11-30T14:00:00Z"),
    );
    expect(revived?.numbers.highlights?.tasksCompleted).toBe(48);
    expect(reviveSnapshot({ version: 2 })).toBeNull();
    expect(reviveSnapshot(null)).toBeNull();
  });

  it("hides per-person utilization from non-managers, even in a snapshot", () => {
    const hidden = withoutPeople(numbers);
    expect(hidden.utilization?.staff).toBeNull();
    expect(hidden.utilization?.team.billablePercent).toBe(27);
  });

  it("lists empty typed sections for the one-line print summary", () => {
    const notes = { ...emptyNotes(), technology: [{ id: "t", text: "IVION 11" }] };
    expect(emptySectionTitles(notes)).toEqual([
      "Mission Moment",
      "Announcements & requests",
      "Project updates",
      "Special initiatives",
      "Breakout sessions",
    ]);
  });

  it("drafts a short email summary with a link, never sending it", () => {
    const { subject, body } = emailSummary({
      weekLabel: "Week of Nov 30, 2026",
      host: "KEK",
      numbers,
      notes: {
        ...emptyNotes(),
        announcements: Array.from({ length: 40 }, (_, index) => ({
          id: String(index),
          text: `Announcement ${index} `.repeat(8),
        })),
        actionItems: [{ id: "a", text: "Jefferson Hotel – send proposal", done: false }],
      },
      link: "https://example.com/all-hands?week=2026-11-30",
    });
    expect(subject).toBe("Prologue All-Hands – Week of Nov 30, 2026");
    expect(body.length).toBeLessThanOrEqual(1900);
    expect(body).toContain("https://example.com/all-hands?week=2026-11-30");
  });
});

describe("locked weeks", () => {
  it("refuses to save notes for a week marked held, and only admins can unlock", () => {
    const root = path.resolve(__dirname, "../../..");
    const save = readFileSync(path.join(root, "src/app/all-hands/actions.ts"), "utf8");
    expect(save).toMatch(/from all_hands_meetings where week_start/);
    expect(save).toMatch(/if \(lock\[0\]\?\.locked\)/);
    const meeting = readFileSync(path.join(root, "src/app/all-hands/meeting-actions.ts"), "utf8");
    expect(meeting).toMatch(/roleAllows\(session\.user\.role, "ADMIN"\)/);
  });
});
