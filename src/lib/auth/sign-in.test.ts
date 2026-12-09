import { describe, expect, it } from "vitest";
import { isRouterFetch, parseSignInAttempts, signInPath } from "./sign-in";

describe("signInPath", () => {
  it("goes straight to the Teamwork start route and keeps the page asked for", () => {
    expect(signInPath("/all-hands?week=2026-12-07")).toBe(
      "/api/auth/teamwork/start?returnTo=%2Fall-hands%3Fweek%3D2026-12-07",
    );
    expect(signInPath("/dashboard", { retry: true })).toBe(
      "/api/auth/teamwork/start?returnTo=%2Fdashboard&retry=1",
    );
  });

  it("never returns to another site", () => {
    expect(signInPath("https://example.com")).toBe(
      "/api/auth/teamwork/start?returnTo=%2Fdashboard",
    );
    expect(signInPath("//example.com/x")).toBe("/api/auth/teamwork/start?returnTo=%2Fdashboard");
    expect(signInPath(undefined)).toBe("/api/auth/teamwork/start?returnTo=%2Fdashboard");
  });
});

describe("parseSignInAttempts", () => {
  it("treats missing or bad values as no attempts", () => {
    expect(parseSignInAttempts(undefined)).toBe(0);
    expect(parseSignInAttempts("nope")).toBe(0);
    expect(parseSignInAttempts("-2")).toBe(0);
    expect(parseSignInAttempts("2")).toBe(2);
  });
});

describe("isRouterFetch", () => {
  it("spots client-side router requests", () => {
    expect(isRouterFetch(new Headers({ rsc: "1" }))).toBe(true);
    expect(isRouterFetch(new Headers({ "next-router-prefetch": "1" }))).toBe(true);
    expect(isRouterFetch(new Headers({ accept: "text/html" }))).toBe(false);
  });
});
