# Analytics Calendar Design

## Intent

Monthly imports make the current period a poor starting point for monthly review.

## Approaches

A month/year shortcut row provides direct access to every calendar month and the annual view. A single month picker is more compact and requires an extra click per jump. Keeping relative tabs first makes historical review depend on paging. The approved design uses the shortcut row.

## Behavior and constraints

Open Analytics on the previous calendar month, calculated from the existing Dublin calendar date. On January opening, select December of the previous year. Show previous/next year arrows around a clickable year, then Jan through Dec. Selecting the year button opens Jan 1 through Dec 31 for that displayed year; there is no separate Year shortcut. The visible range tracks the active report, including empty historical periods. The year arrows browse within the existing API year limits. When switching years, carry the selected month if it exists in the destination so comparison across years takes one click; when that month is in the future in the destination year, open the destination annual view. Disable future months and navigation beyond the current year; keep current month selectable. Arrange or wrap controls at narrow widths with keyboard-accessible labels and selected state. Keep weekly, quarter, semester, five-year, all and custom controls accessible in the details menu for Analytics, including the saved week start. Keep existing detail navigation, swipe, refresh, request-race handling, category inspection and Total Wealth controls. Use the existing month/year API periods and date anchor. This issue changes Analytics cash-flow navigation.
