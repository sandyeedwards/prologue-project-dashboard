import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

const ROLE = {
  VIEWER: { label: "a Viewer", sees: "company and project reports" },
  MANAGER: { label: "a Manager", sees: "company and project reports, plus Labor analysis" },
  ADMIN: { label: "an Admin", sees: "every page" },
} as const;

export default async function ForbiddenPage() {
  const session = await requireUser("/forbidden");
  const role = ROLE[session.user.role as keyof typeof ROLE] ?? {
    label: session.user.role,
    sees: "the pages your role allows",
  };
  return (
    <AppShell user={session.user}>
      <main className="shell app-state app-state--error">
        <section>
          <h1>You don’t have access to that page</h1>
          <p>
            You are signed in as <strong>{role.label}</strong>, which can see {role.sees}. Some
            pages, such as Labor analysis, payroll and the Admin pages, are limited to Managers or
            Admins. If you need one, ask an Admin to change your access.
          </p>
          <div className="app-state__actions">
            <Link className="button button--primary" href="/dashboard">
              Go to Company Overview
            </Link>
            <Link className="button button--secondary" href="/help">
              Guide
            </Link>
          </div>
        </section>
      </main>
    </AppShell>
  );
}
