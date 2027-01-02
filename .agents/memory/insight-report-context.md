---
name: Insight report context backlog
description: Running list of the user's real-estate context and open questions, collected during the section reviews, to use when the one-page Insight Report is rebuilt.
---

Read with [editorial direction](insight-report-editorial-direction.md) (tone and
relevance rules) and [evidence builder](insight-report-evidence.md) (code
pitfalls). This file holds what to connect, and why it matters.

**Order of work (user):** finish every report section first (clean, fast, old
code removed), then work on the Insight Report. Do not start it early.

**Keeping it current:** when the user explains what a fact *means* during a
section review, add it here. The section itself stays data only.

Each entry is marked **User** (their view or instruction) or **To verify**
(needs an official source before it is printed).

## What the Insight Report is

- **User:** Sections show data. The Insight Report interprets it and connects
  the sections to each other.
- **User:** It is built from the report already generated for the address. It
  does not fetch the data again. The saved report is the source of truth for
  the Insight Report, the printed version and the chatbot. Anything from
  outside the report is labeled as outside information.
- **User:** The product is like a "Carfax of properties": the things a home
  inspection does not tell you. Do not overwhelm the reader.

## Connections to make

### 1. Timeline: sales, loans, permits, zoning, unit count
- **User:** Permits, zoning certificates, unit counts, rezonings and sales are
  collected so they can be put in order and explained together.
- Questions it can answer: what work was done under which owner, whether the
  unit count changed and which record supports it, and whether a rezoning came
  before a permit or a sale.

### 2. Value: sale prices are not the only evidence
- **User:** Owners may do a cash-out refinance instead of selling, so recent
  loans also say something about value. Assessed value lags and in Chicago
  usually does not reflect sale value.
- A loan amount is not an appraisal. Label any value drawn from one as an
  estimate and show the assumption.

### 3. Liens, foreclosure filings and title
- **User:** The order of events matters. A lien recorded before a financed sale
  was cleared, or clear enough to get the mortgage. An all-cash sale does not
  show that.
- **User:** What triggers this reading is a transaction after the lien or lis
  pendens, not a fixed number of years.
- **User:** A refinance also requires clean title.
- **User:** Building violations follow the same rule: one that predates a sale is
  read like a lien before a sale, as long as the sale was not all cash.
- **User:** Keep property tax liens and tax sales, state or federal tax liens,
  and mechanics liens apart. Some attach to the person, others to the property.
- **User:** For a condo, a violation on the building can show on title even
  when the unit itself is fine.
- **User:** A resolved case can still come up with a lender at a later
  refinance. Useful next step: have the dismissal or release ready.
- Reuse the title status the Ownership & Title section already shows; do not
  work it out again. Routine clean title stays unmentioned.

### 4. Development potential: as-of-right is the starting point
- **User:** Floor area, unused square footage and home count are as-of-right
  figures. A variance or zoning change may allow more, so never present them
  as the final limit.
- **User:** A property's existing condition may be an inherited hardship.
- Connect: lot conditions (undersized lot, building already over the maximum,
  more homes on record than the lot size allows) + the user's planned project +
  variances and rezonings approved nearby + the ward's attorneys.
- A zoning limit that applies to the whole district is not by itself a
  hardship. Say a condition "may support" a case; the Zoning Board decides.
- **To verify** in Title 17, Chapter 17-13: exactly what a variance can change,
  the hardship criteria, and when more floor area or more homes needs a zoning
  change instead. Only search excerpts have been read so far.
- Setbacks: the City's building outlines date from 2015, so any setback from
  them is a rough estimate. A survey settles it.
- For an ordinary condo purchase this topic is left out (see editorial direction).

### 5. Zoning approvals: who to talk to first
- **User:** The local alderperson's support matters for a zoning change, and
  attorneys who already work in a ward are a sensible place to start.
- **User:** The aim is a starting point and some data, not a ranking of who is
  best. Use the ward tables; do not imply influence or a likely outcome.

### 6. Income
- **User:** Unit count drives the cash flow, so a wrong count makes the
  projection wrong. Name the record the count came from.
- **User:** Short-term rental occupancy and income should be shown, as
  accurately as possible.
- **User:** Inside Airbnb is the source for now; a better one can come later. Keep
  it on the newest release, with no figures from past years.
- **User:** take whatever rent a listing gives, for a rented house or mixed use too.
  Multifamily listings sometimes give the rent for every unit. When they
  do, compare those rents with RentCast in the Insight Report. RentCast may have
  nothing for a tenant who has renewed for years, because it reads advertised
  listings.
- The saved listing keeps `rentRoll` (unit, beds, baths, rent, current or
  projected, lease end) with the day it was read. Compare current rents only, by
  bedroom count, and say whether RentCast's figure is this building or nearby.
  Missing from RentCast is not evidence against a listed rent. Do not call a
  tenant long-term unless a record says so.
- Label them as estimates and give the method. Never treat closed calendar
  nights as booked nights. Show none where the City bars short-term rentals.

### 7. Taxes
- **User:** Reassessment timing matters. The next one is 2027; keep pointing to
  it until the full tax year 2027 bill is out, then point to 2030.
- Connect: reassessment timing, exemptions that may end with a sale, appeal
  history, and the asking price against assessed value.

### 8. Professionals who worked on the property
- **User:** This is key to the report and to how it is exported and printed. An
  inspector, an attorney or a broker rarely, if ever, hands over a list of who worked
  on a property.
- **User:** It is built from permits, zoning history and tax appeal history. Every
  trade with a public record of work on the property belongs in the list.
- **User:** At the least, the reader knows which contractor to call. A tax attorney
  who has been successful here is the one to call about the taxes.
- **User:** A warranty on work already done, such as a roof, might transfer to the
  buyer. **To verify** case by case: no public record shows a warranty, so write it
  as a question to ask the seller and the contractor, never as a fact.
- **User:** The Insight Report can prioritize which of these professionals it shows.
  The section keeps the full list.
- Connect: the latest work on each trade + the date and permit number + the planned
  project; appeal results on this property + the next reassessment.
- A permit that expired or was revoked does not show that the work was done.

## Open questions for the user

- Names: Property Report, Insight Report and Property Memo are proposed, not
  confirmed.
- Section headline idea (parked by the user): a rules-based headline with up to
  three points at the top of each section. The Insight Report could then be
  built from those. Return to it only when the user does.
- An estimated value range drawn from refinances: show it or not?
- Printed version: consultant-style memo. See `print-layout-direction.md`.

## 9. Building violation filings and the violations themselves
- **User:** a building violation lien in Ownership & Title should link to the matching violation, by date and type, in Permits & Violations.
- `shared/cityRecordMatch.ts` joins them. A recorded City order carries the hearing docket number (for example 19BT08245A), which the City's hearings file also carries. A hearing row and a violation are the same when the code digits and the date agree: "063014" in one file is "CN063014" in the other. In samples from three periods, 103 of 180 hearing cases led to at least one exact violation; most others have no such violation in the City's file.
- A Circuit Court lis pendens usually names no violation, and no public City file lists court cases by violation. The report then shows the City's last citation before the filing was recorded and says the filing does not name it. The Scofflaw List is the one City file with the court case number.
- For the Insight Report this gives a chain: citation, hearing, fine, recorded lien, later sale or loan.
- To verify on the live site: real recorded City orders. The Recorder could not be read from the test machine, so the docket number was tested with made-up filings against real City records.


## 10. Daytime economy before and after COVID
- **User:** "We kind of need a pre-COVID, post-COVID perspective on everything in life now, but especially this." Trends start at 2019 where the source goes back that far.
- `server/lodes.ts` keeps every year from 2019 for each Cook County tract, with all twenty of the Census Bureau's industries. Each year counts people employed at the start of April, so 2019 is before the pandemic, 2020 is its first weeks, and 2020 and 2021 are the low years for the county. A trend that starts in 2021 overstates growth.
- The counts are partly modeled for privacy. Small moves, and percentages on small counts, should not become findings.
- For the Insight Report: which industries grew or left the tract since 2019, set beside transit ridership, permits and sales over the same years.

## 11. The Insight Report comes first, the sections are the evidence
- **User:** the sequence should be: put in the address, answer a couple of questions, and the Insight Report develops. From there the reader can look at the details. "There's the one-pager. That's the whole reason why we have this tool. Right away, you get to know what's what, and then you can dive deeper afterwards."
- **User:** the sections are "really meant to just be supporting evidence". Today a reader goes through all of them and then has to create the Insight Report.
- **User:** the funnel questions are complicated and need a different approach. Review them with the Insight Report, after the section reviews.
- Not decided yet: which questions stay, and what shows while the sections are still loading.

## 12. Condos (open question)
- **User:** Development Potential may not be needed for a condo; someone buying a whole building is usually not looking up a unit.
- Proposed, not approved: hide it for a condo unit unless the person says they plan an addition or to combine units.

## 13. Feedback from people who tried the site
- **User:** "a lot of feedback I've gotten so far is that the site has too much data. It's overwhelming for people to consume. Maybe it's a little too busy." Keep it "easy, user-friendly, and take into consideration one's workflow."
- For the Insight Report: what a person sees first should depend on what they are trying to do. The evidence stays one step behind it and is not deleted.
- **User:** what each person sees first depends on what they are trying to do, "which means we have to revisit that funnel."
- For that review: keep only questions whose answers change what the reader sees.

## 14. Section order (for the funnel redesign)
- **User:** there are 26 sections now that Development Potential and Rental Market are separate. Go through every one first. Some may be consolidated later.
- **User:** the order should follow the funnel answers, and "regardless of whether to buy or rent, or residential or commercial, there's probably a sequence and order of things that should be true no matter what."
- Proposed, not approved: a fixed core for everyone (ownership and what is owed on it, taxes, parcel and building facts, open permits and violations, zoning). The funnel reorders only what comes after it: a renter sees rents, transit and crime sooner, a developer sees development potential and incentives sooner.
- **User (December 26, 2026):** reorder the 26 by who is looking and what the property is. "single-family condo... and two-flat or three-flat kind of gets the same order... especially if they're all owners. The two-flat and the three-flat could obviously become rental, which might move up". Work it out "for owner or investor, for residential, and the different levels of residential and commercial", with "a default one if the user doesn't decide to pick". Five orders proposed in chat the same day: home owner, residential investor, residential renter, business owner or tenant, commercial investor or landlord. Not approved yet.
- Proposed default with no answers: from the county property class. House, condo or 2 to 3 units: home owner order. 4 or more units: residential investor. Commercial or mixed use: commercial investor. Unknown: today's order.
- The order is saved with each report (`runs.section_layout`), so the funnel can set the starting order there and a person's own changes still win.

## 15. Someone looking up a property they already own (funnel idea, not decided)
- **User (December 2026):** "what if someone wants to look up an address that they already own too? Should we see that they're the existing owner or buyer/seller, something like that, in the funnel?" Noted for the funnel redesign; do not build it yet.
- Today the funnel cannot tell. Its roles include "Owner — Primary Residence" and "Owner / Operator", which could mean someone who owns it now or a buyer who plans to. The transaction choices are buying, leasing as a tenant, or leasing out space; there is no "I already own it" and no "I'm selling".
- It matters because some content assumes a purchase: the primary-residence planning scenario works from the asking price with 20% down, and incentives use the same role.
- Proposed, not approved: ask one question first, "What is your connection to this property?" (I own it / I'm thinking of buying it / I'm selling it / I'm renting or leasing it / I'm working on it for a client), and keep it separate from what they plan to do there.
- What could come first: an owner sees taxes, appeals and exemptions, open violations and permits, liens and what they could add; a buyer sees title, debt, violations and price evidence; a seller sees what a buyer will find.
- Their answer is a claim, not proof of ownership. Never change ownership facts from it or show anything private because of it.

## 16. Unit counts and building trends (from Nearby Construction)
- **User:** the home-count change on a permit is another way to check how many units a property has, next to the zoning certificate and the county record. It gives a before-and-after only when the wording states both; otherwise it is a net change.
- **User:** also use it for development trends: two-flats becoming single-family homes, multifamily versus single-family, large apartment complexes.
- Measured citywide by first permit, 2023 to 2026, canceled permits left out: new single-family 287, 332, 375, 367; new 2 to 4 homes 145, 172, 261, 366; new 20+ homes 39, 26, 35, 37; conversions to single-family 76, 115, 78, 73. So small multifamily caught up with single-family, and conversions are steady, not rising. State a trend per area from its own counts (`buildingByYear`), never from this paragraph.
- Later idea (**user:** "we don't need to know right away"): construction type. Of 1,925 permits for new 1 to 4 home buildings since 2023, 67% say basement, 69% give the construction type, 5% say no basement and 4% say slab. Report it only as "of permits that say".

## 17. Sale comps (for when Valuation resumes; not built)
- **User:** "I wonder if there's an easier way of pulling up sale comps or nearby sales."
- Why it falls short: `server/comparableSales.ts` asks the county for the newest 500 sales of a class in the whole county, then keeps the nearby ones. Class 211 had 8,072 such sales in 18 months, so most nearby sales are never seen. Building details and locations come from a file that ends in tax year 2019.
- Easier: find nearby PINs of the same class first (county `nj4t-kc8j`, has coordinates), then ask for sales of those PINs (`wvhk-k5uv`). Tested around 522 N Claremont: 1,843 parcels within ¾ mile, 115 sale rows since June 2025, 100 usable after leaving out 14 multi-parcel sales and repeats, against 9 today (an earlier 130 was a raw square-area count). Still needs current building size.

## 18. The neighborhood name people actually use

User (Dec 26, 2026): "maybe we should highlight the neighborhoods when it comes to our insight report, because my address is considered Ukrainian Village. I know everyone talks about it that way. We'll have to create some type of logic for that."

- The report header keeps City names only (design-pass-backlog.md, final neighborhood rule). This is for the Insight Report only.
- Test case: 522 N Claremont. City map says West Town; locals say Ukrainian Village.
- User's frame of reference, for checking the logic, not as rules to build in: Ukrainian Village = Grand to Augusta, Western to Ashland; north of Augusta starts Wicker Park / East Village; nothing north of Grand is United Center; west of Western and south of Chicago is Smith Park.
- Ideas, not approved: look for the name in evidence tied to the address or its block (the property's own listing, nearby listings, news stories, business names), and use it only when several separate sources agree. Word it as usage beside the official name, e.g. "Officially West Town; often called Ukrainian Village", and cite it. Say nothing when sources disagree. Listings can stretch a name to sell, so one listing is not enough. "Nearest name on the map" fails: it gives United Center here.

## 19. Older storefronts on residential zoning (built Dec 28, 2026: `shared/currentUse.ts`)

User (Dec 26, 2026): this is "additional general knowledge context" for the Insight Report "even if we're not directly calling this out in the report", because "we can back into that based off of the other data". A lapsed business license is "something that needs to be held in an insight report."

- The rule: a use the zoning no longer allows can stay if it was legal when it started, but it is lost after 18 months in a row of being discontinued (17-15-0304-A, current code). Zoning may allow a change to a similar use with Zoning Administrator approval.
- Confirmed word for word in the code current through September 29, 2026: failing to keep a valid business license counts as discontinued (17-15-0304-A.3); the right runs with the land, not the owner (17-15-0106); a business in an R district may expand only with a variation (17-15-0303-B.3); the owner carries the burden of proof (17-15-0104).
- User (Dec 28, 2026): "If we can confirm for ourselves that it is grandfathered in, we should do that. We shouldn't leave it up to the user." So the ruling in Zoning says Grandfathered In, Already Here or Not Settled, with the license dates as proof. Only a gap of 18 months or more leaves it open, and then it says what record would settle it.
- Exception (17-13-1003-Z): a nonconforming tavern in an R district. A new license for a new operator needs a Zoning Administrator adjustment and then City Council approval, so the right does not simply pass to a buyer. Any other use: it does.
- The project use starts as the current use from the City license. Clearing it by hand sticks.
- When it applies: R zoning, plus commercial space on the county record or a past business license, plus a use the district does not list. A use that is allowed there, was approved as a special use, or sits in a planned development is a different case. Check zoning history first: a rezoning can restart the question.
- How to back into it: City business licenses (`r5kz-chrr`) at the address and its other addresses. Take the latest expiration date across all licenses that need the space, not the newest row. Checked: 1935 W Thomas (Inner Town Pub) has a tavern license running from 2002 to Nov 2028; 1858 W Iowa (Nilda's Place) the same.
- Three outcomes: license current = use appears active; expired under 18 months = give the date the 18 months would end; expired 18 months or more = right at risk.
- Wording: "at risk, confirm with the City", never "lost". An expired license does not prove the space sat empty. Some uses need no City license, licenses can be filed under another address, and home businesses hold licenses too. No license found is "none found", not "vacant 18 months".
- Next step to offer: a zoning attorney, and the choice between a rezoning and a use the current zoning allows. Point to the professional record and ward attorney list as a directory, not a recommendation.
- Location context: user sees little sense in R zoning on a commercial corridor and expects a rezoning there to make more sense than one on a neighborhood corner such as 1935 W Thomas. State the nearby zoning and corridor as facts; never predict approval.
- The dates come from `lastLicensedDay()` in `shared/licenseHistory.ts` (Business License History, rebuilt Dec 26, 2026).

## Where our data falls short (user, December 28, 2026)

State where the data falls short, if it does, and only when no other source can make up for it. First try another source. If none has it, the report says plainly what is missing and why, once, next to the fact it affects. A failed lookup is "could not be checked", never "none found".

## Unit count check and title companies (December 28, 2026)

`shared/unitCheck.ts` compares the listing, County, sale filing and finished permits, then sends the buyer to the City's certificate of zoning compliance (3-33-045: sales of 1-5 units; not condos, co-ops or a new home's first buyer). It never says "illegal": no source we read states the legal number. The wording is "double-check", not a warning, and gives a measured rate where one exists instead of "often": in 2026 (through December 24), 387 of 2,022 comparable Chicago class 211 sales closed with a count that differed from the County's (187 more, 200 fewer). Nobody has measured listings against the County, so no rate is given there. Recount yearly (`MISMATCH`). Another 2,071 class 211 buildings sold in 2026 were filed as a "residence", a box with no unit count, so that box is shown but never treated as a mismatch, and an older count is not used once a newer filing lacks one.

`shared/titleCompany.ts` reads the title company from the State sale filing: named by the preparer (about 15% of 2025-26 Cook sales over $50,000), or recognized by a file-number pattern only one company uses (raises it to about a third). Company names only, never the preparer's name. When the newest filing names none, the section says so.

## 311 reports: water, sewers, rats and dumping (December 28, 2026)

`shared/serviceRequests.ts` and `server/serviceRequests.ts` count different addresses, never calls (one rat address had 36 requests in a year), within a quarter mile, on the block and under the property's own address. Canceled requests are left out. A neighbor's address is never shown. The comparison counts the same reports around about 10,000 homes spread across the city (`service_requests_by_home.json`, rebuilt every 14 days).

The user wants this for renters as well as buyers, so the wording fits both. The finding is a "double-check", written only for a report at the property itself, or when more neighbors reported basement water since 2019 than around 75% of Chicago homes; a slab home gets no neighborhood finding. Many people pump out a basement without calling (the user did), so a low count never reads as "does not flood". Basement reports bunch up: the biggest runs were July 2-13, 2023 and August 17-22, 2025. We say "days when these reports jumped citywide", not "storms", because no rainfall record has been matched to them.
- Building height: the County 2022 building map (`lotLayout.building.height`) is the highest point, chimneys included. The City measures to the middle of a sloped roof or the top floor ceiling under a flat one (17-17-0311-A). Development Potential shows it beside the district limit. Additions can go up, back or to the side; compare the two before saying a floor fits on top.
