---
name: Recorder timeout safety
description: Separate county access recovery from completion of the Recorder document-detail workload.
---

Firecrawl access recovery does not establish that an entire Owner & Title lookup completed. Keep the browser-session expiry, child-process deadline, and HTTP-request lifetime distinct.

**Why:** A real lookup successfully parsed its county index, then lost all of that evidence when serial detail navigation exceeded the application's own child-process deadline. Duplicate county rows also overstated the number of instruments requiring detail reads.

**How to apply:** Deduplicate instruments, retain verified index evidence before expensive detail work, and explicitly distinguish incomplete details from a verified clean title. A refresh acknowledgment must not claim that retrieval finished. Debt generation must wait for the index rather than save an empty result while retrieval is pending. Keep parallel document reads inside one hosted session, and verify source completion separately from a healthy homepage.
