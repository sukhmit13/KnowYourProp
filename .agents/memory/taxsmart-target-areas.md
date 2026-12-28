# TaxSmart target areas

- `server/data/taxsmart_target_areas.json` holds the City's list of 193 tract numbers, from its PDF dated June 10, 2019. The owner supplied the first copy because chicago.gov refused the development machine.
- The numbers are 2010 census tracts. Reports use 2020 tracts, so `census_tracts_2010.json` (Census Bureau relationship file) maps each back. 11 tracts are only partly inside and 47 are numbered parts of a tract the City lists whole; those cards say to confirm with a lender.
- `TAXSMART_AREAS` in `server/taxSmartAreas.ts` asks for the PDF every 30 days with an ordinary request. If the City refuses, or the page is not the list, the saved copy stays.

## Leftover issue

It is not yet known whether chicago.gov answers the published site. After a publish, look in the server log for `[lists] taxsmart-areas-v1`: "collected" means the refresh works; "kept as it was" means it does not, and the PDF must be checked by hand, about once a year. Do not route around a refusal.
The yearly dollar limits in `incentives-config.json` are still typed in from the City's 2026 notice.
