"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition, type ReactNode } from "react";

const TYPING_PAUSE_MS = 250;

/**
 * A GET filter form that applies as you choose (shared rules: filters are live, no Apply button).
 * Dropdowns apply at once; the search box applies after a short pause in typing. Enter still
 * applies straight away, and without scripts the form works as a normal GET form.
 */
export function LiveFilterForm({
  action,
  className,
  children,
}: {
  action: string;
  className?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const typingTimer = useRef<number | undefined>(undefined);
  const [pending, startTransition] = useTransition();

  useEffect(() => () => window.clearTimeout(typingTimer.current), []);

  const apply = (form: HTMLFormElement) => {
    window.clearTimeout(typingTimer.current);
    const params = new URLSearchParams();
    for (const [key, value] of new FormData(form)) {
      if (typeof value === "string" && value !== "") params.append(key, value);
    }
    const query = params.toString();
    startTransition(() => {
      router.replace(query ? `${action}?${query}` : action, { scroll: false });
    });
  };

  return (
    <form
      className={className}
      method="get"
      action={action}
      aria-busy={pending}
      onSubmit={(event) => {
        event.preventDefault();
        apply(event.currentTarget);
      }}
      onChange={(event) => {
        if (event.target instanceof HTMLSelectElement) apply(event.currentTarget);
      }}
      onInput={(event) => {
        const field = event.target;
        if (!(field instanceof HTMLInputElement) || field.type === "hidden") return;
        const form = event.currentTarget;
        window.clearTimeout(typingTimer.current);
        typingTimer.current = window.setTimeout(() => apply(form), TYPING_PAUSE_MS);
      }}
    >
      {children}
    </form>
  );
}
