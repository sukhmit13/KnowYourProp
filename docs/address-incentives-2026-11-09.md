# Address-specific incentive expansion

Official source review: November 9, 2026.

## Catalog coverage

Eleven specific entries supplement, rather than replace, the general SSA
designation and existing SBIF/NOF/CDG programs:

- West Town SSA #29: façade (50%, $15,000 cap), lighting (75%, $10,000),
  security (75%, $3,000), graffiti ($500), public art (up to 100% of approved costs).
- Lakeview SSA #27: façade (50%, $7,500), security (50%, $2,500).
- Lakeview East SSA #8 and Wrigleyville SSA #17: qualifying retail storefront
  façade assistance. No unconfirmed district-specific amount is asserted.
- Commercial Corridor Storefront Activation: up to 75% of eligible costs.
- Peoples Gas / ComEd multifamily energy assistance: assessments, selected
  no-cost installations and qualifying rebates, not unrestricted cash grants.

## Official program evidence

- https://www.westtownchamber.org/programs-applications
- Façade guidelines: https://www.westtownchamber.org/_files/ugd/6dc07c_277db2ea1f694869afe7978d32a73289.pdf
- Lighting guidelines: https://www.westtownchamber.org/_files/ugd/de9a4a_7d4c36e606a644ab923fee1a7496ccbf.pdf
- Security guidelines: https://www.westtownchamber.org/_files/ugd/6dc07c_89641907759b4de4898948e52342fb17.pdf
- https://www.lakeviewssa27.com/rebates
- https://lakevieweast.com/facade-program/
- https://www.chicago.gov/city/en/sites/storefront-activation/home.html
- https://www.chicago.gov/city/en/sites/storefront-activation/home/eligibility.html
- https://www.peoplesgasdelivery.com/savings/rebates-multifamily

The Chamber's SSA #17 brochure has internal SSA #8 references. Use the official
program landing page and district match, but require confirmation of current
district-specific terms instead of copying the SSA #8 amount.

## Geographic evidence and screening

- City SSA polygons: https://data.cityofchicago.org/resource/cmr6-dn8c.geojson
  (58 features at review). Parse `ref_no`, including `SSA# 8` and `SSA#17-2025`;
  only active districts count when an explicit status exists.
- CCSA locator is linked directly from the City program page:
  https://chicago.maps.arcgis.com/apps/instant/lookup/index.html?appid=32aecb8a390441478ab46c56ba3a9b15
- Its webmap is `d41a1e5b0249441497835f2866432b88`, whose CCSA layer is:
  https://services7.arcgis.com/A03QrhyHnDaUmK0W/arcgis/rest/services/CCSA_Comprehensive_Corridors_FINAL_01JUL2026_view/FeatureServer/0
  (12 corridor polygons at review).
- The same official webmap links the Chicago city boundary:
  https://gisapps.chicago.gov/arcgis/rest/services/ExternalApps/operational/MapServer/119

Use the searched coordinates, not ZIP, neighborhood labels, buffers or proximity.
Points on polygon borders are not accepted as interior matches.
SSA programs outside the corresponding polygon and CCSA outside its corridors
are omitted. Missing/invalid official layers produce explicit pending coverage,
not a favorable match.

CCSA and the commercial SSA storefront programs also screen selected use;
commercial zoning alone is insufficient. Public-art eligibility requires a
separate proposal. Primary-residence acquisition does not establish eligibility
for improvement work.

Energy screening requires a Chicago location, then checks available dwelling-unit
evidence. Buildings below three units are not applicable. Unknown counts,
condo-unit versus whole-building scope, and actual utility participation remain
explicitly unconfirmed. Even a known three-plus-unit building needs utility and
work-scope confirmation.

## Intake, cost and freshness qualifications

Local published applications do not establish remaining allocations.
Each card includes approval, availability and evidence qualifications plus direct
application links. No budget reservation or reopening date is inferred.

CCSA accepts rolling submissions with quarterly evaluation cutoffs. The published
November 20, 2026, 5 p.m. cutoff is not misrepresented as permanent program closure
or proof that later applications are barred.

SSA retrieval reuses the checker's existing shared source layer. New CCSA and city
layers are shared across all addresses for 24 hours, with concurrent requests
deduplicated and failures cached for five minutes. This is process-level caching,
not a claim of persistent cross-restart storage. These two public boundary layers
do not require a new database schema or paid browser sessions.
