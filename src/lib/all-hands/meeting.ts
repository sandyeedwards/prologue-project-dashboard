import { hasItems, LIST_SECTIONS, type AllHandsNotes } from "./agenda";
import type { PipelineState, UtilizationSnapshot, WeekHighlights } from "./all-hands-data";
import type { PlacedCalendar } from "./calendar";

/** The numbers an agenda shows: live, or frozen in a snapshot once the meeting is held. */
export type AgendaNumbers = {
  highlights: WeekHighlights | null;
  utilization: UtilizationSnapshot | null;
  pipeline: PipelineState;
  calendar: PlacedCalendar | null;
};

export type MeetingSnapshot = {
  version: 1;
  weekStart: string;
  /** When the meeting was marked held (ISO timestamp). */
  takenAt: string;
  host: string;
  nextHost: string;
  numbers: AgendaNumbers;
  notes: AllHandsNotes;
};

/** Snapshots are stored as JSON; dates inside come back as strings and are revived here. */
export function reviveSnapshot(value: unknown): MeetingSnapshot | null {
  if (typeof value !== "object" || value === null) return null;
  const snapshot = value as MeetingSnapshot;
  if (snapshot.version !== 1 || !snapshot.numbers || !snapshot.notes) return null;
  const pipeline = snapshot.numbers.pipeline;
  if (pipeline && pipeline.ok) {
    snapshot.numbers.pipeline = { ...pipeline, loadedAt: new Date(pipeline.loadedAt) };
  }
  return snapshot;
}

/** Non-managers never see per-person utilization, even in a snapshot. */
export function withoutPeople(numbers: AgendaNumbers): AgendaNumbers {
  if (!numbers.utilization) return numbers;
  return { ...numbers, utilization: { ...numbers.utilization, staff: null, otherRoles: null } };
}

function hours(minutes: number): string {
  return `${(minutes / 60).toLocaleString("en-US", { maximumFractionDigits: 1 })} h`;
}

function money(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: Math.abs(value) >= 10_000 ? "compact" : "standard",
    maximumFractionDigits: Math.abs(value) >= 10_000 ? 1 : 0,
  }).format(value);
}

/**
 * The key numbers on one line, for the printed header and the email summary, e.g.
 * "271.1 h logged (−8%) · 27% billable · 48 tasks finished · 15 due, 40 overdue · $91.8K open
 * pipeline". Missing figures are left out, never shown as 0.
 */
export function keyNumbersLine(numbers: AgendaNumbers): string {
  const parts: string[] = [];
  const util = numbers.utilization;
  if (util) {
    const change =
      util.priorTotalMinutes && util.priorTotalMinutes > 0
        ? ((util.totalMinutes - util.priorTotalMinutes) / util.priorTotalMinutes) * 100
        : null;
    parts.push(
      `${hours(util.totalMinutes)} logged${
        change === null ? "" : ` (${change >= 0 ? "+" : "−"}${Math.abs(change).toFixed(0)}%)`
      }`,
    );
    if (util.team.billablePercent !== null)
      parts.push(`${util.team.billablePercent.toFixed(0)}% billable`);
  }
  const highlights = numbers.highlights;
  if (highlights) {
    parts.push(`${highlights.tasksCompleted} tasks finished`);
    parts.push(`${highlights.dueThisWeekCount} due, ${highlights.overdueCount} overdue`);
  }
  if (numbers.pipeline.ok) {
    const amount = numbers.pipeline.overview.pipelines.reduce((sum, row) => sum + row.amount, 0);
    parts.push(`${money(amount)} open pipeline`);
  }
  return parts.join(" · ");
}

/** Typed sections with nothing in them, so print can list them on one line at the end. */
export function emptySectionTitles(notes: AllHandsNotes): string[] {
  return LIST_SECTIONS.filter((section) => !hasItems(notes[section.key])).map(
    (section) => section.title,
  );
}

/** Plain-text summary for the "Email summary to team" draft (kept short for mail links). */
export function emailSummary(input: {
  weekLabel: string;
  host: string;
  numbers: AgendaNumbers;
  notes: AllHandsNotes;
  link: string;
}): { subject: string; body: string } {
  const lines = [`${input.weekLabel} · hosted by ${input.host}`, keyNumbersLine(input.numbers), ""];
  for (const section of LIST_SECTIONS) {
    const items = input.notes[section.key].filter((item) => item.text.trim());
    if (!items.length) continue;
    lines.push(`${section.title}:`);
    for (const item of items.slice(0, 6)) lines.push(`- ${item.text.trim()}`);
    lines.push("");
  }
  const open = input.notes.actionItems.filter((item) => !item.done && item.text.trim());
  if (open.length) {
    lines.push("Pipeline action items:");
    for (const item of open.slice(0, 8)) lines.push(`- ${item.text.trim()}`);
    lines.push("");
  }
  lines.push(`Full agenda: ${input.link}`);
  let body = lines.join("\n");
  if (body.length > 1800) body = `${body.slice(0, 1750)}…\n\nFull agenda: ${input.link}`;
  return { subject: `Prologue All-Hands – ${input.weekLabel}`, body };
}
