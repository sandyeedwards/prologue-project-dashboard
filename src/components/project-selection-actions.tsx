"use client";

import { useEffect, useState } from "react";

/**
 * Compare and Combine for the project selection form. They stay disabled until at least one
 * project is ticked, so the page never round-trips just to say "select a project".
 */
export function ProjectSelectionActions({
  formId,
  initialCount,
  compareLimit,
  combineLimit,
}: {
  formId: string;
  initialCount: number;
  compareLimit: number;
  combineLimit: number;
}) {
  const [count, setCount] = useState(initialCount);

  useEffect(() => {
    const form = document.getElementById(formId);
    if (!form) return;
    const update = () => {
      const ids = [...form.querySelectorAll<HTMLInputElement>('input[name="project"]')]
        .filter((input) => input.type !== "checkbox" || input.checked)
        .map((input) => input.value);
      setCount(new Set(ids).size);
    };
    form.addEventListener("change", update);
    update();
    return () => form.removeEventListener("change", update);
  }, [formId]);

  const none = count === 0;
  return (
    <div className="selection-action-bar__buttons">
      <button
        className="button button--secondary"
        type="submit"
        form={formId}
        name="action"
        value="compare"
        disabled={none}
        title={none ? "Select projects first" : undefined}
      >
        Compare selected
        <small>Up to {compareLimit} projects</small>
      </button>
      <button
        className="button button--primary"
        type="submit"
        form={formId}
        name="action"
        value="combine"
        disabled={none}
        title={none ? "Select projects first" : undefined}
      >
        Build combined report
        <small>Up to {combineLimit} projects</small>
      </button>
      {none ? <small className="selection-action-bar__hint">Select projects first</small> : null}
    </div>
  );
}
