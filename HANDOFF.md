# Handoff: Prologue Reporting Dashboard design work (Dec 7, 2026, after #105)

## 1. Goal

Polish the internal reporting dashboard so leadership trusts it in the Monday All-Hands and project reviews: plain wording, honest missing values, a clear All-Hands meeting form, a simple "is hosting making money" view, and one look shared with the other Prologue apps (D:\Scripts\DESIGN.md). Presentation only unless a real bug is found.

## 2. State

- Merged to develop: page-by-page review (#85), wording pass (#87), Overview/All-Hands split (#88), Benaco bill start (#90), Hosting Today (#92), active projects on Overview (#93), All-Hands form to shared rules (#94), How-to-read pop-up (#95), CLAUDE.md + handoff (#97, #99, #101), shared palette (#98), neutral tokens (#100), outstanding cleanup (#103), Profit Forecast colours restored (#104), Poppins headings (#105).
- main: released through #101 by the owner's #102. #103, #104, #105 and this handoff update are on develop only; a release PR (develop into main) is the next step and the owner merges it.
- The dashboard now follows the shared design rules, with two owner-approved exceptions recorded in DESIGN.md: the Profit Forecast keeps its original colours, and the Time & Payroll hours bar keeps five categories.

## 3. What changed, by PR

- #98 (tokens, charts, status): `--ds-accent` Action Blue #0064C6, `--ds-brand-blue` #018CD2 (focus, progress, nav marker), `--ds-border-input`, flat cards. `--ds-series-*` follow "Charts Stay Quiet" (revenue/billable Action Blue, cost/office Navy, profit Ink Muted, remaining = lighter hatch). Status is words with a shape in Ink Secondary; red only for overdue counts and errors. Selected switches use the selected-chip style.
- #100 (neutrals): navy-tinted text and border colours use the Ink and Border tokens; hard-coded card shadows removed (floating menus keep `--ds-shadow-raised`, the DESIGN.md Float); metric cards plain; loss figures ink.
- #103 (cleanup): Reporting Issues filters are live via src/components/live-filter-form.tsx (dropdowns at once, search after 250 ms, `router.replace`, works without scripts; Apply button gone). 177 near-grey backgrounds use the surface tokens (fixes the light All-Hands tiles in dark mode). 617 unused CSS rules removed (about 3,800 lines), verified by identical computed styles on 15 pages. ESLint ignores `.claude/` and `.impeccable/`, so local lint shows 0 problems.
- #104 (owner decision): the Profit Forecast (`.portfolio-composition`: Overview, Operational Performance, project pages) is back to dark orange current cost, light orange hatched remaining, teal profit, red hatched loss, amber provisional, with teal/red figures, in light and dark. Scoped with local series variables in a block at the end of design-system.css; other charts stay quiet.
- #105: headings (`h1`–`h4`) use Poppins 600 via `next/font/google` in src/app/layout.tsx (`--font-poppins`, first in `--ds-font-display`). `font-synthesis-weight: none` stops faux bold; counts in a heading's `span` stay Segoe UI.

## 4. Decisions

- Follow D:\Scripts\DESIGN.md: status in words + shape/icon in Ink Secondary, Action Blue = "you can act here", Brand Blue = focus/progress, red only for overdue/errors, no status tints/pills/stripes/card shadows, "Not set" for missing values.
- Exceptions (owner, Dec 7): Profit Forecast keeps its original colours; Time & Payroll hours bar keeps five categories (hover card lists each); project numbers in titles stay in Poppins as part of the name.
- Keep new charts on the `--ds-series-*` tokens, never hex. Text on `--ds-text*`, lines on `--ds-border*`.
- Dark mode stays the dashboard's own (DESIGN.md Known Gap).
- All-Hands is the Monday meeting; Company Overview = active projects summary + forecast + compact active-projects list.
- Hosting reporting starts Jan 2025 (`HOSTING_REPORT_START`); Hosting Today uses instance contract prices, not NavVis bills.

## 5. Ruled out

- Amber/green status colours outside the Profit Forecast exception.
- Re-running scripts/dark-theme.mjs: design-dark.generated.css is hand-edited to keep diffs small.
- Grouping or relabelling the five-category hours bar (owner chose to keep it).
- Reading Hosting Manager data directly; ../notes/hosting-term-history-plan.md is ON HOLD until HubSpot data is ported into the Hosting Manager.
- Section owners, reminders, parking lot, action-item owners: need a notes-schema change; deferred.

## 6. Owner constraints

- Short answers with a recommendation. Commit/push per approved step; the owner merges PRs. Open PRs through GitHub in Claude in Chrome when asked (`gh` is not installed). Check the PR page first: the owner sometimes opens one at the same time.
- Never write to production, run migrations/sync against prod, or touch secrets. Read-only to Teamwork/HubSpot. New Drizzle migration for any DB change.
- Don't change data, calculations or saving unless it's a real bug, and say so first. Don't remove a metric without asking.

## 7. Open problems

- Release develop into main (#103 to #105 and this handoff).
- Not seen on screen (need specific data): provisional margins, some payroll states, hosting basis labels. Checked in CSS only.
- UNVERIFIED in production: All-Hands held-on-Finish and notes autosave; Hosting Today figures against live HubSpot data (a HubSpot connector is now available, read-only use only).
- D:\Scripts\DESIGN.md is not in git; its earlier version is only in a session scratch backup.

## 8. Runtime state

- Dev server: preview config "page-review-dev" in D:\Scripts\Reporting Dashboard\.claude\launch.json (port 3000). Turbopack often crashes with os error 1224/5 file locks after branch switches: stop it, `rm -rf .next/dev`, start again. A branch switch can also briefly fail with "Permission denied" on folders; rerun it.
- The dev server rewrites next-env.d.ts; `git checkout -- next-env.d.ts` before committing.
- Local DB: Docker Postgres `prologue_dashboard` (.env DATABASE_URL). Data ends ~Jul 31 2026; test weeks Nov 30, Dec 28 2026 and Jan 4 2027 have test notes/held state.
- Browser pane login expires; ask the owner to sign in (never enter credentials).

## 9. Read first

- D:\Scripts\DESIGN.md: the shared design rules every UI change must follow (and the two exceptions).
- src/app/design-system.css: tokens at the top; heading, chart, status, switch and Profit Forecast blocks further down.
- src/app/design-dark.css: dark token values.
- src/components/live-filter-form.tsx: reuse it for any other GET filter form.
- src/components/portfolio-financial-composition.tsx: the Profit Forecast.

## 10. Next step

Owner opens and merges the develop-into-main release. Then, if wanted: check the production items in section 7, read-only.

## 11. Done check

`npm run check` (Prettier, lint, typecheck, tests; locally use `npx prettier --check --end-of-line auto <changed files>` because of CRLF), `npm run build`, then check changed pages in the browser pane in light and dark. For CSS-only refactors, compare computed styles of every element before and after; for colour work, a computed-colour sweep catches stray hues the source grep misses.

## 12. Verify before trusting

- That main includes #103 to #105 after the release (`git log origin/main --oneline -5`).
- Production All-Hands saves (notes "Last saved…", Finish → held, notes still editable). UNVERIFIED.
- Hosting Today figures against current production HubSpot data. UNVERIFIED.
