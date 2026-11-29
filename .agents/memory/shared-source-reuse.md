---
name: Shared source-data reuse
description: Product requirement to minimize repeated retrievals across users, including free sources, with source-specific freshness.
---

For this app, reuse retrieved source information when the same property is run again, including by another user. Minimize repeated work even when the API itself is free. Different source types should have different freshness periods rather than one expiry for the entire report.

**Why:** The user said, “Even if it's not a paid API, if that same address is being run, let's try to save money wherever we can,” and specifically raised more frequent refreshes for rental data.

**How to apply:** Evaluate shared, persistent source-level caching before introducing retrievals. Keep source freshness visible and account for genuinely changing data; this requirement does not establish any particular refresh interval as approved.

Residential rental listings and commercial lease listings should both use a **14-day** refresh window.

**Why:** The user selected “Both every 14 days” when choosing between mixed weekly/biweekly rental updates and one biweekly schedule.

**How to apply:** Preserve that choice when changing rental providers or cache layers. Distinguish nearby listing snapshots from broader ZIP-level market averages, and do not label a reused listing snapshot “live” or “real-time.”

Match tax-related cache windows to each source's publication cadence, not one generic tax schedule.

**Why:** The user requested longer caching tied to Cook County bill issuance. Official county notices show that bill release dates shift, while the Assessor's exempt-parcel register explicitly publishes semi-monthly / biweekly. Exemption changes and payment changes are not limited to twice-yearly bill releases.

**How to apply:** Use a 14-day exemption-register cache. Do not extend exemption or payment-status freshness to six months merely because bills are issued twice annually; consult the actual source cadence and distinguish issuance dates from due dates.
