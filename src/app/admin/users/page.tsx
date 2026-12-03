import { asc } from "drizzle-orm";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { getDb } from "@/db/client";
import { appUsers } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { reportingTimestamp } from "@/lib/reporting/format";
import { UserAccessForm } from "./access-form";

export const dynamic = "force-dynamic";

export default async function UsersAdminPage() {
  const session = await requireRole("ADMIN", "/admin/users");
  const users = await getDb().select().from(appUsers).orderBy(asc(appUsers.displayName));
  const active = users.filter((user) => user.isActive);
  const admins = active.filter((user) => user.role === "ADMIN").length;
  const managers = active.filter((user) => user.role === "MANAGER").length;
  const viewers = active.filter((user) => user.role === "VIEWER").length;
  const disabled = users.length - active.length;

  return (
    <AppShell user={session.user}>
      <main className="shell shell--wide admin-users-page">
        <section className="report-titlebar report-titlebar--executive">
          <div className="report-titlebar__copy">
            <p className="eyebrow">Guide · Tools · Admin only</p>
            <h1>Admin permissions</h1>
            <p>Who can see what. Teamwork employees are added automatically as Viewers.</p>
            {/* Who has access today, at a glance. */}
            <p className="admin-users-page__summary">
              {admins} active Admin{admins === 1 ? "" : "s"} · {managers} Manager
              {managers === 1 ? "" : "s"} · {viewers} Viewer{viewers === 1 ? "" : "s"}
              {disabled ? ` · ${disabled} disabled` : ""}
            </p>
          </div>
          <div className="report-titlebar__actions">
            <Link className="button button--secondary" href="/help">
              ← Guide
            </Link>
          </div>
        </section>

        <dl className="admin-users-page__roles">
          <div>
            <dt>Viewer</dt>
            <dd>Company and project reports; never employee cost rates.</dd>
          </div>
          <div>
            <dt>Manager</dt>
            <dd>Also Labor analysis (employee hours and labor cost).</dd>
          </div>
          <div>
            <dt>Admin</dt>
            <dd>Also Reporting Issues, PTO for everyone, payroll export and every Admin page.</dd>
          </div>
          <div>
            <dt>Disabled</dt>
            <dd>Signed out at once and cannot sign in. At least one active Admin must remain.</dd>
          </div>
        </dl>

        <section className="panel panel--single">
          <div className="table-wrap">
            <table className="data-table admin-users-table">
              <caption className="visually-hidden">Dashboard access for Teamwork employees</caption>
              <thead>
                <tr>
                  <th scope="col">Employee</th>
                  <th scope="col">Access now</th>
                  <th scope="col">Last login</th>
                  <th scope="col">Change access</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id} className={user.isActive ? undefined : "is-disabled"}>
                    <td>
                      <strong>{user.displayName}</strong>
                      {user.id === session.user.id ? (
                        <span className="admin-users-you">You</span>
                      ) : null}
                      <small className="table-subvalue">{user.email}</small>
                    </td>
                    <td>
                      <span
                        className={`admin-access admin-access--${user.isActive ? user.role.toLowerCase() : "disabled"}`}
                      >
                        {!user.isActive
                          ? "Disabled"
                          : user.role === "ADMIN"
                            ? "Admin"
                            : user.role === "MANAGER"
                              ? "Manager"
                              : "Viewer"}
                      </span>
                    </td>
                    <td>{user.lastLoginAt ? reportingTimestamp(user.lastLoginAt) : "Never"}</td>
                    <td>
                      <UserAccessForm
                        userId={user.id}
                        name={user.displayName}
                        role={user.role}
                        isActive={user.isActive}
                        isSelf={user.id === session.user.id}
                        isOnlyAdmin={user.role === "ADMIN" && user.isActive && admins <= 1}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </AppShell>
  );
}
