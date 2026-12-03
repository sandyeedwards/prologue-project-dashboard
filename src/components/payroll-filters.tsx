"use client";

import Link from "next/link";
import { useState, type ChangeEvent } from "react";

type Option = [string | null, string];

/**
 * Pay-period filters. Each change applies at once, so the date shown is always the period the
 * summary, table and export use (an edited-but-unapplied date could otherwise export the
 * previous period). Apply stays for keyboard users and if scripts are off.
 */
export function PayrollFilters({
  date,
  ptoOnly,
  employee,
  project,
  employees,
  projects,
}: {
  date: string;
  ptoOnly: boolean;
  employee: string;
  project: string;
  employees: Option[];
  projects: Array<[string, string]>;
}) {
  const [onlyPto, setOnlyPto] = useState(ptoOnly);
  const applyNow = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const form = event.currentTarget.form;
    if (form && event.currentTarget.checkValidity()) form.requestSubmit();
  };

  return (
    <form method="get" className="payroll-filters">
      <label>
        Date within pay period
        <input type="date" name="date" defaultValue={date} required onChange={applyNow} />
      </label>
      <label>
        Time type
        <select
          name="type"
          defaultValue={ptoOnly ? "pto" : "all"}
          onChange={(event) => {
            setOnlyPto(event.currentTarget.value === "pto");
            applyNow(event);
          }}
        >
          <option value="all">All time</option>
          <option value="pto">PTO only</option>
        </select>
      </label>
      <label>
        Employee
        <select name="employee" defaultValue={employee} onChange={applyNow}>
          <option value="">All employees</option>
          {employees
            .filter(([id]) => id)
            .map(([id, name]) => (
              <option key={id} value={id!}>
                {name}
              </option>
            ))}
        </select>
      </label>
      {!onlyPto ? (
        <label>
          Project
          <select name="project" defaultValue={project} onChange={applyNow}>
            <option value="">All projects</option>
            {projects.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <span className="payroll-filters__pto-note">
          PTO is automatically limited to Internal Operations.
        </span>
      )}
      <button className="button button--secondary" type="submit">
        Apply filters
      </button>
      <Link href={ptoOnly ? "/time-reporting/payroll?type=pto" : "/time-reporting/payroll"}>
        Reset to current period
      </Link>
    </form>
  );
}
