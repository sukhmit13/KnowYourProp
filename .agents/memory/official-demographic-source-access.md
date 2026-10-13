---
name: Official demographic source access
description: Census and IECAM access constraints verified during source-update investigation
---

Census metadata is publicly readable, but ACS data queries redirected to the Census missing-key page when no API key was supplied.

**Why:** Live requests succeeded for the dataset catalog and group definitions but not actual demographic values. A reachable metadata endpoint does not establish working data access.

**How to apply:** Check Census key existence through the secrets tooling before rebuilding demographics; never treat an HTML missing-key response with HTTP 200 as valid data.

IECAM Data Hub's underlying service requires an internal header even for geographic lists. Its public browser application can access the data, but direct service calls without that header return HTTP 401.

**Why:** The public website and its underlying service have different access behavior. A reliable public browser export was subsequently verified; no internal credential needs to be copied.

**How to apply:** Use the public download UI, not direct internal-service calls. Select data switches and years before areas; choose Chicago Community Area and Select All. The area popover does not close normally and aria-hides the form: dispatch the existing Display Data button's click handler with a CSS locator, then capture the /download/data response. Standard year/type menus do close with Escape. Validate a complete 77-area table separately for each dataset and pick its latest populated year, not merely the largest ReportYear. Keep last verified snapshots on failure.

The verified browser export offers community areas but not a comparable ZIP capacity table. A newer CCAP fiscal-year workbook does not update capacity or establish the exact calendar year of its October reference month.

**Why:** Population/workforce and capacity have different release years, and some exported years contain unpopulated fields. CCAP counts also differ in provider universe and age cohort from licensed slots.

**How to apply:** Date each measure separately, retain older ZIP capacity transparently until a comparable official export is verified, leave unavailable older-child community workforce values unknown, and never divide CCAP children by licensed capacity as an occupancy rate.

Before/after source-update comparisons are comparisons of what the software reports, not automatically changes in the local population or childcare market.

**Why:** The legacy supply and demographic panels could report different child counts for the same area, and older workforce outputs included generated values. Replacing those inputs with official observations can produce large changes without establishing a real-world rise or decline.

**How to apply:** Reconstruct the earlier values from the earlier data and calculation logic, check the live responses separately, identify every measure's geography and period, and disclose incompatible provider universes or unresolved capacity totals. Never interpret a corrected synthetic workforce rate as a measured historical trend.

Complete geographic coverage in an IECAM export does not prove a complete provider inventory. IECAM explicitly warns that some centers and sessions may be omitted.

**Why:** A newer portal series counted substantially fewer providers than a legitimate uploaded Illinois Action for Children/DCFS workbook; IAFC's later published workbook confirmed the original broader inventory. The uploaded Census workforce rates were also legitimate even though the app had displayed unrelated generated inputs.

**How to apply:** Check the uploads themselves before judging legacy inputs. Compare IAFC's published Excel workbooks at https://www.actforchildren.org/about/research-data/data with the portal's provider counts, age groups, sessions, and dates. IAFC total center slots include all ages served, so even the broader total is not a verified under-five-only or vacant-seat count. Do not replace a broader inventory with a smaller reporting subset just because its release year is newer.

CMAP's official community-area snapshot provides senior age cohorts, but its verified export does not supply age-65+ living-alone counts. ZIP Census data supplies both; those ZIP values must not be substituted for community areas.

**Why:** The source audit found genuine community-area age counts alongside legacy, generated living-alone figures. Filling the missing community metric from a ZIP would introduce a geographic mismatch and falsely imply source coverage.

**How to apply:** Verify each CMAP release's ACS period using its publisher field crosswalk, not its publication year. Leave community living-alone counts, shares and ranks unknown until a comparable official source is verified. Preserve fractional CMAP estimates internally and round counts only for display. Census B09020 living-alone share uses its population 65+ universe, including group quarters—not total households or total population.
