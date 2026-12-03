# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Prologue Systems employees, signed in with Teamwork OAuth (client users are rejected). Three roles:

- **Viewer**: reads company and project reporting. Must never see employee cost rates.
- **Manager**: manager views of their projects and people.
- **Admin**: also sees Reporting Issues and the `/admin/*` pages (users, Teamwork sync, calculations, All-Hands).

They use it in the weekly Monday Morning Meeting, the weekly All-Hands, and leadership reviews of profitability.

## Product Purpose

Prologue Reporting Intelligence is a read-only dashboard for project financials, forecasting and project health, built on Teamwork.com data and the HubSpot pipeline. It replaces the Word document previously used for the All-Hands agenda and gives the Monday Morning Meeting a shared, current view.

Success means leadership and staff trust the numbers enough to run meetings from them.

## Positioning

Numbers are honest about what they don't know: missing financial inputs are shown as missing, never as zero, and partial coverage is never presented as a complete total. Every calculation is audited with its own verification script.

## Operating Context

- Main navigation: Company Overview, Revenue Trends, Operational Performance, All Projects (search, compare, combine, project detail), Time & Payroll (utilization, PTO, payroll export), Hosting, Reporting Issues (admin, with an issue-count badge) and Guide.
- Meeting pages: `/mmm` (Monday Morning Meeting) and `/all-hands` (with archive and history), shown on a shared screen with a rotating host.
- Other pages: `/profit-forecast`, `/compare`, `/manager`.
- Teamwork syncs at 7 AM and 4 PM America/New_York.
- Next.js 16 App Router, React 19, TypeScript, Drizzle ORM on PostgreSQL (Neon), pdf-lib for PDFs. Docker, hosted on Render: staging from `develop`, production from `main`.

## Capabilities and Constraints

- Never writes back to Teamwork (AD-005). HubSpot is read-only.
- Terminology: MMM, All-Hands, operational groups / work groups (Mobilization, Fieldwork, Modeling), target cost (the task-list budget, not revenue), provisional, projected profit/loss, unplanned work, NoReport projects, Reporting Issues, host rotation.
- Estimate figures must match the Prologue Estimating App and Teamwork budgets.
- Development happens in staged steps documented in `docs/step-*`.

## Brand Commitments

- Organization: Prologue Systems. Landing subtitle: "Project intelligence for Prologue Systems".
- Mark: `public/prologue-mark.png`.
- Hidden "Cheddar & Tomato Mode" easter egg (`src/components/easter-egg-brand.tsx`, `public/cheddar-tomato-*.png`); preserve it.

## Evidence on Hand

Real company data comes from Teamwork and HubSpot at runtime. No testimonials, case studies or published metrics are in the project; do not invent any.

## Product Principles

1. Missing is not zero: never let a gap look like a number.
2. Show the meeting what it needs to decide, in the order it decides it.
3. Status must read without colour (words, shapes or numbers alongside any colour).
4. Respect role boundaries: sensitive cost data stays with the roles allowed to see it.

## Accessibility & Inclusion

Target WCAG 2.1 AA. Existing commitments: colour always accompanies text or numbers, `prefers-reduced-motion` is respected, and an in-progress design pass adds AA-compliant muted text, a 12px minimum text size, status shapes, and tabular numbers.
