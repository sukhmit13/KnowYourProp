---
name: Incentive sources
description: Which official map or list answers each location incentive, and traps in those sources.
---

Checked December 25, 2026. Every lookup answers yes, no or unknown. Unknown is never shown as no.

- **NOF:** the City's priority and eligible corridor layers, the ones its own lookup app uses. The older "NOF eligible areas" layer is low-income census blocks, not the program boundary.
- **SBIF:** a district takes part if it is on the City's SBIF map layer or on SomerCor's rollout calendar. The map layer leaves out Near North, North Pullman, Lake Calumet and Cortland/Chicago River, which are on the calendar. Match whole names; `CALENDAR_NAMES` in `server/sbif.ts` maps the calendar's short names.
- **SBIF months:** read daily from the calendar at somercor.com/sbif, which posts about 12 months, five districts a month. Never type these dates in.
- **MMRP:** the City's 11-area ArcGIS layer. The open-data file with the same name is from October 2013 and has 13 different areas.
- **CHA Mobility Areas:** the authority's own layer covers all 77 community areas, so being on the map means nothing. Read `Mobility_Area_CURRENT___ORIGINA` (42 areas, the field the map draws). The `PROJECTED` fields are not in force.
- **TaxSmart:** open citywide. The City's target area list is a PDF with no map layer, so the card gives the census tract and both sets of limits instead of deciding.
- **Class 7a/7b:** a TIF, Empowerment Zone or Enterprise Community points to the area rule being met. Other designations exist, so none found is something to confirm, not a no.
- **Dates:** put them in `shared/incentiveDates.ts` or a `dates` list in `incentives-config.json` with a last day. They stop showing by themselves.
- **CDG:** one rule in `shared/cdg.ts` feeds the badge, card and printing.

## Application cycles (checked December 25, 2026)
Dates live in `shared/incentiveDates.ts` (hand-built cards) and in `dates` / `applicationAvailability` in `server/data/incentives-config.json`. Each has an `until` day, so it stops showing by itself.
- **HomeGrown:** closed, at capacity, no waitlist (City, NHS Chicago, The Resurrection Project). While closed, the Insight Report must not count it in the purchase budget. Remove `applicationAvailability` when it reopens.
- **Opportunity Zones:** Illinois DCEO's FAQ says new first-round investment stops December 31, 2026. An earlier version of the site wrongly said 2028, which is when the zones themselves end. Both rounds are read live from HUD's maps.
- **CCSA:** quarterly, 2027 deadlines Feb 19, May 21, Aug 20, Nov 19. **Adopt-A-Landmark:** City says spring 2027. **R3:** last round closed March 6, 2026.
- **NMTC:** the project does not apply; CDEs do. **Solar for All:** an Approved Vendor applies.
- **To confirm:** whether the County Board ended Class 7a on June 1, 2026 (Legistar file 24-3623). One news report says a committee approved it. The Assessor still had a 7a application dated January 2026.

## Fit rules (added December 25, 2026)
The order is: rulebook first (`shared/incentiveRules.ts`: buyer or tenant, use, home count, condo), then purpose (`shared/incentivePurpose.ts`), then place (`server/incentiveFit.ts`). A map is asked only if the rulebook did not already say no. All place checks run together. A program shows only if the asset, the use or both fit, with the one thing left to confirm.
- **Food deserts:** the State's own grocery map (`IL_CensusTracts_FoodAccess_0826`, field `IS_LILA`). It also has the Census poverty rate, used for CHA voucher savings when the report's own Census figure is missing. The county checks a separate health department list for Class 7d, so it stays "one thing to confirm".
- **CHA voucher savings:** tract poverty must be under 12%. 11% to 13% is too close to call and says so.
- **Class S:** HUD's assisted building list, matched by street address only, never by a nearby building.
- **Tenants:** programs only an owner can apply for say so. A renting daycare can still get a lead line replaced if the owner agrees.
- **Class 8, HUBZone, Class C, ARO:** ruled out or held at "confirm" unless the use, county class or project points to them.
- **City lots (ChiBlockBuilder) and BNAH:** the City's land inventory (`aksk-kvfp`, updated daily), matched by street address only. ChiBlockBuilder needs "Owned by City". BNAH needs a City sale since 2018, then a question about the land sale agreement.
- **Workforce Solutions:** for a business that will operate here, owner or tenant. Its next round date has an `until` day.
- **Left out on purpose:** CIC Opportunity Investment Fund (newest source is 2023, and its areas are not published as a map), Good Neighbor Next Door (HUD's public home list is stale), StormStore, Jackson Park Housing Pilot (not open), Landmarks Illinois small grants (who can apply is not stated).
- **Could not be read directly:** cicchicago.com and illinoisshines.com refuse automated visits. Recheck CIC's North Lawndale and Woodlawn terms by hand.
- **Yearly dates to refresh:** CHA voucher savings, property tax debt pilot, shared sidewalk (all have an `until` day).
- **RRIF and TIFIA station loans:** rules come from the law itself (49 U.S.C. 22402 and 23 U.S.C. 601), because transportation.gov refuses automated visits. Within a half mile of a Metra station, large project uses only, 20+ homes for housing (our own screen), developers only. TIFIA's law has a September 30, 2026 cutoff. Congress extended transportation programs to March 19, 2027, but whether that moves this cutoff is not confirmed. Recheck in March 2027.
- **LIRI:** industrial use inside a City industrial corridor (`3tu3-iesz`). **Neighborhood Business Network:** the City's October 2026 name for the Neighborhood Business Development Centers. Free help for business owners in every ward. The last round for nonprofits closed November 6, 2026.
- **For-profit or nonprofit (`last_entity_type`, "for_profit" or "nonprofit"):** a rule's `onlyFor` rules a program out only when the user answered. No answer rules nothing out by itself. The nonprofit property tax exemption is the exception: it needs the answer "nonprofit" or a civic use before it shows.
- **Use names:** `shared/projectUses.ts` is the only place that turns the intake's everyday names into the City's use names. Never guess by shared words. That guess once saved "Law Office" as "Post Office".

## IHDA down payment help (December 28, 2026)
- `server/ihda.ts` reads three IHDA sources weekly, with no uploads: the program directory page, the limits page (Cook County rows) and IHDA's targeted-tract map layer. A page or map that cannot be read in full never replaces the kept copy.
- The card says whether the address's Census tract is a targeted area, what each program lends and how it is repaid, who has to be a first-time buyer, and the price and income limits.
- Fixed: the old hand-written text applied the first-time rule to every program (only IHDAccess Home has it, and it is waived in targeted areas), allowed four units (IHDA allows two), and gave no amounts or limits.
- "Limited funds remain" is in the page's code for every program but hidden on the page, so it is not a real status. Do not show it.
- IHDA's tables are for IHDA's programs only. TaxSmart has its own target areas and limits.
