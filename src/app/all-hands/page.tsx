import { desc, eq } from "drizzle-orm";
import { AllHandsWorkspace } from "@/components/all-hands-workspace";
import { getDb } from "@/db/client";
import { syncRuns, teamworkConnections } from "@/db/schema";
import { AppShell } from "@/components/app-shell";
import { getMeetingWorkspaceData } from "@/lib/reporting/meeting-workspace-data";
import { meetingProjectGroup } from "@/lib/reporting/mmm-report";
import { projectDisplayName } from "@/lib/reporting/project-number";
import { addWeeks, mondayOf, parseWeek, scheduledHost } from "@/lib/all-hands/agenda";
import { getAgendaNotes } from "@/lib/all-hands/all-hands-data";
import { emailSummary, keyNumbersLine, withoutPeople } from "@/lib/all-hands/meeting";
import { getMeeting, loadAgendaNumbers } from "@/lib/all-hands/meeting-data";
import { hubspotPipelineUrl } from "@/lib/all-hands/settings";
import { getAllHandsSettings, getTeamMembers } from "@/lib/all-hands/settings-data";
import { initialsLookup } from "@/lib/all-hands/calendar-data";
import { roleAllows } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/session";
import { dateLabel, easternIsoDate, reportingTimestamp } from "@/lib/reporting/format";
import { syncFreshness, timeAgo } from "@/lib/reporting/sync-freshness";
import styles from "./all-hands.module.css";
import { ProjectPulse } from "./project-pulse";
import { CalendarSection, Glance, Pipeline, Utilization, WeekAhead, Wins } from "./sections";

export const dynamic = "force-dynamic";
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** On a weekend, the agenda being prepared is next Monday's. */
function defaultWeek(today: string): string {
  const day = new Date(`${today}T00:00:00.000Z`).getUTCDay();
  return day === 0 || day === 6 ? addWeeks(mondayOf(today), 1) : mondayOf(today);
}

/** Numbers older than this are shown as "Out of date" rather than as real figures. */
const OUT_OF_DATE_MS = 24 * 60 * 60 * 1000;

/**
 * When Teamwork last synced, so the room can trust the numbers (or see that it should not).
 * Missing data is said plainly, never shown as zero.
 */
async function teamworkFreshness(now: Date) {
  const db = getDb();
  const [[connection], [latestRun]] = await Promise.all([
    db
      .select({ lastSyncAt: teamworkConnections.lastSyncAt })
      .from(teamworkConnections)
      .where(eq(teamworkConnections.isActive, true))
      .limit(1),
    db
      .select({ status: syncRuns.status })
      .from(syncRuns)
      .orderBy(desc(syncRuns.startedAt))
      .limit(1),
  ]);
  const last = connection?.lastSyncAt ? new Date(connection.lastSyncAt) : null;
  const fresh = syncFreshness(last, latestRun?.status ?? null, now);
  const outOfDate = !last || now.getTime() - last.getTime() > OUT_OF_DATE_MS;
  const text = !last
    ? "Teamwork has not synced yet, so Teamwork numbers are not shown."
    : fresh === "running"
      ? `Teamwork is syncing now · last finished ${timeAgo(last, now)} (${reportingTimestamp(last)})`
      : fresh === "current"
        ? `Teamwork synced ${timeAgo(last, now)} (${reportingTimestamp(last)})`
        : `Teamwork last synced ${timeAgo(last, now)} (${reportingTimestamp(last)}) · numbers may be out of date`;
  return {
    text,
    stale: fresh !== "current" && fresh !== "running",
    outOfDate,
    syncedLabel: last ? reportingTimestamp(last) : "never",
  };
}

/** Text for the printed page footer; quotes and backslashes can't break the CSS string. */
function cssText(value: string): string {
  return value.replace(/[\\"]/g, "").replace(/[\r\n]/g, " ");
}

export default async function AllHandsPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await requireUser("/all-hands");
  const params = await searchParams;
  const requested = typeof params.week === "string" ? parseWeek(params.week) : null;
  const weekStart = requested ?? defaultWeek(easternIsoDate());
  const canSeePeople = roleAllows(session.user.role, "MANAGER");
  const isAdmin = roleAllows(session.user.role, "ADMIN");
  const [settings, team] = await Promise.all([getAllHandsSettings(), getTeamMembers()]);
  // Host initials to full names (from team settings), so the room sees a person, not a code.
  const initialsFor = initialsLookup(team, settings);
  const hostNames: Record<string, string> = {};
  for (const member of team) hostNames[initialsFor(member.id, member.name)] = member.name;

  // Outstanding work is live, so it shows for this week and weeks ahead, not past meetings.
  const showOutstanding = weekStart >= mondayOf(easternIsoDate());
  const [notes, meeting, outstanding] = await Promise.all([
    getAgendaNotes(weekStart),
    getMeeting(weekStart),
    showOutstanding ? getMeetingWorkspaceData() : Promise.resolve(null),
  ]);
  // A held meeting shows its snapshot, not recalculated live numbers.
  const snapshot = meeting?.snapshot ?? null;
  const [live, freshness] = snapshot
    ? [null, null]
    : await Promise.all([loadAgendaNumbers(weekStart, settings), teamworkFreshness(new Date())]);
  const allNumbers = snapshot ? snapshot.numbers : live!.numbers;
  const numbers = canSeePeople ? allNumbers : withoutPeople(allNumbers);
  const placed = numbers.calendar;
  const calendarFilled = Boolean(
    placed && (placed.longRange.length || Object.values(placed.byDay).some((day) => day.length)),
  );
  let teamworkBase: string | null = null;
  try {
    const source = new URL(process.env.TEAMWORK_SITE_URL ?? "");
    if (source.protocol === "https:") teamworkBase = source.origin;
  } catch {
    /* Task links stay plain text until a Teamwork site URL is configured. */
  }

  // Draft project updates for projects that need action: a starting point people edit.
  const SIGNAL_WORDS: Record<string, string> = {
    endPassed: "end date passed",
    loss: "costs exceed the fee",
    hoursOver: "hours over estimate",
  };
  const projectSuggestions = outstanding
    ? outstanding.projects
        .filter(
          (project) =>
            meetingProjectGroup(project, outstanding.reportingIssues?.[project.id]?.length ?? 0) ===
            "action",
        )
        .slice(0, 6)
        .map((project) => {
          const facts = [
            project.overdueTasks ? `${project.overdueTasks} overdue` : null,
            ...project.signals
              .map((signal) => (signal.key ? SIGNAL_WORDS[signal.key] : undefined))
              .filter(Boolean),
          ]
            .filter(Boolean)
            .slice(0, 2);
          const name = projectDisplayName(project.name, project.projectNumber);
          return facts.length ? `${name} – ${facts.join(", ")}` : name;
        })
    : [];

  // Over a day since the last Teamwork sync: sections say so instead of showing old numbers.
  const stale = freshness?.outOfDate ? freshness.syncedLabel : null;
  const weekLabel = `Week of ${dateLabel(weekStart)}`;
  const host = notes.notes.hostOverride.trim() || scheduledHost(weekStart);
  const appUrl = (process.env.APP_BASE_URL ?? "").trim().replace(/\/$/, "");
  const link = `${appUrl}/all-hands?week=${weekStart}`;
  const email = emailSummary({ weekLabel, host, numbers, notes: notes.notes, link });
  const footer = cssText(
    `Prologue All-Hands · ${weekLabel} · printed ${dateLabel(easternIsoDate())} · page `,
  );

  return (
    <AppShell user={session.user}>
      {/* The app prints its own footer with page numbers (browser headers and footers off). */}
      <style>{`@page { size: letter; margin: 12mm 11mm 14mm; @bottom-center { content: "${footer}" counter(page) " of " counter(pages); font-size: 8pt; color: #555; } }`}</style>
      <main className={`shell shell--wide ${styles.page}`}>
        <AllHandsWorkspace
          key={weekStart}
          weekStart={weekStart}
          weekLabel={weekLabel}
          previousWeekHref={`/all-hands?week=${addWeeks(weekStart, -1)}`}
          nextWeekHref={`/all-hands?week=${addWeeks(weekStart, 1)}`}
          thisWeekHref={weekStart === defaultWeek(easternIsoDate()) ? null : "/all-hands"}
          // Finishing the presentation marks this week held, but only for the week under way, so a
          // rehearsal of next week or a look back at an old week never records a meeting.
          autoHold={weekStart === mondayOf(easternIsoDate())}
          settingsHref={isAdmin ? "/admin/all-hands" : null}
          archiveHref="/all-hands/archive"
          historyHref={`/all-hands/history?week=${weekStart}`}
          initialNotes={notes.notes}
          initialVersion={notes.version}
          carriedFrom={notes.carriedFrom}
          lastSavedAt={notes.updatedAt ? notes.updatedAt.toISOString() : null}
          lastSavedBy={notes.updatedBy}
          scheduledHost={scheduledHost(weekStart)}
          nextWeekHost={scheduledHost(addWeeks(weekStart, 1))}
          meeting={{
            held: Boolean(meeting),
            locked: Boolean(meeting?.locked),
            snapshotLabel: snapshot
              ? `Snapshot from ${reportingTimestamp(new Date(snapshot.takenAt))}${meeting?.heldBy ? ` · marked held by ${meeting.heldBy}` : ""}`
              : null,
            canUnlock: isAdmin,
          }}
          keyNumbers={keyNumbersLine(numbers)}
          pipelineOk={numbers.pipeline.ok}
          hostNames={hostNames}
          freshness={freshness ? { text: freshness.text, stale: freshness.stale } : null}
          emailSubject={email.subject}
          emailBody={email.body}
          glance={
            <Glance
              highlights={numbers.highlights}
              utilization={numbers.utilization}
              pipeline={numbers.pipeline}
              outOfDate={freshness?.outOfDate ?? false}
            />
          }
          wins={<Wins highlights={numbers.highlights} pipeline={numbers.pipeline} stale={stale} />}
          weekAhead={
            <WeekAhead
              weekStart={weekStart}
              highlights={numbers.highlights}
              teamworkBase={teamworkBase}
              calendar={placed ? placed.byDay : null}
              readOnly={Boolean(snapshot)}
              stale={stale}
            />
          }
          calendarFilled={calendarFilled}
          calendar={
            <CalendarSection
              weekStart={weekStart}
              calendar={live?.calendar ?? null}
              frozen={Boolean(snapshot)}
              longRange={placed ? placed.longRange : []}
              earlierNotes={{ calendar: notes.notes.calendar, longRange: notes.notes.longRange }}
              isAdmin={isAdmin}
            />
          }
          pipeline={
            <Pipeline
              state={numbers.pipeline}
              boardUrl={hubspotPipelineUrl(process.env.HUBSPOT_PORTAL_ID)}
            />
          }
          utilization={<Utilization data={numbers.utilization} stale={stale} />}
          projectSuggestions={projectSuggestions}
          outstanding={
            outstanding ? (
              // One line per project for the room; the task-level list lives on Company Overview.
              <ProjectPulse
                projects={outstanding.projects}
                reportingIssues={outstanding.reportingIssues}
                fullListHref="/dashboard#meeting"
                stale={stale}
              />
            ) : null
          }
        />
      </main>
    </AppShell>
  );
}
