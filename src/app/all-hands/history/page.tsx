import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { currentAgendaWeek, parseWeek } from "@/lib/all-hands/agenda";
import { diffNotes } from "@/lib/all-hands/history-diff";
import { getMeeting, listNotesHistory } from "@/lib/all-hands/meeting-data";
import { requireUser } from "@/lib/auth/session";
import { dateLabel, easternIsoDate, reportingTimestamp } from "@/lib/reporting/format";

export const dynamic = "force-dynamic";

function shortTimestamp(value: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(value);
}

function shortDate(value: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
  }).format(value);
}

export default async function AllHandsHistoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser("/all-hands/history");
  const params = await searchParams;
  const weekStart = parseWeek(params.week);
  const [versions, meeting] = weekStart
    ? await Promise.all([listNotesHistory(weekStart), getMeeting(weekStart)])
    : [[], null];
  const requested = params.v ? versions.find((version) => version.id === params.v) : undefined;
  const selected = requested ?? versions[0] ?? null;
  const selectedIndex = selected ? versions.indexOf(selected) : -1;
  // Saves are newest first, so the one before the selected save is the next in the list.
  const previous = selectedIndex >= 0 ? (versions[selectedIndex + 1] ?? null) : null;
  const diff = selected ? diffNotes(selected.notes, previous?.notes ?? null) : null;
  const heldAt = meeting?.heldAt ?? null;
  const weekText = weekStart ? dateLabel(weekStart) : null;
  const thisWeek = currentAgendaWeek(easternIsoDate());
  // The same status words as the archive: held, this week / upcoming, or not marked held.
  const status = heldAt
    ? { tone: "held", label: `Held · ${shortDate(heldAt)}` }
    : weekStart && weekStart >= thisWeek
      ? { tone: "current", label: weekStart === thisWeek ? "This week" : "Upcoming" }
      : { tone: "unmarked", label: "Not marked held" };

  return (
    <AppShell user={session.user}>
      <main className="shell shell--wide all-hands-history">
        <section className="report-titlebar report-titlebar--executive">
          <div className="report-titlebar__copy">
            <p className="eyebrow">All-Hands · Edit history</p>
            <h1>{weekText ? `Week of ${weekText}` : "Edit history"}</h1>
            <p>
              {weekStart
                ? "Each save is one person's editing session, newest first. Read-only."
                : "Choose a week to see who changed its notes and when."}
            </p>
            {weekStart ? (
              <span
                className={`all-hands-archive__status all-hands-archive__status--${status.tone}`}
              >
                {status.label}
              </span>
            ) : null}
          </div>
          <div className="report-titlebar__actions">
            {weekStart ? (
              <Link className="button button--primary" href={`/all-hands?week=${weekStart}`}>
                Open this week&apos;s agenda
              </Link>
            ) : null}
            <Link className="button button--secondary" href="/all-hands/archive">
              Meeting archive
            </Link>
          </div>
        </section>

        {!weekStart ? (
          <div className="notice">
            <Link href="/all-hands/archive">Pick a week in the meeting archive →</Link>
          </div>
        ) : !versions.length ? (
          <div className="notice">
            <p>
              <strong>No edits saved yet. </strong>Saves appear here after someone edits this
              week&apos;s notes. <Link href={`/all-hands?week=${weekStart}`}>Open the notes</Link>
            </p>
          </div>
        ) : (
          <div className="all-hands-history__layout">
            <nav className="panel all-hands-history__saves" aria-label="Saves">
              <h2>Saves</h2>
              <ol>
                {versions.map((version, index) => {
                  const current = version.id === selected?.id;
                  const label = `v${version.version} · ${shortTimestamp(version.savedAt)} · ${version.savedBy ?? "Unknown"}`;
                  return (
                    <li key={version.id} className={current ? "is-current" : undefined}>
                      <Link
                        href={`/all-hands/history?week=${weekStart}&v=${version.id}#selected-save`}
                        aria-current={current ? "true" : undefined}
                      >
                        {label}
                      </Link>
                      <span className="all-hands-history__tags">
                        {current ? (
                          <span className="all-hands-history__viewing">Viewing</span>
                        ) : null}
                        {index === 0 ? <span>Latest</span> : null}
                        {heldAt && version.savedAt > heldAt ? <span>After meeting</span> : null}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </nav>

            {selected && diff ? (
              <section className="panel all-hands-history__selected" id="selected-save">
                {params.v && !requested ? (
                  <p className="notice">That save wasn&apos;t found; showing the latest.</p>
                ) : null}
                <h2>
                  v{selected.version} · saved {reportingTimestamp(selected.savedAt)} by{" "}
                  {selected.savedBy ?? "Unknown"}
                </h2>
                <p className="all-hands-history__summary">
                  {diff.compared
                    ? `${diff.added} added · ${diff.removed} removed since ${previous ? shortTimestamp(previous.savedAt) : "the previous save"}`
                    : "First save of this week: nothing earlier to compare with."}
                </p>

                {diff.sections.map((section) => (
                  <div key={section.key} className="all-hands-history__section">
                    <h3>{section.title}</h3>
                    {section.items.length || section.removed.length ? (
                      <ul>
                        {section.items.map((item) => (
                          <li key={item.id} className={`is-${item.change}`}>
                            {item.change === "added" ? (
                              <span className="all-hands-history__change">+ Added</span>
                            ) : null}
                            {item.text}
                          </li>
                        ))}
                        {section.removed.map((text) => (
                          <li key={`removed-${text}`} className="is-removed">
                            <span className="all-hands-history__change">− Removed</span>
                            <del>{text}</del>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="all-hands-history__empty">No items</p>
                    )}
                  </div>
                ))}

                <div className="all-hands-history__section">
                  <h3>Pipeline action items</h3>
                  {diff.actionItems.items.length || diff.actionItems.removed.length ? (
                    <ul>
                      {diff.actionItems.items.map((item) => (
                        <li key={item.id} className={`is-${item.change}`}>
                          {item.change === "added" ? (
                            <span className="all-hands-history__change">+ Added</span>
                          ) : item.change === "completed" ? (
                            <span className="all-hands-history__change">Marked done</span>
                          ) : null}
                          <span className="all-hands-history__done">
                            {item.done ? "✓ Done" : "○ Open"}
                          </span>{" "}
                          {item.text}
                        </li>
                      ))}
                      {diff.actionItems.removed.map((text) => (
                        <li key={`removed-${text}`} className="is-removed">
                          <span className="all-hands-history__change">− Removed</span>
                          <del>{text}</del>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="all-hands-history__empty">No items</p>
                  )}
                </div>

                {(
                  [
                    ["Calendar notes", selected.notes.calendar, diff.calendarChanged],
                    ["Long range", selected.notes.longRange, diff.longRangeChanged],
                  ] as const
                ).map(([title, text, changed]) => (
                  <div key={title} className="all-hands-history__section">
                    <h3>
                      {title}
                      {changed ? <span className="all-hands-history__change">Changed</span> : null}
                    </h3>
                    {text.trim() ? (
                      <p className="all-hands-history__text">{text}</p>
                    ) : (
                      <p className="all-hands-history__empty">No notes</p>
                    )}
                  </div>
                ))}
              </section>
            ) : null}
          </div>
        )}
      </main>
    </AppShell>
  );
}
