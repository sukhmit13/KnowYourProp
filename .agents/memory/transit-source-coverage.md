---
name: Transit source coverage
description: Why complete agency coverage gates transit conclusions and cached stops are retained during outages.
---

The report's combined CTA/Metra access comparison requires usable data from both agencies. An unavailable agency is not evidence of absent service.

**Why:** Metra-only initialization produced false claims of no nearby CTA service and a misleading limited-access verdict. Complete-section gating was chosen over partial presentation because the existing comparison and AI takeaway assume both agencies were checked.

**How to apply:** Preserve each agency's previously usable data through failed refreshes and cold starts, disclose cached-data use, and retry without allowing a prior ready flag to suppress recovery. Any future partial-agency UI must qualify every affected absence claim and comparison, including cached AI takeaways. A failed refresh must not erase a good feed.
