# Financial workspace

The collapsible rail keeps the ledger name, navigation, recording action and settings together. On small screens the toggle hides the navigation. Analytics leads with the spending chart and places the period selector alongside the date range. The workspace inherits the font selected in Appearance.

| Fictional preview | Light | Dark |
| --- | --- | --- |
| Analytics with expanded navigation | [Light](analytics-light.png) | [Dark](analytics-dark.png) |
| Transactions with collapsed navigation and an open correction | [Light](transactions-light.png) | [Dark](transactions-dark.png) |

Select a period, open Spending by category, choose a category and select View filtered transactions. The history uses the selected bucket if one is active. Edit an eligible entry with the pencil. Escape and Cancel return to the row. A failed correction keeps the draft. After saving, return via Analytics to see the refreshed category. If the corrected entry leaves the result set, focus moves to Clear filters.

Compare [before](before.png) and [after](Carbon.png) at 1280 x 900 with the same fictional ledger.

## Themes

Open the half-circle control in the title bar or Settings > Appearance. System follows the operating system, including changes while Settings is closed. Light and Dark each remember their own selection.

| Mode | Palettes |
| --- | --- |
| [Dark](themes-Dark.png) | Carbon, Carbon Darker, Midnight, Dracula, Mocha, Nord |
| [Light](themes-Light.png) | White, Linen, Latte, Rose Pine Dawn, Solarized Light, Frost |

Carbon and Segoe UI are the defaults. Geist is bundled under the SIL Open Font License. Black now appears as Carbon Darker. Lagoon, Iris and Amber map to Rounded, Bended and Sharped respectively. Style controls corner geometry only. Auto accent follows the active palette.

## Verification

Run the Vite server with `npm run dev -- --mode test` from frontend. In another terminal set GENTUM_E2E_URL to the loopback URL printed by Vite and run `npx playwright test workspace.spec chart-history-refinements.spec sidebar.spec`. Set GENTUM_PREVIEWS to previews to regenerate the previews. The tests intercept requests with fictional fixtures. Production uses the existing desktop transport.

## Limits

- Description and account filters fetch all pages within the date and category scope in batches of 100. Large histories can take longer and consume more memory. Changing just the text while the search is active reuses these rows.
- The wealth overview shows the server's current valuation and history. Cash flow periods do not recalculate historical wealth. The full wealth inspector retains its own controls.
- The centered editor uses a native modal dialog for keyboard containment. Transfers and recurring postings keep their existing editing restrictions.
- Browser checks cover Chromium with simulated viewports and reduced motion. Native WebView keyboard occlusion, screen reader announcements and a full accessibility audit require separate verification.
