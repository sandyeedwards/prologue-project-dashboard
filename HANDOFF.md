# Handoff: Prologue Reporting Dashboard design work (Dec 7, 2026)

## 1. Goal

Polish the internal reporting dashboard page by page so leadership trusts it in the Monday All-Hands and project reviews: plain wording, honest missing values, a clearer All-Hands meeting form, a simple "is hosting making money" view. Presentation only unless a real bug is found.

## 2. State

- Done and merged to develop/main: page-by-page review (#85), wording pass (#87), Overview/All-Hands split (#88), Benaco bill start (#90), Hosting Today (#92), active projects on Overview (#93), All-Hands form to shared design rules (#94).
- Open, not merged: PR #95 `fix/how-to-read-popup` (info pop-up for "How to read this report", smaller gap before Utilization, "Billable % not set" wording). Working tree clean; branch pushed.
- Not started: moving the whole dashboard to the shared palette (see Open problems); hosting term history plan (on hold).

## 3. Changed files (this stretch, on #95)

- src/components/meeting-workspace.tsx: `MeetingWorkspace` notes section is now a native `popover` opened by an info button (`howToId` via `useId`).
- src/app/mmm/mmm.module.css: `.howToRow`, `.infoButton`, `.howToPopover.howToPopover` (doubled class beats `.report-section` margins so it centres).
- src/app/all-hands/all-hands.module.css: `.outstanding > .mmm-report { padding-bottom: 0 }`.
- src/app/all-hands/sections.tsx: `Utilization` team line wording when billable % is null.

## 4. Decisions

- Follow D:\Scripts\DESIGN.md (shared rules for all Prologue apps): status in words + Lucide icon, Action Blue #0064C6 = "you can act here", Brand Blue #018CD2 = focus/progress, red only for overdue/errors, no status tints/pills/card shadows, "Not set" for missing values. Owner chose this over amber/green on Dec 7.
- All-Hands is the Monday meeting; Company Overview = active projects summary + forecast + compact active-projects list (`compact` prop on `MeetingWorkspace`).
- "Nothing this week" is an ordinary list item; `carryForward` in src/lib/all-hands/agenda.ts skips it (`NOTHING_THIS_WEEK`).
- Finish while presenting marks the current week held without locking (`markMeetingHeld(week, { lock: false })`).
- Hosting reporting starts Jan 2025 (`HOSTING_REPORT_START`); Hosting Today uses instance contract prices, not NavVis bills.

## 5. Ruled out

- Amber/green status colours on All-Hands (breaks shared rules).
- Hiding "test" notes (real saved data); generated recap ("Email summary to team" exists).
- Reading Hosting Manager data directly (desktop app, local encrypted SQLite); plan in ../notes/hosting-term-history-plan.md is ON HOLD until HubSpot data is ported into the Hosting Manager.
- Section owners, reminders, parking lot, action-item owners/age: need a notes-schema change; deferred.

## 6. Owner constraints

- Short answers with a recommendation. Commit/push per approved step; owner opens and merges PRs (I open them via Chrome when asked; `gh` is not installed).
- Never write to production, run migrations/sync against prod, or touch secrets. Read-only to Teamwork/HubSpot. New Drizzle migration for any DB change.
- Don't change data, calculations or saving unless it's a real bug, and say so first. Don't remove a metric without asking.

## 7. Open problems

- Dashboard-wide tokens still use retired blue #1f5fbf (src/app/design-system.css `--ds-accent`, globals.css, mmm/hosting CSS). Work-group chart uses red for "over estimate" (shared rules: charts use Action Blue/Navy/grey). Separate migration pass, not started.
- `npm run lint`: 0 errors, 93 warnings (pre-existing, not from this work).
- All-Hands held-on-Finish and notes autosave verified locally only. UNVERIFIED in production.

## 8. Runtime state

- Dev server: preview config "page-review-dev" in D:\Scripts\Reporting Dashboard\.claude\launch.json (port 3000). Turbopack often crashes with os error 1224/5 file locks after branch switches: stop it, `rm -rf .next/dev`, start again.
- Local DB: Docker Postgres `prologue_dashboard` (.env DATABASE_URL). Data ends ~Jul 31 2026; test weeks Nov 30, Dec 28 2026 and Jan 4 2027 have test notes/held state.
- Browser pane login expires; ask the owner to sign in (never enter credentials).

## 9. Read first

- D:\Scripts\DESIGN.md: the shared design rules every UI change must follow.
- src/components/all-hands-workspace.tsx: the All-Hands form (states, suggestions, confetti, presenting).
- src/components/meeting-workspace.tsx: active-projects list used by Overview (`compact`) and All-Hands.
- src/app/all-hands/all-hands.module.css: All-Hands styles; shared-rules block near the end.
- src/lib/hosting/today.ts: Hosting Today run-rate maths.

## 10. Next step

Ask the owner whether #95 is merged; then offer the shared-palette migration (replace #1f5fbf tokens app-wide, quiet the chart colours) as its own branch from develop.

## 11. Done check

`npm run typecheck && npm run lint && npm test` (expect 0 type errors, 0 lint errors, 557+ tests passing), then check the changed page in the browser pane in light and dark.

## 12. Verify before trusting

- That #95 merged and develop includes it (`git log origin/develop --oneline -5`).
- Hosting Today figures against current production HubSpot data. UNVERIFIED (local data only).
- Production All-Hands saves (notes "Last saved…", Finish → held, notes still editable). UNVERIFIED.
