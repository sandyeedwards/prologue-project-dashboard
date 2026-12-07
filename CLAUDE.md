# CLAUDE.md

Working notes for this repository (Prologue Reporting Dashboard, Next.js).

## Design

- Every UI change follows the shared design rules in `D:\Scripts\DESIGN.md` (all Prologue apps).
- Status is stated in words with an icon, never with coloured tints, status pills or card shadows.
- Action Blue `#0064C6` = something you can act on or is selected; Brand Blue `#018CD2` = focus and progress; red only for overdue items and errors. Missing values read "Not set".
- `#1f5fbf` and the other old blues are retired; the palette migration (#98) removed them. Use the `--ds-*` tokens in `src/app/design-system.css`, never a hex value.
- Text uses `--ds-text`, `--ds-text-secondary` or `--ds-text-muted`; lines use `--ds-border` or `--ds-border-strong`. Cards are flat; only floating menus, pop-overs and tooltips use `--ds-shadow-raised`.
- Charts use the `--ds-series-*` tokens (Action Blue, Navy, Ink Muted; lighter hatches for remaining or estimated parts). No green, amber or red for status: words with a shape in Ink Secondary.
- The dev server rewrites `next-env.d.ts`: restore it with `git checkout -- next-env.d.ts` before committing.

## CSS modules

- Every selector needs a local class: write `.workspace [data-x]`, not a bare `[data-x]`.
- To beat shared global styles such as `:root .data-table th` or `.report-section`, double the class (`.x.x`).

## Database (raw SQL)

- Drizzle shares the postgres.js client and turns off its JSON serializer and timestamp parser.
- Write JSON as `${JSON.stringify(value)}::jsonb`, not `sql.json(value)`.
- Raw-SQL timestamps arrive as text: wrap them in `new Date(...)` where they are loaded.

## Tooling gotchas (Windows)

- Bash tool: a heredoc containing an apostrophe or backtick fails with "unexpected EOF". Write the script or CSS to a scratch file and run or append it instead.
- Dev server (Turbopack) often fails with "os error 1224" or "os error 5" after a branch switch or folder change: stop it, delete `.next/dev`, start it again.
- CI runs `npm run check`, which starts with `prettier . --check` on every file, Markdown included. Run Prettier on any new or edited file before committing.
- Locally, `prettier --check` flags hundreds of files only because the Windows working copy has CRLF line endings; CI on Linux doesn't see them. Use `npx prettier --check --end-of-line auto <files>` for the true result.

## Pull requests

- `gh` is not installed: open PRs through GitHub in Chrome. The owner merges them.
