# Analytics Calendar Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for this Orca assignment and superpowers:test-driven-development for the changed behavior. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Monthly imports make the current period a poor starting point for monthly review.

**Architecture:** Extend the existing local React dashboard and its financial calendar or preference components. Keep the API and existing cent representation intact.

**Tech Stack:** React, TypeScript, Vitest, Playwright, existing GraphQL client.

**Spec:** `docs/superpowers/specs/2026-12-30-analytics-calendar-design.md`

## Global Constraints

Use existing API contracts and exact money values. Use fictional data in all checks. Follow AGENT.md and CONTRIBUTING.md.

## Review Focus

- A first mount in January uses the prior December; the arrows and month controls keep the displayed year and request anchor synchronized.
- The annual view for the current year uses an allowable anchor on or before today.
- Changing periods clears bucket/pagination state and keeps the selected screen usable.
- Future dates and API bounds are respected without suppressing valid empty historical months.
- Shared wealth period controls and custom modal behaviors still work.

---

### Task 1: Implement and verify the dashboard change

**Files:** `Analytics.tsx`, a feature-owned Analytics calendar control, its existing styles, `Analytics.test.tsx`, the affected browser-fixture tests, and `docs/api/graphql.md`.

- [ ] Add failing tests in `Analytics.test.tsx` that freeze Dublin's date, inspect the GraphQL period and anchor on first open, exercise the December/January rollover, click the displayed year to request the year, and use the year arrows and the month shortcuts. Check the future-month and next-year disabled states.
- [ ] Run the targeted Analytics test file and confirm the new cases fail against the old selector.
- [ ] Implement the shortcut component and wire canonical anchors into the existing Analytics control/reset path. Use the existing `Period` and `DateRange` types and unchanged GraphQL query. Reuse advanced controls appropriately without changing Wealth. Cover selection after existing detail paging and custom selection.
- [ ] Update affected existing unit/browser assertions and `docs/api/graphql.md` together with the UI. Exercise layout at desktop and narrow widths where feasible using fictional fixtures.
- [ ] Run the target tests again, `npm run typecheck`, `npm test`, `npm run build` from `frontend/`, and `git diff --check`. Run affected Playwright fixture tests if the harness is available. Record exact outcomes and create signed commits.
