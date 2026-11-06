---
name: NMTC official source access
description: Legacy CIMS hostname failure and the official mapping entry point to consult before choosing a replacement.
---

On 2026-11-05, the legacy `cimsprodprep.cdfifund.gov` hostname failed DNS resolution from both the application server and the web-fetch service. Search engines still returned its indexed ArcGIS layer listing, so an indexed result was not evidence that the service remained usable.

**Why:** The NMTC checker could not reach this host, while the official CDFI mapping page identified CIMS5 as the available mapping system.

**How to apply:** Verify live source access rather than trusting indexed REST listings. Start with https://www.cdfifund.gov/mapping-system and its official geographic-report downloads at https://www.cdfifund.gov/documents/geographic-reports. An inaccessible source does not establish that a tract is ineligible. Recheck this dated observation before assuming the host is permanently retired.

Use the program-designated 2016–2020 ACS qualification file with **Census 2020 boundaries**, not arbitrary current ACS eligibility estimates. The September 2026 official workbook stores benchmarked family income as a ratio (e.g., 1.093 means 109.3%) and provides explicit LIC, severe-distress, and deep-distress flags. Use these flags rather than reinventing thresholds; distress can depend on unemployment as well as poverty/income. The population column is the population assessed for poverty, not the number in poverty.

**Why:** Direct inspection of the official workbook showed units and distress criteria that differ from the retired service's assumed fields. Missing rows, malformed files, failed geography queries, and ArcGIS error payloads cannot support negative eligibility claims.

**How to apply:** Keep geographic qualification independent of zoning and proposed project fit. Unknown checks belong in Needs Confirmation. Qualified geography does not prove project approval, allocation competitiveness, or a universal minimum investment.
