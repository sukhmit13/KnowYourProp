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

**Old mistakes:** trends counted whole neighborhoods as the ZIP (60622, 2025: 4,368 condo sales shown, 558 real); comps read only the newest 500 sales in the county (about seven weeks of two-flats) and took sizes and locations from a file archived in January 2020 with no condos.

When the rules change, raise `rules` in `use-runs.ts` and `reportPdf.ts` and the version in `transactionTrendsCache.ts`, so saved reports do not keep old figures.
