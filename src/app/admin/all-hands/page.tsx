import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { getPipelineStages } from "@/lib/all-hands/all-hands-data";
import { outlookConfig } from "@/lib/all-hands/outlook";
import { calendarCategories, stageCountsAsOpen } from "@/lib/all-hands/settings";
import { getAllHandsSettings, getTeamMembers } from "@/lib/all-hands/settings-data";
import { requireRole } from "@/lib/auth/session";
import { updateAllHandsSettings } from "./actions";

export const dynamic = "force-dynamic";

export default async function AllHandsSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await requireRole("ADMIN", "/admin/all-hands");
  const params = await searchParams;
  const [settings, pipelines, people] = await Promise.all([
    getAllHandsSettings(),
    getPipelineStages(),
    getTeamMembers(),
  ]);
  const nonBillable = new Set(settings.nonBillablePersonIds);
  const outlookReady = outlookConfig(process.env) !== null;

  return (
    <AppShell user={session.user}>
      <main className="shell">
        <section className="hero">
          <p className="eyebrow">Administration</p>
          <h1>All-Hands settings</h1>
          <p className="lede">
            Choose which HubSpot deal stages count as open pipeline and who counts as billable staff
            on the <Link href="/all-hands">All-Hands</Link> page.
          </p>
        </section>
        {params.saved ? (
          <p className="notice" role="status">
            Settings saved.
          </p>
        ) : null}
        <form action={updateAllHandsSettings} className="panel panel--single">
          <h2>Open pipeline</h2>
          {pipelines ? (
            <>
              <input type="hidden" name="stagesEditable" value="1" />
              <p>
                Ticked stages count toward the open pipeline total, the Pipeline section and
                printouts.{" "}
                {settings.excludedStageIds === null
                  ? "Using the default: “Hosting - Terminated” is not counted."
                  : "Using your saved choice."}
              </p>
              {pipelines.map((pipeline) => (
                <fieldset key={pipeline.id}>
                  <legend>{pipeline.label}</legend>
                  {[...pipeline.stages]
                    .sort((a, b) => a.displayOrder - b.displayOrder)
                    .map((stage) => (
                      <label key={stage.id} style={{ display: "block" }}>
                        <input type="hidden" name="stage" value={stage.id} />
                        <input
                          type="checkbox"
                          name="openStage"
                          value={stage.id}
                          defaultChecked={stageCountsAsOpen(stage, settings)}
                        />{" "}
                        {stage.label}
                      </label>
                    ))}
                </fieldset>
              ))}
              <label style={{ display: "block", marginTop: "0.5rem" }}>
                <input type="checkbox" name="resetStages" value="1" /> Go back to the default
                (exclude “Hosting - Terminated” only)
              </label>
            </>
          ) : (
            <p>
              HubSpot isn&apos;t reachable right now, so stages can&apos;t be listed. The saved
              choice is kept.
            </p>
          )}

          <h2>Calendar</h2>
          <label style={{ display: "block" }}>
            Categories, one per line (shown in the quick-add row):
            <textarea
              name="calendarCategories"
              rows={8}
              defaultValue={calendarCategories(settings).join("\n")}
              style={{ display: "block", width: "100%", maxWidth: "24rem" }}
            />
          </label>
          <p>
            Initials shown on the calendar (as used in the host rotation, e.g. AEE). Blank uses
            first + last initial.
          </p>
          <fieldset>
            <legend>Initials</legend>
            {people.map((person) => (
              <label key={person.id} style={{ display: "block" }}>
                <input
                  type="text"
                  name={`initials:${person.id}`}
                  defaultValue={settings.personInitials[person.id] ?? ""}
                  placeholder={person.initials}
                  maxLength={6}
                  style={{ width: "5rem" }}
                />{" "}
                {person.name}
              </label>
            ))}
          </fieldset>
          <label style={{ display: "block", marginTop: "0.5rem" }}>
            <input
              type="checkbox"
              name="outlookEnabled"
              value="1"
              defaultChecked={settings.outlookEnabled}
              disabled={!outlookReady}
            />{" "}
            Also read the shared Outlook calendar (read-only).{" "}
            {outlookReady
              ? "Outlook settings are present."
              : "Not available: the OUTLOOK_* settings are not set (see docs/outlook-calendar-setup.md)."}
          </label>

          <h2>Billable staff</h2>
          <input type="hidden" name="peopleEditable" value="1" />
          <p>
            Untick leadership or admin roles. They are listed separately on All-Hands and left out
            of the team billable %.
          </p>
          <fieldset>
            <legend>Counts as billable staff</legend>
            {people.map((person) => (
              <label key={person.id} style={{ display: "block" }}>
                <input type="hidden" name="person" value={person.id} />
                <input
                  type="checkbox"
                  name="billable"
                  value={person.id}
                  defaultChecked={!nonBillable.has(person.id)}
                />{" "}
                {person.name}
              </label>
            ))}
          </fieldset>

          <h2>Target billable %</h2>
          <label>
            Shown next to the team number. Leave blank for none.{" "}
            <input
              type="number"
              name="targetBillablePercent"
              min={0}
              max={100}
              step={1}
              defaultValue={settings.targetBillablePercent ?? ""}
              style={{ width: "6rem" }}
            />{" "}
            %
          </label>

          <p style={{ marginTop: "1rem" }}>
            <button className="button button--primary" type="submit">
              Save settings
            </button>
          </p>
        </form>
      </main>
    </AppShell>
  );
}
