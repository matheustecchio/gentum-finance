# Analytics Spent Bars Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for this Orca assignment and superpowers:test-driven-development for the changed behavior. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The dashboard should make it easy to compare spending and income on the same dates.

**Architecture:** Extend the existing local React dashboard and its financial calendar or preference components. Keep the API and existing cent representation intact.

**Tech Stack:** React, TypeScript, Vitest, Playwright, existing GraphQL client.

**Spec:** `docs/superpowers/specs/2026-12-30-analytics-spent-bars-design.md`

## Global Constraints

Use existing API contracts and exact money values. Use fictional data in all checks. Follow AGENT.md and CONTRIBUTING.md.

## Review Focus

- An old installation still shows the cumulative spending area and individual Income card; a saved preference survives a remount.
- Going back to Area hides Combine and restores separate cards immediately.
- Grouped bars use a shared scale even if expenses and income differ substantially.
- Multi-currency, missing data, zero values and future buckets retain their meaning.
- Users can open both detail views from the combined dashboard.

---

### Task 1: Implement and verify the dashboard change

**Files:** `FinanceApp.tsx`, `Overview.tsx`, `Analytics.tsx`, a feature-owned preferences module or component, feature styles, existing Analytics/Settings tests, and `docs/design.md`.

- [ ] Add failing preference and Analytics dashboard tests to the existing suites. Exercise defaults, Bars selection, the conditional combined toggle, preference persistence, grouped series with a 2:1 test amount ratio, and access to both detail views.
- [ ] Run the targeted settings and Analytics tests and confirm that the new cases fail for missing behavior.
- [ ] Integrate the device-local preference with the existing Settings dialog and pass it to the dashboard. Use the existing trend `expense` and `income` cent values, one shared baseline and scale in grouped mode, and preserve the original cumulative Area behavior. Keep the two metric actions accessible.
- [ ] Update the Analytics description in `docs/design.md`. Check behavior at desktop and narrow widths with fictional fixtures where feasible.
- [ ] Run the target tests again, `npm run typecheck`, `npm test`, `npm run build` from `frontend/`, and `git diff --check`. Run affected Playwright fixture tests if the harness is available. Record exact outcomes and create signed commits.
