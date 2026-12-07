import Link from "next/link";
import styles from "./hosting-subnav.module.css";

/** Hosting sections: today's run rate, and revenue and costs over time. */
export function HostingSubnav({ current }: { current: "today" | "history" }) {
  return (
    <nav className={styles.subnav} aria-label="Hosting sections">
      <Link
        href="/hosting/today"
        className={styles.item}
        aria-current={current === "today" ? "page" : undefined}
      >
        <strong>Today</strong>
        <span>Making money right now?</span>
      </Link>
      <Link
        href="/hosting"
        className={styles.item}
        aria-current={current === "history" ? "page" : undefined}
      >
        <strong>Over time</strong>
        <span>Revenue, costs and renewals</span>
      </Link>
    </nav>
  );
}
