---
name: Valuation NOI model
description: Transparent NOI build-up in the valuation calculator — one model, tier/mode rules, dual DSCR conventions.
---

# Valuation model rules

Every deal has two income halves. Property taxes and building insurance belong only in the property half. Combined business + real-estate operating expenses exclude occupancy, property taxes, and building insurance. Business-only Simple expenses include leased occupancy; Detailed separates that cost. Debt service is subtracted once, after NOI. Space occupied by the business produces no property rent; leased-space income covers only space leased to others.

**Why:** The user's valuation specifications require an auditable model without charging occupancy or property costs twice. The complete rebuild explicitly permits editable planning defaults of 75% for business-only leases and 60% for business + real estate, distinguished from verified operator costs.

**How to apply:** Preserve one resolved NOI, including negative values, across statements, metrics, saved reports, and exports. Rental detail tiers and daycare detail tiers are views of identical arithmetic. SBA Simple versus Detailed selects different explicitly entered income models; seller add-backs are claims, not verified earnings. A business-inclusive yield is not a comparable real-estate cap rate.

Property taxes always come from the Cook County record, never a listing's tax figure. Existing property composition controls applicable income streams; zoning permissions do not establish existing residential or commercial space.

**Why:** The user stated these as standing evidence rules; a seller's current bill and allowable zoning do not establish buyer expenses or existing income.

**How to apply:** Keep edited assumptions distinct from records. Housing-rent estimates must not become warehouse or other wholly commercial rent. Economic DSCR and the eligible residential rent/PITIA loan convention must share the same expense inputs, but remain explicitly different ratios.

Unknown inputs must stay unknown, not become assumed zero expenses, zero purchase prices, or underwriting results.

**Why:** Empty business expense fields can otherwise produce apparently positive income and misleading coverage classifications.

**How to apply:** An explicit zero is a valid assumption; an empty required field is not. Consumers of incomplete calculator snapshots may retain raw inputs but must not treat numerical outputs as evidence. Classify calculated coverage against reference thresholds without predicting financing approval.

Presentation rebuilds must preserve the existing calculation formulas and numerical daycare scenarios by key; reference HTML supplies layout, not numerical inputs.

**Why:** The user explicitly required “No arithmetic changes” in the complete rebuild, while requesting new labels and density-grouped presentation order.

**How to apply:** Capture numerical baselines before changing presentation. Simple percentage and Detailed dollar views must resolve to the same NOI for equivalent expenses. Treat the supplied BizBuySell SDE figures as neutral reference context, not underwriting targets or verified property costs.

Manual income drafts survive automation refreshes and source switching. Building-area changes take effect in both sections only after saving the existing shared property override.

**Why:** The user required that typed values never be silently discarded or overwritten, and specified “on save, not per keystroke” for shared area updates.

**How to apply:** Keep derived estimates visible beside manual income, distinguish empty overrides from explicit zero, and use one persisted building-area owner with shared validation.

Residential housing-cost estimates must include editable recurring HOA/condo dues.
Prefill only explicitly published dues from the active listing for the searched
property/unit, with a known payment frequency and a listing-claim label. Missing
condo dues stay unknown; an explicit zero is valid. Manual edits and clears
survive listing refreshes and must not carry to a different property.

**Why:** The user identified omitted condo expenses and requested active-listing
prefill using the existing calculator design.

**How to apply:** Keep PITI distinct from total housing cost including HOA.
Annualize dues in rental expenses and the rent-based loan coverage denominator,
without subtracting them again from a full net-NOI override. Do not assume
special assessments are recurring dues or infer a dues amount from property type.

## The home calculator (December 2026)

Houses, condos and buildings of two to four homes use `ResidentialCalculator.tsx`, with the math in
`client/src/lib/residentialDeal.ts` and the rents in `client/src/lib/rentSuggestions.ts`. Everything else,
and business loans, still use `ValuationCalculator.tsx`.

- Only what the person changed is stored (`HomeEdits`); every other number keeps following the records. It is saved
  with the report about a second after a change, never before one.
- Rent order: rent roll (not projected) > an advert for that unit in the last 24 months > nearby homes with the same
  bedrooms > HUD. Older adverts, and adverts that name no unit, are offered but never filled in. No bedroom count
  means no rent. Another condo unit's rent is never offered.
- Taxes are the last full bill plus the current owner's exemptions, except the homeowner exemption for someone moving in.
- 25% of the rent is set aside in place of separate vacancy, repairs and reserves (Fannie Mae B3-3.8-02).
- Loan limits refresh from HUD's yearly files (`server/loanLimits.ts`); this year's limits or none, never last year's.
- FHA premiums and smallest down payments are not published as data. They are constants in `residentialDeal.ts` with
  their source and must be checked by hand when HUD or the agencies change them.
- A cost nobody knows is named beside the total. Cap rate and cash-on-cash wait until every number is known.

### Layout and loan choices (December 27, 2026)

- No tabs. Price, loan and down payment on the left; the month on the right, where each line opens to show its source and
  be changed. Two to four units show living in one beside renting them all.
- A house that every record calls one unit is never asked for its unit count. Records that disagree always ask.
- Averages: 30- and 15-year fixed (Freddie Mac, through FRED), FHA (Optimal Blue), 5- and 7-year ARM (Freddie Mac's weekly
  file, which began December 10, 2026), and the largest banks' 5-year ARM (Bankrate, through FRED), offered beside Freddie Mac's.
  No free, dated file was found for a 10-year ARM, so it asks for a quote. A 15-year ARM is left out: 54 loans in 2025.
- Freddie Mac's ARM file shows N/A in thin weeks; the last figure is used for up to three weeks, then none.
- `server/localLoanRates.ts` keeps what Cook County buyers really paid, from federal mortgage records. It is shown as a
  check and never used as today's rate.
- Highest later payments use Fannie Mae's standard limits (2/1/5 for five years, 5/1/5 for seven and ten). ARMs need 5% down.

### Home insurance (December 27, 2026)

- `server/homeInsurance.ts`, `/api/home-insurance?zip=`. Houses and two to four units start from the average policy in the ZIP
  in 2022: insurers' records collected by state regulators and the U.S. Treasury (52 Chicago ZIPs; condos left out).
  Condos start from the middle premium Chicago condo owners gave the Census (newest one-year housing file).
- Both are raised by the federal price index for homeowner's insurance (FRED PCU9241269241262), refreshed monthly.
- The Treasury file was collected once and ends in 2022. A newer edition would be a new address, so look for one yearly.
- Owners' answers to the Census ran near half of the insurers' records for the same places. Never use them where records exist.
- The index is national. Illinois rose faster than the nation in 2018 to 2022, so the result may still be low.
- The figure is for owners living there. Landlord policies cost more; no first-hand figure was found, so none is given.
- $200 a square foot x 0.7% has no source. It remains only in the calculator for storefronts, businesses and 5+ units.
