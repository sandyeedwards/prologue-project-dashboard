import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { listArchive } from "@/lib/all-hands/meeting-data";
import { requireUser } from "@/lib/auth/session";
import { dateLabel, reportingTimestamp } from "@/lib/reporting/format";

export const dynamic = "force-dynamic";

export default async function AllHandsArchivePage() {
  const session = await requireUser("/all-hands/archive");
  const rows = await listArchive();
  return (
    <AppShell user={session.user}>
      <main className="shell">
        <section className="hero">
          <p className="eyebrow">All-Hands</p>
          <h1>Meeting archive</h1>
          <p className="lede">
            Every week with notes or a held meeting. Held weeks open as the snapshot taken when the
            meeting was marked held. <Link href="/all-hands">Back to this week</Link>
          </p>
        </section>
        <section className="panel panel--single">
          {rows.length ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Week of</th>
                    <th>Host</th>
                    <th>Held</th>
                    <th>Notes history</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.weekStart}>
                      <td>
                        <Link href={`/all-hands?week=${row.weekStart}`}>
                          {dateLabel(row.weekStart)}
                        </Link>
                      </td>
                      <td>{row.host}</td>
                      <td>
                        {row.held && row.heldAt ? `Yes · ${reportingTimestamp(row.heldAt)}` : "No"}
                      </td>
                      <td>
                        <Link href={`/all-hands/history?week=${row.weekStart}`}>View saves</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No meetings yet.</p>
          )}
        </section>
      </main>
    </AppShell>
  );
}
