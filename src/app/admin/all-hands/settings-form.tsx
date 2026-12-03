"use client";

import { startTransition, useActionState, type FormEvent, type ReactNode } from "react";
import { saveAllHandsSettingsForm, type AllHandsSettingsFormState } from "./actions";

/** Which sections have edits, from each field's saved (default) value. */
function changedSections(form: HTMLFormElement): string[] {
  const sections = new Set<string>();
  for (const element of Array.from(form.elements)) {
    const section = (element as HTMLElement).dataset.section;
    if (!section) continue;
    if (element instanceof HTMLInputElement) {
      const changed =
        element.type === "checkbox"
          ? element.checked !== element.defaultChecked
          : element.value !== element.defaultValue;
      if (changed) sections.add(section);
    } else if (element instanceof HTMLTextAreaElement && element.value !== element.defaultValue) {
      sections.add(section);
    }
  }
  return [...sections];
}

/**
 * All-Hands settings form. Asks before saving (the settings change the All-Hands page for everyone),
 * names what changed, and shows the result beside the button; a failure keeps every edit.
 */
export function AllHandsSettingsForm({ children }: { children: ReactNode }) {
  const [state, action, pending] = useActionState<AllHandsSettingsFormState, FormData>(
    saveAllHandsSettingsForm,
    { status: "idle" },
  );

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    // Submitted by hand so a failed save does not reset the form.
    event.preventDefault();
    const form = event.currentTarget;
    const changed = changedSections(form);
    if (changed.length === 0) {
      window.alert("Nothing has changed yet.");
      return;
    }
    const confirmed = window.confirm(
      `Save changes to ${changed.join(", ")}?\n\nThe All-Hands page uses them for everyone straight away.`,
    );
    if (!confirmed) return;
    const data = new FormData(form);
    startTransition(() => action(data));
  };

  return (
    <form className="all-hands-settings" onSubmit={onSubmit}>
      {children}
      <div className="all-hands-settings__save">
        <button className="button button--primary" type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save All-Hands settings"}
        </button>
        <p
          className={`all-hands-settings__message all-hands-settings__message--${state.status}`}
          role={state.status === "error" ? "alert" : "status"}
        >
          {state.status === "idle" ? "" : state.message}
        </p>
      </div>
    </form>
  );
}
