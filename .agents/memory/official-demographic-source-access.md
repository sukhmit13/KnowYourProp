---
name: Official demographic source access
description: Census and IECAM access constraints verified during source-update investigation
---

Census metadata is publicly readable, but ACS data queries redirected to the Census missing-key page when no API key was supplied.

**Why:** Live requests succeeded for the dataset catalog and group definitions but not actual demographic values. A reachable metadata endpoint does not establish working data access.

**How to apply:** Check Census key existence through the secrets tooling before rebuilding demographics; never treat an HTML missing-key response with HTTP 200 as valid data.

IECAM Data Hub's underlying service requires an internal header even for geographic lists. Its public browser application can access the data, but direct service calls without that header return HTTP 401.

**Why:** The public website and its underlying service have different access behavior. Browser export exploration did not establish a reliable unattended export flow.

**How to apply:** Do not claim a supported public API or hardcode the website's internal credential. Validate a maintainable official export path before replacing capacity snapshots; keep the latest verified snapshot when retrieval fails.
