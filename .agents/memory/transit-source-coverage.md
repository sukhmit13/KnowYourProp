---
name: Transit source coverage
description: Why complete agency coverage gates transit conclusions and cached stops are retained during outages.
---

The report's combined CTA/Metra access comparison requires usable data from both agencies. An unavailable agency is not evidence of absent service. Apply this rule to isolated report previews as well as the running application.

**Why:** Metra-only initialization produced false claims of no nearby CTA service and a misleading limited-access verdict. Standalone preview generation can also read empty in-memory datasets before normal application initialization. Complete-section gating was chosen over partial presentation because the existing comparison and AI takeaway assume both agencies were checked.

**How to apply:** Preserve each agency's previously usable data through failed refreshes and cold starts, disclose cached-data use, and retry without allowing a prior ready flag to suppress recovery. Any future partial-agency UI must qualify every affected absence claim and comparison, including cached AI takeaways. A failed refresh must not erase a good feed.
