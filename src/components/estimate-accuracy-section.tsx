import Link from "next/link";
import { hours } from "@/lib/reporting/format";
import { projectDisplayName } from "@/lib/reporting/project-number";
import {
  ON_ESTIMATE_TOLERANCE,
  type EstimateAccuracy,
  type EstimateGroupResult,
  type EstimateOutcome,
  type EstimateProjectResult,
  type ProjectedAccuracy,
  type ProjectedGroupResult,
  type ProjectedOutcome,
  type ProjectedResult,
} from "@/lib/reporting/estimate-accuracy";

/**
 * Company Overview, completed projects: how we did against the hours estimates. Leads with how
 * many projects landed close to their estimate (a total alone hides offsetting misses), then the
 * work groups, then each project with its miss and how much of it was unplanned time.
 */

const TOLERANCE = `±${Math.round(ON_ESTIMATE_TOLERANCE * 100)}%`;
const SHOWN_PROJECTS = 8;

const OUTCOME_WORD: Record<EstimateOutcome, string> = {
  on: "On estimate",
  over: "Over",
  under: "Under",
  checkLogging: "Check logged time",
  noEstimate: "No estimate",
};

function percent(ratio: number | null): string {
  return ratio === null ? "—" : `${Math.round(ratio * 100)}%`;
}

function signedHours(minutes: number): string {
  const text = hours(Math.abs(minutes));
  return minutes > 0 ? `+${text}` : minutes < 0 ? `−${text}` : text;
}

/** One bar on a 0–150% scale: the estimate is the tick at 100%; past it is hatched. */
function EstimateBar({
  ratio,
  outcome,
}: {
  ratio: number | null;
  outcome: EstimateOutcome | ProjectedOutcome;
}) {
  const scale = 1.5;
  const within = ratio === null ? 0 : Math.min(ratio, 1);
  const beyond = ratio === null ? 0 : Math.max(Math.min(ratio, scale) - 1, 0);
  return (
    <span className="estimate-bar" data-outcome={outcome} aria-hidden="true">
      <span className="estimate-bar__logged" style={{ width: `${(within / scale) * 100}%` }} />
      {beyond > 0 ? (
        <span
          className="estimate-bar__over"
          style={{ left: `${(1 / scale) * 100}%`, width: `${(beyond / scale) * 100}%` }}
        />
      ) : null}
      <i className="estimate-bar__tick" style={{ left: `${(1 / scale) * 100}%` }} />
    </span>
  );
}

function ProjectRow({ row }: { row: EstimateProjectResult }) {
  const scored = row.outcome === "on" || row.outcome === "over" || row.outcome === "under";
  return (
    <tr data-outcome={row.outcome}>
      <th scope="row">
        <Link href={`/projects/${row.id}`}>{projectDisplayName(row.name, row.projectNumber)}</Link>
      </th>
      <td>
        <span className="estimate-outcome" data-outcome={row.outcome}>
          {OUTCOME_WORD[row.outcome]}
        </span>
      </td>
      <td className="estimate-num">{hours(row.estimatedMinutes)}</td>
      <td className="estimate-num">{hours(row.loggedMinutes)}</td>
      <td className="estimate-num">
        {scored ? (
          <>
            {signedHours(row.varianceMinutes)} <small>{percent(row.ratio)}</small>
          </>
        ) : (
          "—"
        )}
      </td>
      <td className="estimate-num">
        {row.unplannedMinutes > 0 ? hours(row.unplannedMinutes) : <small>None</small>}
      </td>
      <td className="estimate-bar-cell">
        <EstimateBar ratio={row.ratio} outcome={row.outcome} />
      </td>
    </tr>
  );
}

function GroupRow({ group }: { group: EstimateGroupResult }) {
  return (
    <li data-outcome={group.outcome}>
      <strong>{group.groupName}</strong>
      <EstimateBar ratio={group.ratio} outcome={group.outcome} />
      <span>
        {group.estimatedMinutes > 0 ? (
          <>
            <b>{percent(group.ratio)}</b> {hours(group.loggedMinutes)} of{" "}
            {hours(group.estimatedMinutes)}
          </>
        ) : (
          <>
            {hours(group.loggedMinutes)} logged <small>· no estimate</small>
          </>
        )}
      </span>
    </li>
  );
}

export function EstimateAccuracySection({
  accuracy,
  groups,
}: {
  accuracy: EstimateAccuracy;
  groups: EstimateGroupResult[];
}) {
  const { scoredCount, onCount, overCount, underCount } = accuracy;
  const flagged = accuracy.projects.filter((row) => row.outcome === "checkLogging");
  const rest = accuracy.projects.filter(
    (row) => row.outcome !== "checkLogging" && row.outcome !== "noEstimate",
  );
  const shown = rest.slice(0, SHOWN_PROJECTS);
  const more = rest.slice(SHOWN_PROJECTS);
  const share = (count: number) => (scoredCount ? (count / scoredCount) * 100 : 0);
  return (
    <section
      id="estimate-accuracy"
      className="report-section estimate-accuracy forecast-palette"
      aria-labelledby="estimate-accuracy-title"
    >
      <div className="section-heading">
        <div>
          <p className="eyebrow">Hours estimates</p>
          <h2 id="estimate-accuracy-title">How we did against the estimates</h2>
          <p className="section-description">
            Each completed project&apos;s logged hours against its hours estimate. On estimate means
            within {TOLERANCE}. Unplanned hours were logged on tasks that had no estimate.
          </p>
        </div>
      </div>

      {scoredCount ? (
        <>
          <div className="estimate-headline">
            <p>
              <strong>
                {onCount} of {scoredCount}
              </strong>{" "}
              projects finished within {TOLERANCE} of their hours estimate.
            </p>
            <div
              className="estimate-split"
              role="img"
              aria-label={`${onCount} on estimate, ${overCount} over, ${underCount} under`}
            >
              <span data-outcome="on" style={{ width: `${share(onCount)}%` }} />
              <span data-outcome="over" style={{ width: `${share(overCount)}%` }} />
              <span data-outcome="under" style={{ width: `${share(underCount)}%` }} />
            </div>
            <dl className="estimate-counts">
              <div data-outcome="on">
                <dt>On estimate</dt>
                <dd>{onCount}</dd>
              </div>
              <div data-outcome="over">
                <dt>Over</dt>
                <dd>{overCount}</dd>
              </div>
              <div data-outcome="under">
                <dt>Under</dt>
                <dd>{underCount}</dd>
              </div>
              <div>
                <dt>Overall</dt>
                <dd>
                  {percent(
                    accuracy.scoredEstimatedMinutes
                      ? accuracy.scoredLoggedMinutes / accuracy.scoredEstimatedMinutes
                      : null,
                  )}
                </dd>
                <small>
                  {hours(accuracy.scoredLoggedMinutes)} of {hours(accuracy.scoredEstimatedMinutes)}
                </small>
              </div>
            </dl>
            {overCount ? (
              <p className="estimate-overrun">
                Projects that ran over used <strong>{hours(accuracy.overrunMinutes)}</strong> beyond
                their estimates
                {accuracy.overrunUnplannedMinutes > 0 ? (
                  <>
                    ; <strong>{hours(accuracy.overrunUnplannedMinutes)}</strong> of that was on
                    tasks with no estimate
                  </>
                ) : null}
                . The typical project used {percent(accuracy.medianRatio)} of its estimate.
              </p>
            ) : (
              <p className="estimate-overrun">
                No project ran over. The typical project used {percent(accuracy.medianRatio)} of its
                estimate.
              </p>
            )}
          </div>

          {groups.length ? (
            <div className="estimate-groups">
              <h3>By work group</h3>
              <ul>
                {groups.map((group) => (
                  <GroupRow key={group.groupName} group={group} />
                ))}
              </ul>
            </div>
          ) : null}

          <div className="estimate-projects">
            <h3>Project by project</h3>
            <div className="table-wrap">
              <table className="data-table estimate-table">
                <thead>
                  <tr>
                    <th scope="col">Project</th>
                    <th scope="col">Result</th>
                    <th scope="col" className="estimate-num">
                      Estimate
                    </th>
                    <th scope="col" className="estimate-num">
                      Logged
                    </th>
                    <th scope="col" className="estimate-num">
                      Difference
                    </th>
                    <th scope="col" className="estimate-num">
                      Unplanned
                    </th>
                    <th scope="col">
                      <span className="visually-hidden">Logged against estimate</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((row) => (
                    <ProjectRow key={row.id} row={row} />
                  ))}
                </tbody>
              </table>
            </div>
            {more.length ? (
              <details className="estimate-more">
                <summary>Show {more.length} more</summary>
                <div className="table-wrap">
                  <table className="data-table estimate-table">
                    <tbody>
                      {more.map((row) => (
                        <ProjectRow key={row.id} row={row} />
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            ) : null}
          </div>
        </>
      ) : (
        <p className="empty-panel">No completed project has an hours estimate to compare.</p>
      )}

      {flagged.length || accuracy.noEstimateCount ? (
        <p className="estimate-flagged">
          {flagged.length ? (
            <>
              <strong>Check logged time:</strong>{" "}
              {flagged.length === 1
                ? "1 project has under a quarter of its estimate logged, which usually means time wasn't logged, so it isn't counted above: "
                : `${flagged.length} projects have under a quarter of their estimate logged, which usually means time wasn't logged, so they aren't counted above: `}
              {flagged.map((row, index) => (
                <span key={row.id}>
                  {index ? ", " : ""}
                  <Link href={`/projects/${row.id}`}>
                    {row.projectNumber ?? projectDisplayName(row.name, row.projectNumber)}
                  </Link>{" "}
                  ({hours(row.loggedMinutes)} of {hours(row.estimatedMinutes)})
                </span>
              ))}
              .{" "}
            </>
          ) : null}
          {accuracy.noEstimateCount
            ? `${accuracy.noEstimateCount} project${accuracy.noEstimateCount === 1 ? " has" : "s have"} no hours estimate.`
            : null}
        </p>
      ) : null}
    </section>
  );
}

/* ---------- Active projects: where each is heading ---------- */

const PROJECTED_WORD: Record<ProjectedOutcome, string> = {
  on: "On track",
  over: "Heading over",
  under: "Heading under",
  cannotProject: "Can't project yet",
  noEstimate: "No estimate",
};

function ActiveRow({ row }: { row: ProjectedResult }) {
  const projectable = row.outcome === "on" || row.outcome === "over" || row.outcome === "under";
  return (
    <tr data-outcome={row.outcome}>
      <th scope="row">
        <Link href={`/projects/${row.id}`}>{projectDisplayName(row.name, row.projectNumber)}</Link>
        {row.alreadyOver ? <small className="estimate-already">Already past estimate</small> : null}
      </th>
      <td>
        <span className="estimate-outcome" data-outcome={row.outcome}>
          {PROJECTED_WORD[row.outcome]}
        </span>
      </td>
      <td className="estimate-num">{hours(row.estimatedMinutes)}</td>
      <td className="estimate-num">
        {hours(row.loggedMinutes)} <small>{percent(row.usedRatio)}</small>
      </td>
      <td className="estimate-num">
        {projectable && row.projectedMinutes !== null ? (
          hours(row.projectedMinutes)
        ) : (
          <small>
            {row.tasksToEstimate} task{row.tasksToEstimate === 1 ? "" : "s"} to estimate
          </small>
        )}
      </td>
      <td className="estimate-num">
        {projectable && row.varianceMinutes !== null ? (
          <>
            {signedHours(row.varianceMinutes)} <small>{percent(row.ratio)}</small>
          </>
        ) : (
          "—"
        )}
      </td>
      <td className="estimate-bar-cell">
        <EstimateBar ratio={projectable ? row.ratio : row.usedRatio} outcome={row.outcome} />
      </td>
    </tr>
  );
}

function ActiveGroupRow({ group }: { group: ProjectedGroupResult }) {
  return (
    <li data-outcome={group.outcome}>
      <strong>{group.groupName}</strong>
      <EstimateBar ratio={group.ratio} outcome={group.outcome} />
      <span>
        {group.estimatedMinutes > 0 ? (
          <>
            <b>{percent(group.ratio)}</b> {hours(group.projectedMinutes)} projected of{" "}
            {hours(group.estimatedMinutes)}
          </>
        ) : (
          <>{group.outcome === "cannotProject" ? "Can't project yet" : "No estimate"}</>
        )}
        {group.unprojectedProjects ? (
          <small>
            {" "}
            · {group.unprojectedProjects} project{group.unprojectedProjects === 1 ? "" : "s"} not
            projected yet
          </small>
        ) : null}
      </span>
    </li>
  );
}

export function ActiveEstimateSection({
  accuracy,
  groups,
  uncalculatedCount = 0,
}: {
  accuracy: ProjectedAccuracy;
  groups: ProjectedGroupResult[];
  /** Active projects with no saved calculation yet, left out of everything above. */
  uncalculatedCount?: number;
}) {
  const { scoredCount, onCount, overCount, underCount } = accuracy;
  const listed = accuracy.projects.filter((row) => row.outcome !== "noEstimate");
  const shown = listed.slice(0, SHOWN_PROJECTS);
  const more = listed.slice(SHOWN_PROJECTS);
  const share = (count: number) => (scoredCount ? (count / scoredCount) * 100 : 0);
  return (
    <section
      id="estimate-outlook"
      className="report-section estimate-accuracy forecast-palette"
      aria-labelledby="estimate-outlook-title"
    >
      <div className="section-heading">
        <div>
          <p className="eyebrow">Hours estimates</p>
          <h2 id="estimate-outlook-title">Where active projects are heading</h2>
          <p className="section-description">
            {`Projected hours are the hours logged so far plus the remaining estimates on open tasks. On track means projected to finish within ${TOLERANCE} of the estimate. A project with an open task that has no estimate can't be projected yet.`}
          </p>
        </div>
      </div>

      {scoredCount ? (
        <div className="estimate-headline">
          <p>
            <strong>
              {onCount} of {scoredCount}
            </strong>{" "}
            projects are on track to finish within {TOLERANCE} of their hours estimate.
          </p>
          <div
            className="estimate-split"
            role="img"
            aria-label={`${onCount} on track, ${overCount} heading over, ${underCount} heading under`}
          >
            <span data-outcome="on" style={{ width: `${share(onCount)}%` }} />
            <span data-outcome="over" style={{ width: `${share(overCount)}%` }} />
            <span data-outcome="under" style={{ width: `${share(underCount)}%` }} />
          </div>
          <dl className="estimate-counts">
            <div data-outcome="on">
              <dt>On track</dt>
              <dd>{onCount}</dd>
            </div>
            <div data-outcome="over">
              <dt>Heading over</dt>
              <dd>{overCount}</dd>
              {accuracy.alreadyOverCount ? (
                <small>{accuracy.alreadyOverCount} already past estimate</small>
              ) : null}
            </div>
            <div data-outcome="under">
              <dt>Heading under</dt>
              <dd>{underCount}</dd>
            </div>
            <div data-outcome="cannotProject">
              <dt>Can&apos;t project yet</dt>
              <dd>{accuracy.cannotProjectCount}</dd>
              {accuracy.tasksToEstimate ? (
                <small>
                  {accuracy.tasksToEstimate} task{accuracy.tasksToEstimate === 1 ? "" : "s"} to
                  estimate
                </small>
              ) : null}
            </div>
          </dl>
          <p className="estimate-overrun">
            {overCount ? (
              <>
                Projects heading over are expected to need{" "}
                <strong>{hours(accuracy.projectedOverrunMinutes)}</strong> beyond their
                estimates.{" "}
              </>
            ) : (
              "No projected project is heading over. "
            )}
            Together the projected projects come to {hours(accuracy.scoredProjectedMinutes)} of{" "}
            {hours(accuracy.scoredEstimatedMinutes)} estimated.
          </p>
        </div>
      ) : (
        <p className="empty-panel">
          No active project can be projected yet
          {accuracy.cannotProjectCount
            ? `: ${accuracy.tasksToEstimate} open task${accuracy.tasksToEstimate === 1 ? " needs" : "s need"} an estimate first.`
            : "."}
        </p>
      )}

      {groups.length ? (
        <div className="estimate-groups">
          <h3>By work group</h3>
          <ul>
            {groups.map((group) => (
              <ActiveGroupRow key={group.groupName} group={group} />
            ))}
          </ul>
        </div>
      ) : null}

      {listed.length ? (
        <div className="estimate-projects">
          <h3>Project by project</h3>
          <div className="table-wrap">
            <table className="data-table estimate-table">
              <thead>
                <tr>
                  <th scope="col">Project</th>
                  <th scope="col">Heading</th>
                  <th scope="col" className="estimate-num">
                    Estimate
                  </th>
                  <th scope="col" className="estimate-num">
                    Logged so far
                  </th>
                  <th scope="col" className="estimate-num">
                    Projected
                  </th>
                  <th scope="col" className="estimate-num">
                    Difference
                  </th>
                  <th scope="col">
                    <span className="visually-hidden">Projected against estimate</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => (
                  <ActiveRow key={row.id} row={row} />
                ))}
              </tbody>
            </table>
          </div>
          {more.length ? (
            <details className="estimate-more">
              <summary>Show {more.length} more</summary>
              <div className="table-wrap">
                <table className="data-table estimate-table">
                  <tbody>
                    {more.map((row) => (
                      <ActiveRow key={row.id} row={row} />
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ) : null}
        </div>
      ) : null}

      {accuracy.noEstimateCount || uncalculatedCount ? (
        <p className="estimate-flagged">
          {[
            accuracy.noEstimateCount === 1
              ? "1 active project has no hours estimate."
              : accuracy.noEstimateCount
                ? `${accuracy.noEstimateCount} active projects have no hours estimate.`
                : "",
            uncalculatedCount === 1
              ? "1 active project hasn't been calculated yet, so it isn't included."
              : uncalculatedCount
                ? `${uncalculatedCount} active projects haven't been calculated yet, so they aren't included.`
                : "",
          ]
            .filter(Boolean)
            .join(" ")}
        </p>
      ) : null}
    </section>
  );
}
