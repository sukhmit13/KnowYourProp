# Rules the report states need their official source

- Any zoning or building rule shown must link to the government page or ordinance it was read on. Check the rule for the reader; do not tell them to go and ask. A rule that could not be read is not shown as fact.
- The rules live in `shared/lotRules.ts`: the Predominance of the Block (606) District, the Pilsen Multi-Unit Preservation District, the RS-3 two-flat rule (17-2-0303-B) and accessory dwelling units. Each carries its City Clerk record.
- Ordinance text is scanned. Text extraction drops strike-through and underline, so read the page images before relying on amended wording. Several ADU limits still quoted online (700 sq ft, neighbor notice) were repealed in 2025.
- `server/blockFacts.ts` counts one side of a block from county records. An answer must survive one lot being recorded wrongly, otherwise it reads "Too close to call".
- The City ADU application file holds applicant names. Request only the street number, status, count and date.
- The demolition fee and tenants' right to buy end after December 31, 2029 unless extended (`PILOTS_END`).
- A coach house is a zoning right, not an incentive. It belongs in Development Potential.
- Not confirmed: whether basement space counts toward the floor-area ratio.

## Property tax appeal comps (`shared/appealComps.ts`, `server/appealComps.ts`)

- Never suggest or sell an appeal unless the records support it: at least 10% above the middle similar home and the middle home of similar age, three lower homes, and under $100,000 of permitted work in ten years.
- Comps stay within a quarter mile and the Assessor neighborhood, same block first. The Board of Review asks for the same block, or one or two away.
- Test on 2024 and 2025 County results: homes passing within a quarter mile won 85% of appeals (426 cases); others won 48%. 89% of homes had enough comps. Never print a chance of winning.
- Show at least five where they exist. The Assessor asks for three, recommends five, and warns against picking only low ones.
- A purchase above the County's value weakens an appeal. In 2024 and 2025 Board results, homes that passed the rule won 90% with no recent sale (807) and 69% when bought for more than the County's value (101). Say it, without the odds, wherever an appeal is suggested.

### What each official form takes (2026 editions)

- Assessor appeal: six comps, PIN and class only, plus a free-text facts box, desired market value, and any purchase since January 1, 2024. One form covers the current year, a Certificate of Error, or both.
- Certificate of Error: no comps. Tax years 2021 to 2025 and a specific reason. Tax year 2021 is due December 31, 2026. Comps must use that year's values, not the newest.
- Board of Review: no comps on the form; evidence goes in separately. Asks for a purchase since January 1, 2023. Its notice says non-attorneys may not complete the form or present for a taxpayer, so the site never fills it in.
- State appeal board (PTAB1A): at least three comps, nine columns, more pages allowed. Within 30 days of the Board's decision. Asks for neighborhood code and distance.

## Measuring a lot (setbacks and the space behind a building)

- **Buildings:** Cook County "Building Footprints 2022" (laser scan, spring 2022),
  `gis.cookcountyil.gov/traditional/rest/services/buildingFootprint_2022`. The City's own
  footprints (`syp8-uezg`) stopped updating in August 2015 and many outlines come from 1998
  aerial photos, so never measure from them.
- **Lots:** City parcel map. The County's parcel layer has the same lines.
- **Check on 84 homes (December 2026):** 79 measured, 77 within 5% of the County lot size.
  About 1 in 12 has an outline 3 or more feet past a front or rear lot line; there the two maps
  do not line up, so the page shows a range. Building sizes and gaps between buildings are not affected.
- **Photo:** the County's newest aerial photo (`imagery/rest/services/CookOrtho<year>`), found by year
  so a new flight shows up by itself. Ask for a picture shaped like the box in degrees; for any other
  shape the server quietly returns a larger area and the marks miss the roofs. Terms on the 2025 set: use "as is".
- **Outlines:** corners within 12 degrees of square are squared, and strips under 3 feet wide are left off.
  Lot lines are moved on the photo only when there is room at the other end. Check changes against photos,
  not only numbers: photos exposed a garage counted as part of a house.
- **Structure:** County home cards give basement type (full, partial, slab, crawl), basement finish and
  exterior wall. No height, wall thickness or foundation material. They never show a building can carry another floor.
- **Coach house limits:** 22 feet tall, 3 feet open on one side (SO2020-2850); 15-foot gap, 2 feet
  off an alley, no square-foot cap (SO2024-0008918; read the page images, struck text looks live in plain text).

## Addition check (basement, walls, underpinning)
- Shown only when the reader's own words ask for an addition (`shared/additionCheck.ts`). It never says a building can or cannot carry one.
- City permits were tested first. Underpinning does not signal an added floor: 36 of 294 underpinning permits on homes added a story or
  dormer, 34 more added something else. The rest repaired the foundation or lowered a basement. Basement type did not predict it either.
- Cost comes from permits for underpinning alone (`server/foundationCosts.ts`), rolling five years, refreshed monthly.
- Shown only for building up: another floor or a roof deck. A rear or side addition gets its own new foundation, so it does not trigger this.
- The site gives the permits and their range only. It never prices the work for a property.
- Cost per foot and per square foot were tested on 33 permits and dropped: both spread wider than the plain total.

## Lot lines on the aerial photo
- Width and depth come from the City parcel map. The County's recorded lot size (`x54s-btds`, `char_land_sf`) checks them.
- On 597 homes in ten parts of the city, the two agreed within 2% on 90% and within 3% on 93%. Many misses were a wrong width, not depth.
- So depth changes only when a building runs past the mapped rear line and the County's size gives the same deeper lot. Any other difference is stated, not fixed.
- The front lot line is never moved. The curb comes from the City's operational map, layer 60.
- The County parcel map draws the same lines as the City's, so it is not a second opinion.
- What is behind the lot: straight back from the rear line on the County Clerk's parcel map (`clerkCadastre` layer 1) and the City street lines.
  A 7 to 40 foot gap is an alley, a street line is named, a touching lot means no alley. Anything mixed is left blank. The City's lot layer
  lacks parcels without an address, so it cannot be used for this. Checked on about 240 lots and against photos.
- The City can draw two lines under one street name. Use the stretch numbered for the house, or the drawing comes out backwards.

## Block rules and the demolition fee
- The 606 and Pilsen block counts are about establishing a new house or two-flat. A home already standing is allowed (`settleByBlock`).
- Demolition fee: O2021-746 set it up with two exceptions, 50% of replacement homes at 60% of median income, and ordered emergency demolition.
  SO2024-0011001 raised the amounts and runs through 2029. There is no exception for an owner rebuilding.
- The Pedestrian Street wording links to section 17-3-0500. The code site refuses automated reads, so that text was not read directly.
