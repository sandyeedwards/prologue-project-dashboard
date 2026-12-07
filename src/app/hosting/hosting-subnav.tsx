import Link from "next/link";

/** Hosting sections: today's run rate, and revenue and costs over time. */
export function HostingSubnav({ current }: { current: "today" | "history" }) {
  const item = (key: "today" | "history") =>
    `time-reporting-subnav__item${current === key ? " time-reporting-subnav__item--active" : ""}`;
  return (
    <nav className="time-reporting-subnav" aria-label="Hosting sections">
      <Link
        href="/hosting/today"
        className={item("today")}
        aria-current={current === "today" ? "page" : undefined}
      >
        <strong>Today</strong>
        <span>Making money right now?</span>
      </Link>
      <Link
        href="/hosting"
        className={item("history")}
        aria-current={current === "history" ? "page" : undefined}
      >
        <strong>Over time</strong>
        <span>Revenue, costs and renewals</span>
      </Link>
    </nav>
  );
}
