# Analytics Spent Bars Design

## Intent

The dashboard should make it easy to compare spending and income on the same dates.

## Approaches

Separate cards preserve the existing focus on each metric. A stacked chart makes each contribution harder to compare against the same baseline. The approved design offers a grouped chart with shared scale as an opt-in for Bars mode.

## Behavior and constraints

Add an Analytics preference in Settings with Spent chart set to Area or Bars. Default to the existing cumulative Area presentation. When Bars is selected, show Combine Spent and Income, off by default. Persist the preferences locally across app views and restarts, with safe defaults for missing or malformed storage values. Apply changes immediately. In separate mode, Spent uses expense for each trend bucket and Income uses income. In combined mode, render two adjacent bars per bucket on one shared scale, preserving distinct rose and green series, labels, exact tooltips, totals, and both detail entry points. Keep currencies separate and preserve conservative gaps for absent values, future buckets, and integer-cent handling. The month view uses daily trend buckets; the calendar year view uses monthly trend buckets. Categories, Net cash flow and Total Wealth retain their existing purpose and functionality. This issue is limited to dashboard presentation and local preferences; the existing detail style switchers and API contract continue to apply.
