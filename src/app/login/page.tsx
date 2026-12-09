import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { safeReturnTo } from "@/lib/auth/authorization";
import { signInPath } from "@/lib/auth/sign-in";
import { PrologueBrand } from "@/components/prologue-brand";

export const dynamic = "force-dynamic";

/** What went wrong, then what to do about it. */
const errorMessages: Record<string, string> = {
  invalid_state: "That sign-in link expired or was already used. Try again.",
  token_exchange_failed:
    "Teamwork could not finish signing you in. Try again; if it keeps happening, tell an Admin.",
  userinfo_unavailable:
    "Teamwork did not say who you are, so you could not be signed in. Try again; if it keeps happening, tell an Admin.",
  TEAMWORK_INSTALLATION_NOT_ALLOWED:
    "That Teamwork account is not Prologue Systems’. Sign out of Teamwork, then sign in with your Prologue account.",
  TEAMWORK_USER_NOT_ELIGIBLE:
    "This Teamwork account is not an active Prologue employee, so it cannot open the reports. If that is wrong, ask an Admin.",
  sign_in_loop:
    "You signed in to Teamwork, but the reports could not keep you signed in. Try again; if it keeps happening, tell an Admin.",
  DASHBOARD_USER_DISABLED:
    "Your access to the reports is turned off. Ask an Admin to turn it back on.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const returnTo = safeReturnTo(params.returnTo);
  const session = await getSession();
  if (session) redirect(returnTo);
  // This page is only for errors and signing out; otherwise go straight to Teamwork.
  if (!params.error && !params.signedOut) redirect(signInPath(returnTo));
  const retryUrl = signInPath(returnTo, { retry: true });

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <div className="auth-card__brand-panel">
          <PrologueBrand subtitle="Internal project intelligence" markHeight={104} />
          <p>
            Project costs, margins and forecasts, hours and payroll, and the weekly All&#8209;Hands,
            for Prologue Systems employees.
          </p>
        </div>
        <div className="auth-card__content">
          <h1 className="auth-card__title">
            {params.error ? "Could not sign you in" : "Signed out"}
          </h1>
          {params.error ? (
            <p className="notice notice--error" role="alert">
              {errorMessages[params.error] ??
                "Sign-in could not be completed. Try again; if it keeps happening, tell an Admin."}
            </p>
          ) : (
            <p className="notice" role="status">
              You are signed out.
            </p>
          )}
          <p className="lede">
            Sign in with your Prologue Teamwork account. The reports only read from Teamwork;
            signing in changes nothing there.
          </p>
          {/* A plain link: the sign-in route redirects to Teamwork, so it needs a full page load. */}
          <a className="button button--primary button--large" href={retryUrl}>
            {params.error ? "Try again" : "Sign in again"}
          </a>
        </div>
      </section>
    </main>
  );
}
