import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { getPipelineStages } from "@/lib/all-hands/all-hands-data";
import { outlookConfig } from "@/lib/all-hands/outlook";
import { calendarCategories, stageCountsAsOpen } from "@/lib/all-hands/settings";
import { getAllHandsSettings, getTeamMembers } from "@/lib/all-hands/settings-data";
import { requireRole } from "@/lib/auth/session";
import { AllHandsSettingsForm } from "./settings-form";

export const dynamic = "force-dynamic";

export default async function AllHandsSettingsPage() {
  const session = await requireRole("ADMIN", "/admin/all-hands");
  const [settings, pipelines, people] = await Promise.all([
    getAllHandsSettings(),
    getPipelineStages(),
    getTeamMembers(),
  ]);
  const nonBillable = new Set(settings.nonBillablePersonIds);
  const outlookReady = outlookConfig(process.env) !== null;

  return (
    <AppShell user={session.user}>
      <main className="shell shell--wide all-hands-settings-page">
        <section className="report-titlebar report-titlebar--executive">
          <div className="report-titlebar__copy">
            <p className="eyebrow">Guide · Tools · Admin only</p>
            <h1>All-Hands settings</h1>
            <p>
              What the <Link href="/all-hands">All-Hands</Link> page counts: open pipeline stages,
              calendar categories and initials, and who is billable staff.
            </p>
          </div>
          <div className="report-titlebar__actions">
            <Link className="button button--secondary" href="/all-hands">
              Open All-Hands
            </Link>
            <Link className="button button--secondary" href="/help">
              ← Guide
            </Link>
          </div>
        </section>

        <AllHandsSettingsForm>
          <section className="panel panel--single" aria-labelledby="ahs-pipeline">
            <h2 id="ahs-pipeline">Open pipeline</h2>
            {pipelines ? (
              <>
                <input type="hidden" name="stagesEditable" value="1" />
                <p className="all-hands-settings__hint">
                  Ticked stages count toward the open pipeline total, the Pipeline section and
                  printouts.{" "}
                  {settings.excludedStageIds === null
                    ? "Now using the default: only “Hosting - Terminated” is left out."
                    : "Now using your saved choice."}
                </p>
                <div className="all-hands-settings__pipelines">
                  {pipelines.map((pipeline) => (
                    <fieldset key={pipeline.id} className="all-hands-settings__group">
                      <legend>{pipeline.label}</legend>
                      {[...pipeline.stages]
                        .sort((a, b) => a.displayOrder - b.displayOrder)
                        .map((stage) => (
                          <label key={stage.id} className="all-hands-settings__check">
                            <input type="hidden" name="stage" value={stage.id} />
                            <input
                              type="checkbox"
                              name="openStage"
                              value={stage.id}
                              data-section="Open pipeline"
                              defaultChecked={stageCountsAsOpen(stage, settings)}
                            />
                            {stage.label}
                          </label>
                        ))}
                    </fieldset>
                  ))}
                </div>
                <label className="all-hands-settings__check all-hands-settings__reset">
                  <input
                    type="checkbox"
                    name="resetStages"
                    value="1"
                    data-section="Open pipeline"
                  />
                  On save, go back to the default (leave out only “Hosting - Terminated”)
                </label>
              </>
            ) : (
              <p className="all-hands-settings__status sync-tone--watch">
                HubSpot can’t be reached, so stages can’t be listed. Your saved choice is kept.
              </p>
            )}
          </section>

          <section className="panel panel--single" aria-labelledby="ahs-calendar">
            <h2 id="ahs-calendar">Calendar</h2>
            <div className="all-hands-settings__calendar">
              <label className="all-hands-settings__field">
                <span>Categories, one per line</span>
                <small>Offered when adding an event on the All-Hands calendar.</small>
                <textarea
                  name="calendarCategories"
                  rows={8}
                  data-section="Calendar"
                  defaultValue={calendarCategories(settings).join("\n")}
                />
              </label>
              <div className="all-hands-settings__field">
                <span>Shared Outlook calendar</span>
                {outlookReady ? (
                  <p className="all-hands-settings__status sync-tone--good">Available</p>
                ) : (
                  <p className="all-hands-settings__status sync-tone--none">
                    Not set up. Ask whoever manages the server to add Outlook access.
                  </p>
                )}
                <label className="all-hands-settings__check">
                  <input
                    type="checkbox"
                    name="outlookEnabled"
                    value="1"
                    data-section="Calendar"
                    defaultChecked={settings.outlookEnabled}
                    disabled={!outlookReady}
                  />
                  Also show events from the shared Outlook calendar (read-only)
                </label>
                {/* A disabled box is not sent; keep the saved choice until Outlook is set up. */}
                {!outlookReady && settings.outlookEnabled ? (
                  <input type="hidden" name="outlookEnabled" value="1" />
                ) : null}
                {!outlookReady ? (
                  <details className="all-hands-settings__tech">
                    <summary>Technical detail</summary>
                    <p>
                      The OUTLOOK_* environment settings are missing. Setup steps are in
                      docs/outlook-calendar-setup.md.
                    </p>
                  </details>
                ) : null}
              </div>
            </div>
          </section>

          <section className="panel panel--single" aria-labelledby="ahs-people">
            <h2 id="ahs-people">People</h2>
            <input type="hidden" name="peopleEditable" value="1" />
            <p className="all-hands-settings__hint">
              Untick leadership and admin roles: they are listed separately on All-Hands and left
              out of the team billable %. Initials appear on the calendar (as in the host rotation,
              e.g. AEE); blank uses the default shown.
            </p>
            <div className="table-wrap">
              <table className="data-table all-hands-settings__people">
                <caption className="visually-hidden">Billable staff and calendar initials</caption>
                <thead>
                  <tr>
                    <th scope="col">Person</th>
                    <th scope="col">Billable staff</th>
                    <th scope="col">Calendar initials</th>
                  </tr>
                </thead>
                <tbody>
                  {people.map((person) => (
                    <tr key={person.id}>
                      <th scope="row">{person.name}</th>
                      <td>
                        <input type="hidden" name="person" value={person.id} />
                        <input
                          type="checkbox"
                          name="billable"
                          value={person.id}
                          data-section="People"
                          defaultChecked={!nonBillable.has(person.id)}
                          aria-label={`${person.name} counts as billable staff`}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          name={`initials:${person.id}`}
                          data-section="People"
                          defaultValue={settings.personInitials[person.id] ?? ""}
                          maxLength={6}
                          aria-label={`${person.name} calendar initials`}
                          aria-describedby={`ahs-default-${person.id}`}
                        />
                        <small
                          id={`ahs-default-${person.id}`}
                          className="all-hands-settings__default"
                        >
                          default {person.initials || "—"}
                        </small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <label className="all-hands-settings__field all-hands-settings__target">
              <span>Target billable %</span>
              <small>Shown next to the team number. 0 to 100; leave blank for no target.</small>
              <span className="all-hands-settings__percent">
                <input
                  type="number"
                  name="targetBillablePercent"
                  min={0}
                  max={100}
                  step={1}
                  data-section="Target billable %"
                  defaultValue={settings.targetBillablePercent ?? ""}
                />
                %
              </span>
            </label>
          </section>
        </AllHandsSettingsForm>
      </main>
    </AppShell>
  );
}
