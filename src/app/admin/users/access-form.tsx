"use client";

import { useActionState, useId, useState, type FormEvent } from "react";
import { saveUserAccess, type UserAccessFormState } from "./actions";

const ROLE_LABEL = { VIEWER: "Viewer", MANAGER: "Manager", ADMIN: "Admin" } as const;
type Role = keyof typeof ROLE_LABEL;

function describe(role: Role, active: boolean): string {
  return active ? ROLE_LABEL[role] : `${ROLE_LABEL[role]}, disabled`;
}

/**
 * One person's access. Save only enables once something changed (marked "Unsaved"), Admin and
 * Disabled changes ask for confirmation, and the result shows in the row.
 */
export function UserAccessForm({
  userId,
  name,
  role,
  isActive,
  isSelf,
  isOnlyAdmin,
}: {
  userId: string;
  name: string;
  role: Role;
  isActive: boolean;
  isSelf: boolean;
  /** The only active Admin: their own access cannot be lowered. */
  isOnlyAdmin: boolean;
}) {
  const [state, action, pending] = useActionState<UserAccessFormState, FormData>(saveUserAccess, {
    status: "idle",
  });
  const [nextRole, setNextRole] = useState<Role>(role);
  const [nextActive, setNextActive] = useState(isActive);
  const [baseline, setBaseline] = useState({ role, isActive });
  // A save refreshes the page data; the new saved values become the baseline.
  if (baseline.role !== role || baseline.isActive !== isActive) {
    setBaseline({ role, isActive });
    setNextRole(role);
    setNextActive(isActive);
  }
  const dirty = nextRole !== role || nextActive !== isActive;
  const noteId = useId();
  const messageId = useId();

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    const touchesAdmin = (role === "ADMIN") !== (nextRole === "ADMIN");
    const disabling = isActive && !nextActive;
    if (!touchesAdmin && !disabling) return;
    const lines = [
      disabling
        ? `Disable ${name}? They are signed out now and cannot sign in until re-enabled.`
        : nextRole === "ADMIN"
          ? `Make ${name} an Admin? They will see Reporting Issues and every Admin page.`
          : `Remove Admin access from ${name}? They will lose Reporting Issues and the Admin pages.`,
      isSelf ? "This is your own account." : "",
    ].filter(Boolean);
    if (!window.confirm(lines.join("\n\n"))) event.preventDefault();
  };

  return (
    <form
      className="user-access-form"
      action={action}
      onSubmit={onSubmit}
      aria-describedby={isSelf && isOnlyAdmin ? noteId : undefined}
    >
      <input name="userId" type="hidden" value={userId} />
      <select
        name="role"
        value={nextRole}
        onChange={(event) => setNextRole(event.currentTarget.value as Role)}
        aria-label={`${name} role`}
      >
        <option value="VIEWER">Viewer</option>
        <option value="MANAGER">Manager</option>
        <option value="ADMIN">Admin</option>
      </select>
      <select
        name="isActive"
        value={String(nextActive)}
        onChange={(event) => setNextActive(event.currentTarget.value === "true")}
        aria-label={`${name} access`}
      >
        <option value="true">Active</option>
        <option value="false">Disabled (signs out)</option>
      </select>
      <button
        className="button button--secondary"
        type="submit"
        disabled={!dirty || pending}
        aria-label={`Save access for ${name}`}
      >
        {pending ? "Saving…" : "Save"}
      </button>

      {dirty ? (
        <span className="user-access-form__unsaved">
          Unsaved: {describe(role, isActive)} → {describe(nextRole, nextActive)}{" "}
          <button
            type="button"
            className="user-access-form__reset"
            onClick={() => {
              setNextRole(role);
              setNextActive(isActive);
            }}
          >
            Reset
          </button>
        </span>
      ) : null}
      {isSelf && isOnlyAdmin ? (
        <small id={noteId} className="user-access-form__note">
          You are the only active Admin; make someone else Admin before changing your access.
        </small>
      ) : null}
      <p
        id={messageId}
        className={`user-access-form__message user-access-form__message--${state.status}`}
        role={state.status === "error" ? "alert" : "status"}
      >
        {state.status === "idle" ? "" : state.message}
      </p>
    </form>
  );
}
