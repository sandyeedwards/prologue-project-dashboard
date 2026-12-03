"use client";

import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="shell app-state app-state--error">
      <section role="alert">
        <h1>This page could not load</h1>
        <p>
          Something went wrong while preparing it. Nothing in Teamwork or the reports was changed.
          Try again; if it keeps happening, tell an Admin
          {error.digest ? " and give them the reference below" : ""}.
        </p>
        <div className="app-state__actions">
          <button className="button button--primary" type="button" onClick={() => reset()}>
            Try again
          </button>
          <Link className="button button--secondary" href="/dashboard">
            Go to Company Overview
          </Link>
        </div>
        {error.digest ? (
          <p className="app-state__reference">
            Reference: <code>{error.digest}</code>
          </p>
        ) : null}
      </section>
    </main>
  );
}
