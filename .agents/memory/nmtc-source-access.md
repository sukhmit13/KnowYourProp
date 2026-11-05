---
name: NMTC official source access
description: Legacy CIMS hostname failure and the official mapping entry point to consult before choosing a replacement.
---

On 2026-11-05, the legacy `cimsprodprep.cdfifund.gov` hostname failed DNS resolution from both the application server and the web-fetch service. Search engines still returned its indexed ArcGIS layer listing, so an indexed result was not evidence that the service remained usable.

**Why:** The NMTC checker could not reach this host, while the official CDFI mapping page identified CIMS5 as the available mapping system.

**How to apply:** Verify live source access rather than trusting indexed REST listings. Start with https://www.cdfifund.gov/mapping-system and its official geographic-report downloads at https://www.cdfifund.gov/documents/geographic-reports. An inaccessible source does not establish that a tract is ineligible. Recheck this dated observation before assuming the host is permanently retired.
