---
name: Report workflow rules
description: The shared rules every section of the report follows, from checking zoning first to when zoning attorneys show. Says which are built and which wait for the owner's approval.
---

**User (December 26, 2026):** "Help me come up with the rule that's complete and holistic." "They're all kind of like workflow rules that we need to establish."

1. **Zoning first.** Nothing about a use is looked up until zoning has answered. BUILT (`useScanDecision`).
2. **Not allowed stops.** Say so in red and send people to the zoning attorneys. The competitor search is offered only on a commercial corridor (a main street address with commercial zoning within 100 feet; `/api/commercial-zoning-nearby`, City zoning map and street file), with business space on record, or a failed check. BUILT.
3. **Do not ask what the record answers.** A home on an R lot, with no business space on record and not on a commercial corridor, is not asked for a use. Project Use Analysis is left out, and Change Use offers only uses the district does not rule out. BUILT (`shared/homeUse.ts`).
   100 feet alone was too loose: 2747 N St Louis and 522 N Claremont are both side-street homes within 100 feet of commercial zoning.
4. **Attorneys show when something triggers a zoning review,** not only when the use is not allowed. NOT BUILT, see below.
5. **Section order follows the property type.** Approved and switched on December 26, 2026 in `shared/sectionOrders.ts`, industrial included. Who is reading comes later. A dragged order always wins; shared links keep the owner's order.
6. **Unknown is never no.** A failed check never hides a section, stops a search or calls something allowed.

## The zoning review rule (proposed, not approved)
**User:** "If you add an addition, it's not a change of use, but you still might need a zoning attorney to go above and beyond the square footage allowed." "it kicks in not just with the zoning use, but also with the setback or the addition (or whatever other information we have that we know would trigger some type of zoning review)."

Compare what is there, or what someone plans, with what the lot allows by right. Each check answers fits, needs review (reason and route), or can't tell. A building already over a limit is noted as existing, not as a problem, unless a change is planned.

- Checks: use, floor area, number of homes, height, parking, setbacks and yards, special layers (planned development, landmark, special district, pedestrian street).
- Needs new questions: what is planned (addition size, added homes, added height, work closer to a lot line). The report has none of these today.
- Routes: rezoning attorneys for a use or a size beyond what exceptions cover; Zoning Board attorneys for special uses and variations; the Zoning Administrator for small adjustments.
- Zoning Board cases since 2021 in our copy: 2,884. By description: setback 847, parking 197, open space 196, floor area 109, lot area 94, height 58. One case can count in more than one group.
- NOT CONFIRMED: the size limits that separate an adjustment, a variation and a rezoning (17-13-1003 and 17-13-1101). Web search summaries disagreed or gave none, and the code site refuses this machine. Until read in the code, say "needs a zoning review" and do not name one route for floor area.

## Later idea: what got approved near you
**User:** "a dataset of the types of variances or upzoning that's likely to be accepted based off of the zoning board cases and their results". Then: "We should just go by either near you or in your ward".

- Nearest cases first, then the ward. Never citywide. Always show the count.
- No "likely to be accepted" score: since 2021, 798 of 847 setback cases were granted and 19 denied; of rezonings 2,071 passed, 3 failed, 1 was withdrawn and 272 are pending. Cases dropped before filing leave no record.
- The Zoning Board file gives almost no amounts: 3 of 1,010 setback, floor area and height cases since 2021 mention any number. Rezonings give the from and to district (RS-3 to RT-4 is the most common, 97), so the size of the ask can be worked out there.

## Combined sections (approved and built December 27, 2026)
- **Zoning History is the last numbered part of Zoning.** Past cases start closed behind their count. A pending application, a map that disagrees with the last rezoning, and a Type 1 permit deadline stay in the open. The row's one-liner says the finding, "No past zoning cases found here", or that the check did not finish.
- **Historic Status is the last numbered part of "Parcel, Building & Historic Status".** Nothing listed is one line that says what was checked, never left out: the user worried it "might just look like it's omitted from the search". The badge is the normal parcel one unless the property is on a historic list, then the historic status takes it.
- **Entertainment & Culture is inside "Places, Culture & Surroundings"** (was What's Nearby): closest places first, then restaurants, murals, landmarks and galleries, then surroundings and vacant buildings.
- A landmark, landmark district or demolition hold also shows at the top of Development Potential.
- Someone who removed either old section from a report or a shared link keeps it out (`REMOVABLE_PARTS` in RunDetail.tsx).
- Recommended, not built: retire Corridor Intelligence after In the News; hide Development Potential for condo units, SBA loans for homes; a Developer order led by Zoning; Neighborhood & People about 9th for investors, businesses and commercial.
- **Childcare stays in both places (user, December 2026):** the numbers in Schools & Childcare are "just kind of general data"; the ones in Project Use are "about a business". At a home, the Project Use daycare data does not apply "unless they're trying to open up a home daycare".

## Hiding sections by reader: on hold (user, December 2026)
- "I don't want to make this decision yet." A hide list was shown per reader; nothing was built. Reorder the 23 sections first.
- Business License History is "a good indicator for justifying our rent in a location", so do not treat it as filler.
- Mortgage & Lending and Valuation hold average prices that a renter or owner can use: "Maybe we need to think about those takeaways as well before we get rid of it."

## Other mismatches to handle like the St. Louis house (listed for the user, not approved)
1. A reader's answer that does not fit the building (renting an apartment where the record shows no homes).
2. The same use already licensed there: say so before asking for a zoning change.
3. A lapsed storefront on a residential lot (18-month clause, 17-15-0304, still to be confirmed).
4. Vacant land: no building sections; Developer order; ask what they plan to build.
5. A condo unit: association limits, no lot-size figures for one unit.
6. A space too small for the use. 7. Liquor limits. 8. City-owned or tax-exempt property. 9. Someone who already owns it (insight-report-context section 15).

## Section picker in the funnel (user's idea, December 26, 2026; not built)
- **User:** after they answer "owner, single family", a pop-up lists every section: "Here are the sections that we recommend. You can check others if you feel like they're important information for you." The picks feed the Insight Report, "75, 80% of the way there".
- This replaces hiding sections on our own guess. The per-reader orders decide what is recommended.
- Proposed, not approved: about ten checked, the rest behind one "Add more" line; one tap accepts; the choice can be changed on the report; a warning in an unchecked section always shows; paid lookups for unchecked sections wait until opened.

## New funnel (user's direction, December 26, 2026; not built)
- **User:** likes the priority order of the mismatch list, "especially the vacant land one". If the address is a vacant lot, ask up front what they would build: "owner, single-family, like a 5,000-square-foot home".
- **User:** no skipping who they are: "They have to tell us what they are": owner, investor, developer, renter for commercial, renter for residential. Today all five questions can be skipped.
- Proposed, not approved: look the parcel up while they answer; one required question, with "Just looking" as an honest answer; a second question that depends on the property (vacant: what would you build and how big; home: planning to build or add on; commercial: what use), which can be "Not sure"; then the section picker. Ask people to confirm that a lot is vacant, since the county record can lag. Drop the professionals and "anything to add" steps. Never ask someone opening a shared report.

## Finish the data first, then cut (user's direction, December 26, 2026)

- Finish the data work in every section before deciding which sections to keep or remove. Section orders and hiding wait for that decision.
- Goal: a short, true story for every property, built only from the data, with as much done automatically for the reader as possible.
- Funnel mockup trims, so the reader sees fewer choices: five roles (home owner or buyer; investor or developer; business owner; renting a home; just looking or helping a client), at most four answers on the second question, and the recommended sections as a plain list with one "Looks good" button and a "Change sections" link.
- Section orders by property type (approved and switched on December 26, 2026):
  - House or condo: ownership propertyTax countyRecord permits listing zoning schools crime transit proximity market professionals potential rentalMarket people incentives valuation development news corridor newBusinessLicenses businessLicenses analysis
  - Two or three flats: the house order with rentalMarket at 5
  - Apartment building: ownership propertyTax countyRecord zoning permits rentalMarket valuation listing people market potential incentives transit crime professionals development proximity schools corridor newBusinessLicenses news businessLicenses analysis
  - Commercial: ownership propertyTax zoning countyRecord permits businessLicenses rentalMarket valuation people analysis incentives listing potential newBusinessLicenses corridor transit development professionals market crime proximity news schools
  - Vacant land: zoning potential ownership propertyTax countyRecord permits development incentives people listing valuation market rentalMarket transit crime schools proximity newBusinessLicenses corridor professionals news analysis businessLicenses
