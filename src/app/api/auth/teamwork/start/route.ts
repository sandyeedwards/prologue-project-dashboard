import { NextRequest, NextResponse } from "next/server";
import { safeReturnTo } from "@/lib/auth/authorization";
import { applicationUrl } from "@/lib/app-url";
import {
  isRouterFetch,
  MAX_SIGN_IN_ATTEMPTS,
  parseSignInAttempts,
  SIGN_IN_ATTEMPT_WINDOW_SECONDS,
  SIGN_IN_ATTEMPTS_COOKIE,
} from "@/lib/auth/sign-in";
import { createOauthState, oauthConfig } from "@/lib/teamwork/oauth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  // A client-side navigation reached here (a page redirected while signed out).
  // Reply without a Flight payload so the router reloads this URL as a full page,
  // which can then follow the redirect to Teamwork.
  if (isRouterFetch(request.headers)) {
    return new NextResponse(null, { status: 204, headers: { "cache-control": "no-store" } });
  }

  const searchParams = request.nextUrl.searchParams;
  const returnTo = safeReturnTo(searchParams.get("returnTo"));
  const attempts =
    searchParams.get("retry") === "1"
      ? 0
      : parseSignInAttempts(request.cookies.get(SIGN_IN_ATTEMPTS_COOKIE)?.value);
  if (attempts >= MAX_SIGN_IN_ATTEMPTS) {
    // Signed in at Teamwork several times in a row but the session never held: stop the loop.
    const login = applicationUrl(
      `/login?error=sign_in_loop&returnTo=${encodeURIComponent(returnTo)}`,
      request.url,
    );
    const response = NextResponse.redirect(login);
    response.cookies.delete(SIGN_IN_ATTEMPTS_COOKIE);
    return response;
  }

  const { clientId, redirectUri } = oauthConfig();
  const state = await createOauthState({ purpose: "LOGIN", returnTo });
  const login = new URL("https://prologuesystems.teamwork.com/launchpad/login");
  login.searchParams.set("client_id", clientId);
  login.searchParams.set("redirect_uri", redirectUri);
  login.searchParams.set("state", state);
  const response = NextResponse.redirect(login);
  response.headers.set("cache-control", "no-store");
  response.cookies.set(SIGN_IN_ATTEMPTS_COOKIE, String(attempts + 1), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SIGN_IN_ATTEMPT_WINDOW_SECONDS,
  });
  return response;
}
