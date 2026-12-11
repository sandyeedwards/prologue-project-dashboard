"use client";

import { useId, useState, type ReactNode } from "react";

/**
 * On phones, folds a filter panel behind one "Filters" button so the results start near the top.
 * On wider screens the button is hidden and the panel always shows (see .phone-filter-fold CSS).
 * Starts open when filters are already applied, so they stay visible.
 */
export function PhoneFilterFold({
  activeCount,
  children,
}: {
  activeCount: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(activeCount > 0);
  const bodyId = useId();
  return (
    <div className={`phone-filter-fold${open ? " phone-filter-fold--open" : ""}`}>
      <button
        type="button"
        className="button button--secondary phone-filter-fold__toggle"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Hide filters" : "Filters"}
        {activeCount > 0 ? ` · ${activeCount} on` : ""}
      </button>
      <div id={bodyId} className="phone-filter-fold__body">
        {children}
      </div>
    </div>
  );
}
