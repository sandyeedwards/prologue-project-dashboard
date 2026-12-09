import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "./src/lib/auth/constants";
import { signInPath } from "./src/lib/auth/sign-in";

const protectedPrefixes = ["/dashboard", "/projects", "/compare", "/manager", "/admin"];

export default function proxy(request: NextRequest) {
  const protectedRoute = protectedPrefixes.some((prefix) =>
    request.nextUrl.pathname.startsWith(prefix),
  );
  if (protectedRoute && !request.cookies.get(SESSION_COOKIE_NAME)?.value) {
    const returnTo = `${request.nextUrl.pathname}${request.nextUrl.search}`;
    return NextResponse.redirect(new URL(signInPath(returnTo), request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/projects/:path*",
    "/compare/:path*",
    "/manager/:path*",
    "/admin/:path*",
  ],
};
