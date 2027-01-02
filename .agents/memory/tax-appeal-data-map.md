---
name: Tax appeal data map
description: Which records a full tax appeal needs, which the report already has, and when each is pulled.
---

Rule from the product owner (Jan 2, 2027): appeal-only data is not pulled until someone decides to appeal and pays. The light check
in the report (similar homes' assessed values and past appeal results) stays, because it tells them whether there is a case first.

**Already in the report, and reused by an appeal (never pulled twice):** County parcel and home card (`pabr-t5kh`, `x54s-btds`),
assessed values (`uzyt-m557`), Board and Assessor appeals (`7pny-nedm`, `y282-6ig3`), State appeal board cases, County sales and State
sale filings (`wvhk-k5uv`, `it54-y4c6`), exemptions by year, tax bills, City permits (`ydr8-5enu`), zoning (`dj47-wfun`), street
direction (`pr57-gg9e`), building outlines and heights, newest aerial photo, the active or last listing, filed surveys.

**Built January 2, 2027, hidden (`server/appealRecords.ts`, `shared/appealFiling.ts`, `server/appealFiling.ts`).** No page or web address
reaches it, and nothing calls it but `scripts/appeal_records.ts`. When the appeal becomes a product, call `getAppealRecords` only after payment.
- With a report it reuses the saved sections. Without one it looks up only the sections an appeal uses. Appeal-only records never go into the
  report's record, because the Insight Report and the chat read everything in there.
- This property: every building card, each office's value, reductions and sales by year, and the name and mailing address the County has (never cached),
  compared with the mailing address on the tax bill. Title is read for the property only, with no search under the owner's name.
- Every home within half a mile in the township: the same facts, with condition, garage, basement and air, which office lowered it, how the County marked each sale, zoning and kind of street.
- Township homes that sold for a similar price and were then lowered, with what the State filing says. Only with a purchase price.
- Vacant lots within half a mile with City map size, zoning, kind of street and land value. Only for a vacant or garage-only lot.
- Past aerial photos with that year's lot lines; wrecking permits nearby; the filed survey only when sizes are in doubt, because reading one costs money.
- A source that doesn't answer is "not checked", never "none".
- Matched 126 of 126 figures in three packets and 30 of 30 vacant lots worked out by the appeal tool.

**Refreshed by the site every week:** Board of Review filing and evidence dates by township, the links on the Board's forms page, the date on the
Board's rules, and the Assessor's list of open online filings. Dates older than three weeks say "check needed", never open or closed.

**Checked by a person on the date in the rule watch:** the Assessor's two blank forms, its rules and its township calendar. Its site refuses automated reads.
Do not work around that. Blank forms are in `server/data/appeal_forms/`; `blankForm` says when to look for a newer one.

**Not in the site, on purpose or not yet:**
- The Assessor's own sales file (how its model treated a sale). About 200 MB in a format the server can't read today. Useful, not required. Never read seller, buyer or reviewer fields.
- Our 2024 estimates. Private, and this code is public. The same goes for how comps, years and the target value are chosen.
- State appeal board decisions used as examples: short facts with a link, no names.
- Online notary service. Optional, and only with the product owner's account key.

**After filing (not built):** check the Assessor and Board results each month by PIN, in the datasets already connected, then the Treasurer's refund application. The public data has no decision dates.

**Build order when the appeal moves to the site:** reuse the saved report first, pull only what is missing after payment (built), store it with the appeal and not in the report page, then run the packet checks.

**From the owner, never from a dataset:** purchase papers, photos, inspection, survey, the Assessor's Home Value Report, signatures.

**Logic, not data, still only in the appeal tool:** choosing years and comps, the target value, savings, forms, packet, its checks, and filing steps.

**Running list:** when the appeal tool or the Insight Report starts using a new source, add it here or to the section's own note the same day, with whether the site reads it yet.

**Every source, by name and code (checked against the code January 2, 2027).** All of these are read live by site code; none is an uploaded file unless it says so.

| Source | Code or address | Used for | Refreshes |
|---|---|---|---|
| County parcels | `pabr-t5kh` | Location, class, township, County neighborhood | Live, each lookup |
| County home cards | `x54s-btds` | Size, age, rooms, condition, garage, basement | Live |
| County assessed values | `uzyt-m557` | Each office's land, building and total by year | Live |
| Board of Review appeals | `7pny-nedm` | Past results, reasons, who filed (own property only) | Live |
| Assessor appeals | `y282-6ig3` | Past results and status (no dates in it) | Live |
| County sales | `wvhk-k5uv` | Sales, and how the County marked each | Live |
| County addresses, owner and mail names | `3723-97qp` | Owner's own property only, never cached; comps get address only | Live |
| State sale filings | `it54-y4c6` (data.illinois.gov) | Price, dates, kind of sale, deed number | Live, weekly at the State |
| State appeal board cases | ptab.illinois.gov decisions | Open or closed cases by PIN | Live |
| City permits | `ydr8-5enu` | Work that could explain a value; wrecking permits | Live |
| City violations | `22u3-xenr` | Kept out of appeal packets; report only | Live |
| City building outlines | `syp8-uezg` | Rear building, garage or house | Live |
| City lot map | gisapps.cityofchicago.org, operational layer 1 | Lot size and shape | Live |
| City zoning | `dj47-wfun` | Picks vacant lot comps | Live |
| County past lot lines | gis.cookcountyil.gov `parcelHistorical` | The lot as drawn in each past year | Live |
| County aerial photos | gis.cookcountyil.gov imagery, by year | Was a building there that year | Live |
| Recorder documents | County Clerk recordings, by PIN | Deeds, mortgages, easements by name. The same lookup the report uses | Live; can be refused, then "not checked" |
| Treasurer bill | The report's existing tax lookup, unchanged | Bill, paid or owed, mailing name and address | Live |
| Board filing dates | The Board's own sheet (a PDF it posts), read by `server/appealFiling.ts` | Filing and evidence days by township, now stated in the first look | Weekly |
| Board forms and rules page | cookcountyboardofreview.com forms and rules | Whether a form or the rules changed | Weekly |
| Assessor open online filings | propertytaxfilings.cookcountyil.gov | Which exemption and appeal filings are open | Weekly |
| Blank forms | `server/data/appeal_forms/` (six PDFs saved in the repo) | Filled in for the owner | By a person; `blankForm` says when to look |
| Assessor forms, rules, township calendar | cookcountyassessoril.gov | Form year, rules, Assessor windows | By a person, on the rule watch date. Its site refuses automated reads |
| Tax sale list | `server/data/tax_sales.txt.gz`, placed by hand, not in the repo | Past tax sales for one property | By hand. Dated May 1, 2025 |

**Tried and ruled out, so nobody tries again:** the Assessor's Home Value Report site (forbids automated reads and has a captcha; the owner downloads it), the Department of Buildings' own counter system (not public; the open data file `22u3-xenr` is what exists, so old open violations are labeled old with the City's last-updated date), Chi311 Plus (an outside app, link at most).

**First look now states the Board's date** (`boardLine` in `shared/appealFiling.ts`, shown by `AppealCompsPanel`). It never says open or closed from a reading older than three weeks; then it links the Board's calendar. The Assessor's dates are linked because no list can be read.

