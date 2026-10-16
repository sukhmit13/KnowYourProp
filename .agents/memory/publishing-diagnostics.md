---
name: Publishing diagnostics
description: Reconciling publishing history with current runtime logs before diagnosing a failed release
---

Do not infer that a particular correction is unpublished solely because the build-history callback returns older successful builds. Distinguish a failed build, a failed startup/readiness check, and errors in an already-serving deployment.

**Why:** Publishing history returned older successful records while runtime logs showed more recent application activity. Treating that history as a complete record led to an unsupported explanation of a failed publish.

**How to apply:** Correlate the failed attempt's own error, timestamp, and build identity with runtime logs. If the failed attempt is absent from the available history, request its Publishing error panel or build log rather than recommending another unchanged publish or asserting a cause from unrelated runtime errors.

## Image-size evidence

Do not treat an ignore-file change or a successful application build as proof that the final deployment image is smaller.

**Why:** Publishing continued to fail the image-size limit after adding ignore patterns. Switching from pnpm to npm had also left large orphan package stores and backup packages on disk, despite a clean dependency audit and functional installed dependencies.

**How to apply:** Measure actual filesystem reductions. Before removing old package stores, check links from both the app and design-preview dependencies. Keep the installed Playwright revision and its headless shell; prune duplicate downloads only after the current browser installation succeeds. Workspace size excluding Git is not the final image size: the latter also includes system layers and can only be confirmed by publishing.
