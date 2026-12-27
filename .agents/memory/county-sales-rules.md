---
name: County sales rules
description: How sale trends and comps count Cook County sales, and the mistakes the old lookups made
---

`server/countySales.ts` holds the shared rules; `transactionTrends.ts` (ZIP trends) and `comparableSales.ts` (comps) use them.

- **A sale is a document, not a row.** The county file has one row per parcel, each with the full price.
- **Garage spaces are class 299 too.** `3r7i-mrz4` flags them (`is_parking_space`); the list is kept per township for 30 days.
- **Location comes from `pabr-t5kh`** (current parcel file: coordinates, ZIP, class). The sale file has only an Assessor neighborhood, which runs across ZIPs.
- **Classes follow `shared/assessorClasses.ts`.** 204 and 234 are houses; 205-207, 278 and 295 are houses; 211 is two to six units.
- A price stands for a property only when the document covered one property (with or without its garage).
- Years start in 2019 and end with the last complete year in the data; a median needs five sales.

**Comps ("Nearby Recorded Sales") read the state's transfer filings first** (`server/stateSales.ts`, data.illinois.gov, weekly, saved 7 days per square mile). The county gives class, location, size and units, and its sale file is the backup when the state does not answer; the page says which was used.
- Always filter `line_1_county='Cook'`: other counties have parcel numbers that look the same.
- Bank, court, short, auction and government sales are shown with a label and left out of every figure. "Not advertised" is shown but counted.
- No deed type means a transfer the state exempts, not a sale. Quit claim, executor, related-party and part-interest deeds are left out.
- **Unit counts are checked twice.** On 3,363 Chicago sales of class 211 (June 2025 to Dec 2026) the county and the filing gave the same count on 79%,
  within one on 95%; on lots with several buildings only 48%. A sale matches by units only when both agree or the filing is blank.
- **The filing's count is also a source for the property itself** (`filedUnits` in `shared/propertyUnits.ts`): from late 2013 on, one parcel per price, not
  condos. It fills a blank county count and never overrides one. It is what buyer and seller reported, not a finding that the units are legal;
  only a City zoning certificate shows that.
- Same number of homes first, then size. Under five alike sales, the figures use the whole class and say so. Stores and offices of mixed size get a range, no typical price.
- **The full price leads.** Equipment or goodwill is one small note. No "real estate only" price, no estimated value, no confidence grade (user's decision). Over 10% non-building: no price per square foot.
- Condition is unknown and the page says so; City permits are the only clue.
- `fetchSaleHistory` merges the filings into a parcel's own history: flags on known sales, plus sales newer than the county's newest.

**Old mistakes:** trends counted whole neighborhoods as the ZIP (60622, 2025: 4,368 condo sales shown, 558 real); comps read only the newest 500 sales in the county (about seven weeks of two-flats) and took sizes and locations from a file archived in January 2020 with no condos.

When the rules change, raise `rules` in `use-runs.ts` and `reportPdf.ts` and the version in `transactionTrendsCache.ts`, so saved reports do not keep old figures.
