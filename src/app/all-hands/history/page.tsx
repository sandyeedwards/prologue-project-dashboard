import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { LIST_SECTIONS, parseWeek } from "@/lib/all-hands/agenda";
import { listNotesHistory } from "@/lib/all-hands/meeting-data";
import { requireUser } from "@/lib/auth/session";
import { dateLabel, reportingTimestamp } from "@/lib/reporting/format";

export const dynamic = "force-dynamic";

export default async function AllHandsHistoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireUser("/all-hands/history");
  const params = await searchParams;
  const weekStart = parseWeek(params.week);
  const versions = weekStart ? await listNotesHistory(weekStart) : [];
  const selected = versions.find((version) => version.id === params.v) ?? versions[0] ?? null;
  return (
    <AppShell user={session.user}>
      <main className="shell">
        <section className="hero">
          <p className="eyebrow">All-Hands</p>
          <h1>Notes history{weekStart ? ` · week of ${dateLabel(weekStart)}` : ""}</h1>
          <p className="lede">
            Earlier saves of this week&apos;s notes, read-only. A typing session by one person is
            kept as one save.{" "}
            {weekStart ? (
              <Link href={`/all-hands?week=${weekStart}`}>Back to the agenda</Link>
            ) : null}{" "}
            · <Link href="/all-hands/archive">Meeting archive</Link>
          </p>
        </section>
        {!weekStart ? (
          <p className="notice">Pick a week from the meeting archive.</p>
        ) : !versions.length ? (
          <p className="notice">No saved versions for this week yet.</p>
        ) : (
          <section className="panel panel--single">
            <h2>Saves</h2>
            <ul>
              {versions.map((version) => (
                <li key={version.id}>
                  {version.id === selected?.id ? (
                    <strong>
                      {reportingTimestamp(version.savedAt)} · {version.savedBy ?? "Unknown"}
                    </strong>
                  ) : (
                    <Link href={`/all-hands/history?week=${weekStart}&v=${version.id}`}>
                      {reportingTimestamp(version.savedAt)} · {version.savedBy ?? "Unknown"}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
            {selected ? (
              <>
                <h2>
                  Saved {reportingTimestamp(selected.savedAt)} by {selected.savedBy ?? "Unknown"}
                </h2>
                {LIST_SECTIONS.map((section) => {
                  const items = selected.notes[section.key].filter((item) => item.text.trim());
                  return (
                    <div key={section.key}>
                      <h3>{section.title}</h3>
                      {items.length ? (
                        <ul>
                          {items.map((item) => (
                            <li key={item.id}>{item.text}</li>
                          ))}
                        </ul>
                      ) : (
                        <p>Nothing.</p>
                      )}
                    </div>
                  );
                })}
                <h3>Pipeline action items</h3>
                {selected.notes.actionItems.length ? (
                  <ul>
                    {selected.notes.actionItems.map((item) => (
                      <li key={item.id}>
                        {item.done ? "Done: " : "Open: "}
                        {item.text}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Nothing.</p>
                )}
              </>
            ) : null}
          </section>
        )}
      </main>
    </AppShell>
  );
}
