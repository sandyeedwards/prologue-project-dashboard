import { safeReturnTo } from "./authorization";

/** Starts the Teamwork sign-in directly; Teamwork's own login page is the only step people see. */
export const SIGN_IN_START_PATH = "/api/auth/teamwork/start";

/** Counts sign-in round trips so a session that never sticks shows an error instead of looping. */
export const SIGN_IN_ATTEMPTS_COOKIE = "prologue_sign_in_attempts";
export const SIGN_IN_ATTEMPT_WINDOW_SECONDS = 120;
export const MAX_SIGN_IN_ATTEMPTS = 3;

/** Same-origin path that sends a signed-out visitor to Teamwork and back to `returnTo`. */
export function signInPath(returnTo?: string | null, options: { retry?: boolean } = {}): string {
  const params = new URLSearchParams({ returnTo: safeReturnTo(returnTo) });
  if (options.retry) params.set("retry", "1");
  return `${SIGN_IN_START_PATH}?${params.toString()}`;
}

/** Reads the attempt counter; anything unreadable counts as no attempts yet. */
export function parseSignInAttempts(value: string | null | undefined): number {
  const attempts = Number.parseInt(value ?? "", 10);
  return Number.isFinite(attempts) && attempts > 0 ? attempts : 0;
}

/**
 * Client-side router fetches (RSC navigations and prefetches) carry an `rsc` header.
 * They must not follow a redirect to teamwork.com, which fails with a CORS error;
 * answering them without a Flight payload makes the router load the URL as a full page.
 */
export function isRouterFetch(headers: Headers): boolean {
  return headers.has("rsc") || headers.has("next-router-prefetch");
}
