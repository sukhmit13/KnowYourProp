---
name: Report reliability notifications
description: Production reliability should notify the operator without requiring manual report inspection.
---

Production report retrieval failures need proactive operator notifications and a health summary, not just a page of logs.

**Why:** The user asked how they would get a trigger or report when information is not retrieved properly, especially once the app is public.

**How to apply:** Distinguish website downtime from a working website that generates incomplete reports. Do not describe proposed alerts as installed, assume delivery works because an email integration exists, or treat unavailable sources as confirmed absence.

Notify on a primary-method failure even if a backup succeeds, and retain per-method failure/success frequency and elapsed time for later method-order decisions.

**Why:** The user wants to know when “the first attempt and its method fails,” since repeated failures may justify a more reliable primary method and save time and compute.

**How to apply:** Do not suppress primary-failure notifications just because the report ultimately succeeds. Group repeated notifications without dropping the underlying attempt measurements, and do not automatically change the working retrieval method based on one failure.
