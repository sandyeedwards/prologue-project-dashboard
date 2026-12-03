import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { safeReturnTo } from "@/lib/auth/authorization";
import { PrologueBrand } from "@/components/prologue-brand";

export const dynamic = "force-dynamic";

/** What went wrong, then what to do about it. */
const errorMessages: Record<string, string> = {
  invalid_state:
    "That sign-in link expired or was already used. Choose Continue with Teamwork again.",
  token_exchange_failed:
    "Teamwork could not finish signing you in. Try again; if it keeps happening, tell an Admin.",
  userinfo_unavailable:
    "Teamwork did not say who you are, so you could not be signed in. Try again; if it keeps happening, tell an Admin.",
  TEAMWORK_INSTALLATION_NOT_ALLOWED:
    "That Teamwork account is not Prologue Systems’. Sign out of Teamwork, then sign in with your Prologue account.",
  TEAMWORK_USER_NOT_ELIGIBLE:
    "This Teamwork account is not an active Prologue employee, so it cannot open the reports. If that is wrong, ask an Admin.",
  DASHBOARD_USER_DISABLED:
    "Your access to the reports is turned off. Ask an Admin to turn it back on.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const session = await getSession();
  if (session) redirect("/dashboard");
  const params = await searchParams;
  const returnTo = safeReturnTo(params.returnTo);
  const loginUrl = `/api/auth/teamwork/start?returnTo=${encodeURIComponent(returnTo)}`;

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
          <h1 className="auth-card__title">Sign in</h1>
          <p className="lede">
            Use your Prologue Teamwork account. The reports only read from Teamwork; signing in
            changes nothing there.
          </p>
          {params.error ? (
            <p className="notice notice--error" role="alert">
              {errorMessages[params.error] ??
                "Sign-in could not be completed. Try again; if it keeps happening, tell an Admin."}
            </p>
          ) : null}
          {params.signedOut ? (
            <p className="notice" role="status">
              You are signed out.
            </p>
          ) : null}
          <Link className="button button--primary button--large" href={loginUrl}>
            Continue with Teamwork
          </Link>
        </div>
      </section>
    </main>
  );
}
