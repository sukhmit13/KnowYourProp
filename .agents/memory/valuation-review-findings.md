---
name: Valuation review findings (on hold)
description: What the December 2026 review of Valuation & Cash Flow found. The user put the section on hold; nothing here is fixed yet.
---

**Status:** on hold at the user's request, December 25, 2026. Read-only review; no
code changed. Get the user's go-ahead before building.

## Confirmed by running or reading the code

1. **Rent defaults to the smallest home size.** `buildValuationRentalSources` in
   RunDetail lists RentCast rows from studio up and the calculator picks the first.
   With sample rents, three homes at $700,000: studio default gives NOI $21,630 and
   0.53x coverage; 2-bedroom gives $49,117 and 1.19x. Every home also gets the same
   size. Assessor bedroom counts (residential) and the commercial file's unit mix
   are already loaded and unused here.
2. **Calculator inputs are never saved.** `handleSaveReportContext` has no caller.
   Only the price saves, so a reload loses the rest and the Insight Report does not
   receive current calculator results.
3. **Down payment is locked** to the loan preset.
4. **Day care benchmarks show for every SBA business**, not only day cares.
5. **Hard-coded "§17.5"** references break when sections move, and the unsaved
   building-area note prints square feet as dollars.
6. **One home is assumed** when no source records a count (it is disclosed).

## To check or decide

- FHA/VA preset is 5% down for both. VA requires none and charges a funding fee;
  FHA adds insurance premiums. HUD's own wording on FHA's minimum was not found.
- The 30-year average mortgage rate is also used for 5+ homes and commercial.
- SBA 7(a) rate is Prime + 2.75%. The regulation caps loans over $350,000 at base
  rate + 3%. The 504 rate is the 10-year Treasury + a hand-set 1.50%.
- Taxes are the last full bill, which can include the current owner's exemptions.
- No source is recorded for insurance ($200/sf x 0.7%), repairs ($1,250 per home),
  utilities ($750), reserves ($250), vacancy (5%/10%) or management (6%).
- HUD rents include utilities; the model deducts utilities separately.

## Status, December 2026

For homes of one to four units, items 1, 2, 3 and 6 are fixed, along with the FHA down payment, the exemptions in the
tax bill, and the unsourced repairs, utilities, reserves and vacancy figures (see `valuation-noi-model.md`). They are
still open in the calculator for businesses, storefronts and buildings with five or more homes, as are items 4 and 5.
