# Handoff: Prologue Reporting Dashboard design work (Dec 7, 2026, after #100)

## 1. Goal

Polish the internal reporting dashboard so leadership trusts it in the Monday All-Hands and project reviews: plain wording, honest missing values, a clear All-Hands meeting form, a simple "is hosting making money" view, and one look shared with the other Prologue apps (D:\Scripts\DESIGN.md). Presentation only unless a real bug is found.

## 2. State

- Done and merged to develop: page-by-page review (#85), wording pass (#87), Overview/All-Hands split (#88), Benaco bill start (#90), Hosting Today (#92), active projects on Overview (#93), All-Hands form to shared rules (#94), How-to-read pop-up (#95), CLAUDE.md + this handoff (#97), shared palette (#98), handoff update (#99), neutral tokens (#100).
- main was last updated from develop at #91; #92 to #100 are on develop only. Releasing develop to main is the owner's call.
- The palette migration is complete for text, borders, charts, status and card surfaces. Not started: Poppins headings and the other items in Open problems; hosting term history plan (on hold).

## 3. What #98 changed (three commits)

- 0ad912a tokens: src/app/design-system.css `--ds-accent` Action Blue #0064C6 (hover #00529F, tint #E7F3FB), new `--ds-brand-blue` #018CD2 (focus ring, progress, nav marker), new `--ds-border-input` #7C8696, `--ds-shadow: none` (flat cards). Retired #1f5fbf and stray blues point at tokens. Title cards lost their side stripe. Selected view switches (Hosting, Time & Payroll, Reporting Issues) use the selected-chip style.
- 8b21e64 charts: `--ds-series-*` tokens follow "Charts Stay Quiet": revenue/billable Action Blue, cost/office Navy, profit/non-billable Ink Muted, remaining = lighter hatch, loss = sparse Ink Muted hatch with minus sign. Work-group chart (src/app/mmm/mmm.module.css) and hosting charts use the tokens. Dark values in src/app/design-dark.css `:root[data-theme="dark"]`.
- 3968576 status: `--ds-good`/`--ds-warn` are Ink Secondary, no tint. A "Status follows the shared rules" block and a chart-tone block at the end of design-system.css make badges plain words with their shape, margin bands a grey ramp, status dots neutral. Hosting Today verdict is a plain card (src/app/hosting/today/today.module.css). Overdue Red only for overdue counts and errors. Chart descriptions no longer name colours.

## 3b. What #100 changed (a087122)

- About 140 navy-tinted grey text colours in globals.css and prologue-refinement.css now use `--ds-text`, `--ds-text-secondary` or `--ds-text-muted`, and about 200 grey-blue borders use `--ds-border` or `--ds-border-strong`, picked by lightness. Skipped: navy header and navigation, sign-in, presenter view, `data-theme` dark-only rules, light text on dark tooltips.
- 64 hard-coded card shadows removed; menus, pop-overs, tooltips and help panels use `--ds-shadow-raised` (now DESIGN.md Float, navy at 8%).
- Metric cards: no tinted gradients, accent borders, `::before` top stripes or inset stripes (block near the end of design-system.css).
- Loss figures, over-estimate hours and Hosting "renews soon" are ink; `--navy` text uses are `--ds-text`.

## 4. Decisions

- Follow D:\Scripts\DESIGN.md: status in words + shape/icon in Ink Secondary, Action Blue = "you can act here", Brand Blue = focus/progress, red only for overdue/errors, no status tints/pills/stripes/card shadows, "Not set" for missing values.
- Chart mapping above is the house standard; keep new charts on the `--ds-series-*` tokens, never hex.
- Selected switches look like selected filter chips (Blue Tint, Action Blue text and border); dark mode keeps their text light.
- Dark mode stays the dashboard's own (DESIGN.md Known Gap); dark values were only adjusted so the new tokens stay legible.
- All-Hands is the Monday meeting; Company Overview = active projects summary + forecast + compact active-projects list (`compact` on `MeetingWorkspace`).
- Hosting reporting starts Jan 2025 (`HOSTING_REPORT_START`); Hosting Today uses instance contract prices, not NavVis bills.

## 5. Ruled out

- Amber/green status colours anywhere (breaks shared rules).
- Re-running scripts/dark-theme.mjs for this work: hand-edited src/app/design-dark.generated.css instead to keep the diff small.
- Reading Hosting Manager data directly; ../notes/hosting-term-history-plan.md is ON HOLD until HubSpot data is ported into the Hosting Manager.
- Section owners, reminders, parking lot, action-item owners: need a notes-schema change; deferred.

## 6. Owner constraints

- Short answers with a recommendation. Commit/push per approved step; the owner merges PRs. Open PRs through GitHub in Claude in Chrome when asked (`gh` is not installed).
- Never write to production, run migrations/sync against prod, or touch secrets. Read-only to Teamwork/HubSpot. New Drizzle migration for any DB change.
- Don't change data, calculations or saving unless it's a real bug, and say so first. Don't remove a metric without asking.

## 7. Open problems

- Dark-mode background fills still come from src/app/design-dark.generated.css; some tiles (All-Hands) read a slightly lighter grey than cards. Background neutrals in light mode were not mapped to tokens either.
- Dead CSS remains (e.g. `.hosting-contribution`, `.chart-tone--purple`); safe to prune in a later tidy.
- Headings use Segoe UI Display, not Poppins (DESIGN.md wants Poppins via `next/font/google`).
- Time & Payroll hours chart has five categories (rule allows three); Special and Out of office are light greys.
- Reporting Issues still has an "Apply filters" button (shared rules: filters are live). Behaviour change; ask first.
- D:\Scripts\DESIGN.md Known Gaps still says the dashboard uses #1F5FBF; now out of date.
- Not seen on screen (need specific data): provisional margins, some payroll states, hosting basis labels. Checked in CSS only.
- `npm run lint`: 0 errors, 93 warnings (pre-existing).
- UNVERIFIED in production: All-Hands held-on-Finish and notes autosave; Hosting Today figures against live HubSpot data.

## 8. Runtime state

- Dev server: preview config "page-review-dev" in D:\Scripts\Reporting Dashboard\.claude\launch.json (port 3000). Turbopack often crashes with os error 1224/5 file locks after branch switches: stop it, `rm -rf .next/dev`, start again. A branch switch can also briefly fail with "Permission denied" on folders; rerun it.
- The dev server rewrites next-env.d.ts; `git checkout -- next-env.d.ts` before committing.
- Local DB: Docker Postgres `prologue_dashboard` (.env DATABASE_URL). Data ends ~Jul 31 2026; test weeks Nov 30, Dec 28 2026 and Jan 4 2027 have test notes/held state.
- Browser pane login expires; ask the owner to sign in (never enter credentials).

## 9. Read first

- D:\Scripts\DESIGN.md: the shared design rules every UI change must follow.
- src/app/design-system.css: tokens at the top; chart, status and switch blocks at the end.
- src/app/design-dark.css: dark token values.
- src/components/meeting-workspace.tsx and src/app/mmm/mmm.module.css: active-projects list and work-group chart.
- src/components/reporting-charts.tsx: margin donut, cost performance, grouped bars.

## 10. Next step

Ask the owner which is next: Poppins headings (load with `next/font/google`, apply to `--ds-font-display`, check every page at laptop size), updating DESIGN.md's Known Gaps line (outside this repo), or releasing develop to main.

## 11. Done check

`npm run typecheck && npm run lint && npm test` (0 type errors, 0 lint errors, 561+ tests passing), `npx prettier --check --end-of-line auto <changed files>`, then check the changed pages in the browser pane in light and dark. A computed-colour sweep (iframe each page, read getComputedStyle colours) catches stray hues the source grep misses.

## 12. Verify before trusting

- That develop includes #98 to #100 (`git log origin/develop --oneline -5`).
- Production All-Hands saves (notes "Last saved…", Finish → held, notes still editable). UNVERIFIED.
- Hosting Today figures against current production HubSpot data. UNVERIFIED.
