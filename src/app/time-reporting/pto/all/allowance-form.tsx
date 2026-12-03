"use client";

import { useActionState, useId } from "react";
import { savePtoAllowance, type PtoAllowanceFormState } from "./actions";

/**
 * One employee's allowance editor. The field is required and capped like the server rule, the
 * button says "Saving…" while pending, and the result (saved or why not) is announced beside it.
 */
export function PtoAllowanceForm({
  personId,
  personName,
  calendarYear,
  defaultDays,
}: {
  personId: string;
  personName: string;
  calendarYear: number;
  defaultDays: string;
}) {
  const [state, action, pending] = useActionState<PtoAllowanceFormState, FormData>(
    savePtoAllowance,
    { status: "idle" },
  );
  const inputId = useId();
  const messageId = useId();

  return (
    <form className="pto-admin-card__editor" action={action}>
      <input type="hidden" name="personId" value={personId} />
      <input type="hidden" name="calendarYear" value={calendarYear} />

      <div className="pto-admin-card__field">
        <label htmlFor={inputId}>Annual allowance</label>
        <span>
          <input
            id={inputId}
            type="number"
            name="allowanceDays"
            min="0"
            max="1250"
            step="0.5"
            inputMode="decimal"
            required
            defaultValue={defaultDays}
            aria-describedby={messageId}
            aria-invalid={state.status === "error" ? true : undefined}
          />
          <small>days (8h/day)</small>
        </span>
      </div>

      <button
        className="button button--primary button--compact"
        type="submit"
        disabled={pending}
        aria-label={`Save allowance for ${personName}`}
      >
        {pending ? "Saving…" : "Save allowance"}
      </button>

      <p
        id={messageId}
        className={`pto-admin-card__message pto-admin-card__message--${state.status}`}
        role={state.status === "error" ? "alert" : "status"}
      >
        {state.status === "idle" ? "" : state.message}
      </p>
    </form>
  );
}
