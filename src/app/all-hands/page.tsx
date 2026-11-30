import { AllHandsWorkspace } from "@/components/all-hands-workspace";
import { AppShell } from "@/components/app-shell";
import { addWeeks, mondayOf, parseWeek, scheduledHost } from "@/lib/all-hands/agenda";
import {
  getAgendaNotes,
  getLastWeekUtilization,
  getPipelineState,
  getWeekHighlights,
} from "@/lib/all-hands/all-hands-data";
import { placeCalendarEntries } from "@/lib/all-hands/calendar";
import { getCalendar } from "@/lib/all-hands/calendar-data";
import { hubspotPipelineUrl } from "@/lib/all-hands/settings";
import { getAllHandsSettings } from "@/lib/all-hands/settings-data";
import { roleAllows } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/session";
import { dateLabel, easternIsoDate } from "@/lib/reporting/format";
import styles from "./all-hands.module.css";
import { CalendarSection, Glance, Pipeline, Utilization, WeekAhead, Wins } from "./sections";

export const dynamic = "force-dynamic";
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** On a weekend, the agenda being prepared is next Monday's. */
function defaultWeek(today: string): string {
  const day = new Date(`${today}T00:00:00.000Z`).getUTCDay();
  return day === 0 || day === 6 ? addWeeks(mondayOf(today), 1) : mondayOf(today);
}

async function settle<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch (error) {
    console.error("[all-hands]", error);
    return null;
  }
}

export default async function AllHandsPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await requireUser("/all-hands");
  const params = await searchParams;
  const requested = typeof params.week === "string" ? parseWeek(params.week) : null;
  const weekStart = requested ?? defaultWeek(easternIsoDate());
  const canSeePeople = roleAllows(session.user.role, "MANAGER");
  const isAdmin = roleAllows(session.user.role, "ADMIN");
  const settings = await getAllHandsSettings();

  const [notes, pipeline, utilization, highlights, calendar] = await Promise.all([
    getAgendaNotes(weekStart),
    getPipelineState(weekStart, settings),
    settle(getLastWeekUtilization(weekStart, canSeePeople, settings)),
    settle(getWeekHighlights(weekStart)),
    settle(getCalendar(weekStart, settings)),
  ]);
  const placed = calendar ? placeCalendarEntries(calendar.entries, weekStart) : null;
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

  return (
    <AppShell user={session.user}>
      <main className={`shell shell--wide ${styles.page}`}>
        <AllHandsWorkspace
          key={weekStart}
          weekStart={weekStart}
          weekLabel={`Week of ${dateLabel(weekStart)}`}
          previousWeekHref={`/all-hands?week=${addWeeks(weekStart, -1)}`}
          nextWeekHref={`/all-hands?week=${addWeeks(weekStart, 1)}`}
          settingsHref={isAdmin ? "/admin/all-hands" : null}
          initialNotes={notes.notes}
          initialVersion={notes.version}
          carriedFrom={notes.carriedFrom}
          lastSavedAt={notes.updatedAt ? notes.updatedAt.toISOString() : null}
          lastSavedBy={notes.updatedBy}
          scheduledHost={scheduledHost(weekStart)}
          nextWeekHost={scheduledHost(addWeeks(weekStart, 1))}
          glance={<Glance highlights={highlights} utilization={utilization} pipeline={pipeline} />}
          wins={<Wins highlights={highlights} pipeline={pipeline} />}
          weekAhead={
            <WeekAhead
              weekStart={weekStart}
              highlights={highlights}
              teamworkBase={teamworkBase}
              calendar={placed ? placed.byDay : null}
            />
          }
          calendarFilled={calendarFilled}
          calendar={
            <CalendarSection
              weekStart={weekStart}
              calendar={calendar}
              longRange={placed ? placed.longRange : []}
              earlierNotes={{ calendar: notes.notes.calendar, longRange: notes.notes.longRange }}
              isAdmin={isAdmin}
            />
          }
          pipeline={
            <Pipeline
              state={pipeline}
              boardUrl={hubspotPipelineUrl(process.env.HUBSPOT_PORTAL_ID)}
            />
          }
          utilization={<Utilization data={utilization} />}
        />
      </main>
    </AppShell>
  );
}
