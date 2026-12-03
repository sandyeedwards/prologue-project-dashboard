import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { addWeeks, mondayOf } from "@/lib/all-hands/agenda";
import { listArchive, type ArchiveRow } from "@/lib/all-hands/meeting-data";
import { requireUser } from "@/lib/auth/session";
import { dateLabel, easternIsoDate } from "@/lib/reporting/format";

export const dynamic = "force-dynamic";

/** The week being prepared: on a weekend that is next Monday's (same rule as /all-hands). */
function currentWeek(today: string): string {
  const day = new Date(`${today}T12:00:00Z`).getUTCDay();
  return day === 0 || day === 6 ? addWeeks(mondayOf(today), 1) : mondayOf(today);
}

function monthLabel(weekStart: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(`${weekStart}T12:00:00Z`));
}

function shortDate(value: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
  }).format(value);
}

/** Held, this week, upcoming or not marked held: a word and a shape, never a bare "No". */
function weekStatus(row: ArchiveRow, thisWeek: string) {
  if (row.held && row.heldAt) return { tone: "held", label: `Held · ${shortDate(row.heldAt)}` };
  if (row.weekStart === thisWeek) return { tone: "current", label: "This week" };
  if (row.weekStart > thisWeek) return { tone: "current", label: "Upcoming" };
  return { tone: "unmarked", label: "Not marked held" };
}

export default async function AllHandsArchivePage() {
  const session = await requireUser("/all-hands/archive");
  const rows = await listArchive();
  const thisWeek = currentWeek(easternIsoDate());
  const months = rows.reduce<Array<{ label: string; rows: ArchiveRow[] }>>((groups, row) => {
    const label = monthLabel(row.weekStart);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.rows.push(row);
    else groups.push({ label, rows: [row] });
    return groups;
  }, []);

  return (
    <AppShell user={session.user}>
      <main className="shell all-hands-archive">
        <section className="report-titlebar report-titlebar--executive">
          <div className="report-titlebar__copy">
            <p className="eyebrow">All-Hands · Archive</p>
            <h1>Meeting archive</h1>
            <p>Past weekly All-Hands. Weeks marked held open exactly as they were on the day.</p>
          </div>
          <div className="report-titlebar__actions">
            <Link className="button button--primary" href="/all-hands">
              This week&apos;s agenda
            </Link>
          </div>
        </section>

        <section className="panel panel--single">
          {rows.length ? (
            <div className="table-wrap">
              <table className="data-table all-hands-archive__table">
                <caption className="visually-hidden">Past All-Hands meetings, newest first</caption>
                <thead>
                  <tr>
                    <th scope="col">Week of</th>
                    <th scope="col">Highlights</th>
                    <th scope="col">Host</th>
                    <th scope="col">Status</th>
                    <th scope="col">Edits</th>
                  </tr>
                </thead>
                {months.map((month) => (
                  <tbody key={month.label}>
                    <tr className="all-hands-archive__month">
                      <th colSpan={5} scope="rowgroup">
                        {month.label}
                      </th>
                    </tr>
                    {month.rows.map((row) => {
                      const status = weekStatus(row, thisWeek);
                      const weekText = dateLabel(row.weekStart);
                      return (
                        <tr
                          key={row.weekStart}
                          className={
                            row.weekStart === thisWeek
                              ? "all-hands-archive__row--current"
                              : undefined
                          }
                        >
                          <td>
                            <Link
                              className="all-hands-archive__week"
                              href={`/all-hands?week=${row.weekStart}`}
                            >
                              {weekText}
                            </Link>
                          </td>
                          <td className="all-hands-archive__highlight" title={row.highlight ?? ""}>
                            {row.highlight ?? <span className="all-hands-archive__none">—</span>}
                          </td>
                          <td>{row.host}</td>
                          <td>
                            <span
                              className={`all-hands-archive__status all-hands-archive__status--${status.tone}`}
                            >
                              {status.label}
                            </span>
                          </td>
                          <td>
                            <Link
                              href={`/all-hands/history?week=${row.weekStart}`}
                              aria-label={`Edit history for the week of ${weekText}`}
                            >
                              Edit history
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                ))}
              </table>
            </div>
          ) : (
            <div className="notice">
              <strong>No past meetings yet.</strong> Weeks appear here once someone saves notes or
              marks the meeting held. <Link href="/all-hands">Go to this week&apos;s agenda</Link>
            </div>
          )}
        </section>
      </main>
    </AppShell>
  );
}
