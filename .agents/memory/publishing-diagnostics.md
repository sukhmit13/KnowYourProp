---
name: Publishing diagnostics
description: Reconciling publishing history with current runtime logs before diagnosing a failed release
---

Do not infer that a particular correction is unpublished solely because the build-history callback returns older successful builds. Distinguish a failed build, a failed startup/readiness check, and errors in an already-serving deployment.

**Why:** Publishing history returned older successful records while runtime logs showed more recent application activity. Treating that history as a complete record led to an unsupported explanation of a failed publish.

**How to apply:** Correlate the failed attempt's own error, timestamp, and build identity with runtime logs. If the failed attempt is absent from the available history, request its Publishing error panel or build log rather than recommending another unchanged publish or asserting a cause from unrelated runtime errors.
