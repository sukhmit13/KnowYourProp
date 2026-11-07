---
name: Shared source-data reuse
description: Product requirement to minimize repeated retrievals across users, including free sources, with source-specific freshness.
---

For this app, reuse retrieved source information when the same property is run again, including by another user. Minimize repeated work even when the API itself is free. Different source types should have different freshness periods rather than one expiry for the entire report.

**Why:** The user said, “Even if it's not a paid API, if that same address is being run, let's try to save money wherever we can,” and specifically raised more frequent refreshes for rental data.

**How to apply:** Evaluate shared, persistent source-level caching before introducing retrievals. Keep source freshness visible and account for genuinely changing data; this requirement does not establish any particular refresh interval as approved.
