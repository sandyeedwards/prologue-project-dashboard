import { AppShell } from "@/components/app-shell";
import { MeetingWorkspace } from "@/components/meeting-workspace";
import { requireUser } from "@/lib/auth/session";
import { getHostingDataIssues } from "@/lib/hosting/data-issues-server";
import { getTeamworkIssueCenterRows } from "@/lib/reporting/dashboard-data";
import { getMeetingReport } from "@/lib/reporting/mmm-data";
import {
  meetingReportingIssues,
  type MeetingCompanyIssue,
  type MeetingReportingIssue,
} from "@/lib/reporting/reporting-issues";

export const dynamic = "force-dynamic";

export default async function MondayMeetingPage() {
  const session = await requireUser("/mmm");
  // Reporting issues come from the same source as the Reporting Issues page. If they cannot be
  // loaded the meeting report still opens and says so, rather than showing no issues.
  const [report, issueRows, hostingIssues] = await Promise.all([
    getMeetingReport(),
    getTeamworkIssueCenterRows().catch((error: unknown) => {
      console.error("MMM: reporting issues could not be loaded", error);
      return null;
    }),
    getHostingDataIssues().catch((error: unknown) => {
      console.error("MMM: hosting data issues could not be loaded", error);
      return null;
    }),
  ]);
  const reportingIssues: Record<string, MeetingReportingIssue[]> | null = issueRows
    ? Object.fromEntries(meetingReportingIssues(issueRows))
    : null;
  // Company-wide issues are not tied to one project: the hosting checks that count on the
  // Reporting Issues page's "Needs Attention" tab.
  const companyIssues: MeetingCompanyIssue[] | null = hostingIssues
    ? hostingIssues
        .filter((issue) => issue.severity !== "INFO")
        .map((issue) => ({ id: issue.id, title: issue.title }))
    : null;
  let teamworkBase: string | null = null;
  try {
    const source = new URL(process.env.TEAMWORK_SITE_URL ?? "");
    if (source.protocol === "https:") teamworkBase = source.origin;
  } catch {
    /* Source buttons remain hidden until a site URL is configured. */
  }
  return (
    <AppShell user={session.user}>
      <MeetingWorkspace
        projects={report.projects}
        window={report.window}
        teamworkBase={teamworkBase}
        reportingIssues={reportingIssues}
        companyIssues={companyIssues}
        isAdmin={session.user.role === "ADMIN"}
        userId={session.user.id}
      />
    </AppShell>
  );
}
