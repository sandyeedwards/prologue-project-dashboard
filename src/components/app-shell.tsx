import Link from "next/link";
import type { ReactNode } from "react";
import type { SessionUser } from "@/lib/auth/session";
import { PrimaryNavigation } from "@/components/primary-navigation";
import { EasterEggBrand } from "@/components/easter-egg-brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { getOpenTeamworkIssueCount } from "@/lib/reporting/dashboard-data";
import { getHostingDataIssues } from "@/lib/hosting/data-issues-server";

function initials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "PS";
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export async function AppShell({
  user,
  children,
  contentTone = "default",
}: {
  user: SessionUser;
  children: ReactNode;
  contentTone?: "default" | "portfolio";
}) {
  const [teamworkCount, hostingIssues] =
    user.role === "ADMIN"
      ? await Promise.all([getOpenTeamworkIssueCount(), getHostingDataIssues()])
      : [0, []];
  const issueCount =
    teamworkCount + hostingIssues.filter((issue) => issue.severity !== "INFO").length;
  return (
    <div className="app-frame">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="app-header">
        <div className="app-header__inner">
          <Link
            className="app-header__brand"
            href="/dashboard"
            aria-label="Open Prologue Reporting Dashboard"
          >
            <EasterEggBrand />
          </Link>

          <div className="app-header__navigation">
            <PrimaryNavigation issueCount={issueCount} isAdmin={user.role === "ADMIN"} />
          </div>

          <div className="user-menu">
            <span className="user-menu__avatar" aria-hidden="true">
              {initials(user.displayName)}
            </span>
            <span className="user-menu__identity">
              <strong>{user.displayName}</strong>
              <small>{user.role}</small>
            </span>
            <ThemeToggle />
            <form action="/api/auth/logout" method="post">
              <button className="button button--secondary button--compact" type="submit">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <div
        id="main-content"
        tabIndex={-1}
        className="app-frame__content app-frame__content--portfolio"
        data-content-tone={contentTone}
      >
        {children}
      </div>
    </div>
  );
}
