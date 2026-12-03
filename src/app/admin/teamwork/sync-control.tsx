"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

type SyncResult = {
  status?: string;
  totals?: {
    read: number;
    created: number;
    updated: number;
    skipped: number;
  };
  datasets?: {
    timeEntries?: {
      read: number;
      created: number;
      updated: number;
      skipped: number;
    };
  };
  error?: string;
};

type Outcome =
  | { tone: "running"; text: string }
  | { tone: "good" | "watch"; text: string; detail?: string }
  | { tone: "bad"; text: string; detail: string };

const count = (value: number) => value.toLocaleString("en-US");

/**
 * Start a sync by hand. It asks first (a sync takes several minutes and the scheduled one may be
 * close), then says in a sentence how it went; the raw numbers sit under "Details".
 */
export function TeamworkSyncControl({
  disabled = false,
  nextSync,
}: {
  disabled?: boolean;
  /** When the next automatic sync runs, already formatted. */
  nextSync: string;
}) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();

  async function runSync() {
    const confirmed = window.confirm(
      `Start a Teamwork sync now? It refreshes Teamwork, the financial sources and every report, and takes several minutes.\n\nThe next automatic sync is ${nextSync}.`,
    );
    if (!confirmed) return;

    setRunning(true);
    setOutcome({
      tone: "running",
      text: "Syncing Teamwork, the financial sources and the reports. This takes several minutes; you can leave this page open.",
    });

    try {
      const response = await fetch("/api/teamwork/sync", { method: "POST" });
      const result = (await response.json()) as SyncResult;

      if (!response.ok) {
        throw new Error(result.error ?? `Sync failed with status ${response.status}.`);
      }

      const totals = result.totals;
      const timeEntries = result.datasets?.timeEntries;
      const detail = [
        totals ? `${count(totals.read)} records read.` : undefined,
        timeEntries
          ? `Time entries: ${count(timeEntries.created)} new, ${count(timeEntries.updated)} updated, ${count(timeEntries.skipped)} skipped.`
          : undefined,
      ]
        .filter(Boolean)
        .join(" ");

      const warned = result.status === "SUCCEEDED_WITH_WARNINGS";
      setOutcome({
        tone: warned ? "watch" : "good",
        text: warned
          ? "Sync finished with warnings. Reports are updated; check what needs attention."
          : "Sync finished. Reports are up to date.",
        detail: detail || undefined,
      });
      router.refresh();
    } catch (error) {
      setOutcome({
        tone: "bad",
        text: "Sync failed. Reports still show the last successful import. Try again, or tell the developer if it keeps failing.",
        detail: error instanceof Error ? error.message : String(error),
      });
      router.refresh();
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="teamwork-sync">
      <div className="teamwork-sync__row">
        <button
          className="button button--primary"
          type="button"
          disabled={disabled || running}
          onClick={runSync}
        >
          {running ? "Syncing Teamwork…" : "Sync Teamwork now"}
        </button>
        {disabled ? (
          <span className="teamwork-sync__hint">Connect Teamwork before syncing.</span>
        ) : (
          <span className="teamwork-sync__hint">Only needed if you can’t wait for {nextSync}.</span>
        )}
      </div>
      {/* Always present, so screen readers hear each change. */}
      <div
        className={`teamwork-sync__outcome${outcome ? ` sync-tone--${outcome.tone}` : ""}`}
        role={outcome?.tone === "bad" ? "alert" : "status"}
        aria-live="polite"
      >
        {outcome ? (
          <>
            <p>
              {outcome.text}
              {outcome.tone === "watch" ? (
                <>
                  {" "}
                  <Link href="/teamwork-issues">Open Reporting Issues</Link>
                </>
              ) : null}
            </p>
            {"detail" in outcome && outcome.detail ? (
              <details>
                <summary>Details</summary>
                <p>{outcome.detail}</p>
              </details>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
