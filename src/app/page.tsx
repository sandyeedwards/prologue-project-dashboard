import { redirect } from "next/navigation";
import { PrologueBrand } from "@/components/prologue-brand";
import { getSession } from "@/lib/auth/session";
import { signInPath } from "@/lib/auth/sign-in";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  // Signed-in people go straight to their reports; this page is only the way in.
  const session = await getSession();
  if (session) redirect("/dashboard");

  return (
    <main className="public-home">
      <section className="public-home__card">
        <PrologueBrand subtitle="Project intelligence for Prologue Systems" markHeight={112} />
        <div className="public-home__copy">
          <h1>Prologue’s internal project reporting</h1>
          <p className="lede">
            Project costs, margins and forecasts, hours and payroll, and the weekly All&#8209;Hands,
            kept up to date from Teamwork.
          </p>
          {/* A plain link: the sign-in route redirects to Teamwork, so it needs a full page load. */}
          <a className="button button--primary button--large" href={signInPath("/dashboard")}>
            Sign in
          </a>
          <p className="public-home__note">
            For Prologue Systems employees. Sign in with your Prologue Teamwork account.
          </p>
        </div>
      </section>
    </main>
  );
}
