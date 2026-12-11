import Link from "next/link";

/**
 * The Time & Payroll section tabs, shared by Overview, My PTO, All PTO and Payroll so they stay
 * the same everywhere. All PTO and Payroll are admin pages, so only admins see those tabs.
 */
type Section = "overview" | "my-pto" | "all-pto" | "payroll";

const TABS: ReadonlyArray<{
  key: Section;
  href: string;
  label: string;
  detail: string;
  adminOnly?: boolean;
}> = [
  {
    key: "overview",
    href: "/time-reporting",
    label: "Overview",
    detail: "Utilization & employee time",
  },
  { key: "my-pto", href: "/time-reporting/pto", label: "My PTO", detail: "My annual PTO balance" },
  {
    key: "all-pto",
    href: "/time-reporting/pto/all",
    label: "All PTO",
    detail: "Balances & allowances",
    adminOnly: true,
  },
  {
    key: "payroll",
    href: "/time-reporting/payroll",
    label: "Payroll",
    detail: "Pay-period export",
    adminOnly: true,
  },
];

export function TimeReportingSubnav({ active, isAdmin }: { active: Section; isAdmin: boolean }) {
  return (
    <nav className="time-reporting-subnav" aria-label="Time & Payroll sections">
      {TABS.filter((tab) => isAdmin || !tab.adminOnly).map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          className={`time-reporting-subnav__item${tab.key === active ? " time-reporting-subnav__item--active" : ""}`}
          aria-current={tab.key === active ? "page" : undefined}
        >
          <strong>{tab.label}</strong>
          <span>{tab.detail}</span>
        </Link>
      ))}
    </nav>
  );
}
