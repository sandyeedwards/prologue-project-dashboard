import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { getSession } from "@/lib/auth/session";

/** Any link that leads nowhere, including a project that is no longer reported. */
export default async function NotFound() {
  const session = await getSession();
  const body = (
    <main className="shell app-state app-state--error">
      <section>
        <h1>Page not found</h1>
        <p>
          This link doesn’t lead to a page in the reports. If it was a project, the project may have
          been removed from reporting or archived in Teamwork.
        </p>
        <div className="app-state__actions">
          <Link className="button button--primary" href="/dashboard">
            Go to Company Overview
          </Link>
          <Link className="button button--secondary" href="/projects">
            All Projects
          </Link>
        </div>
      </section>
    </main>
  );
  return session ? <AppShell user={session.user}>{body}</AppShell> : body;
}
