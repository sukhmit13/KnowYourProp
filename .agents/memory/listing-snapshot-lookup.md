---
name: Listing snapshot lookup
description: Active-listing AI web-search pitfalls — stale MLS aggregator trap, Redfin access blocks, prompt rules that fixed false "delisted".
---

The Active Listing feature is an Anthropic web-search call (no deterministic scraper decides status).

**Stale MLS trap:** aggregators (realty.com, compass, atproperties, xome) republish old MLS records forever and sometimes label them "for sale". A property re-listed under a NEW MLS number can be reported "Sold 2017" because the old page is fetchable and the new Redfin/Zillow page is not. Fix (Aug 2026, in the prompt): require site-limited searches (redfin/zillow/loopnet/crexi), treat the HIGHEST MLS number as current, never mix price/date fields across listings, never call a >18-month-old page "active" without current confirmation, and accept listing-site search-result metadata as sufficient evidence of "active" (those sites block fetches).

**Why:** false "Delisted" on genuinely active listings (user-reported, reproduced); first prompt fix overcorrected and stamped a stale 2017 page "Active" until the MLS-recency rules were added.

**Access facts:** Redfin (pages + stingray API) 403s datacenter IPs AND the residential proxy (bot challenge). The LOOPNET_PROXY_URL secret is host:port:user:pass format (nonstandard — must reformat before use).

**How to apply:** treat listing-site search metadata as the only reliable status evidence for fetch-blocked sites; a newer MLS number alone is recency evidence, never status evidence. Test prompt changes multiple times — output varies run to run.

## Initial listing checks

Start an initial listing lookup automatically for an authenticated owner opening an unlocked report with no saved snapshot. Read the saved result first; reuse existing results, including “not found,” and leave forced refresh explicit.

**Why:** the user reported that Active Listing required a manual button click. Listing searches are paid AI calls, so restoring automatic initial checks must not regenerate saved snapshots or create retry loops.

**How to apply:** wait for authentication and a successful saved-snapshot read, attempt once per report, preserve manual retry after failure, and bind late results to the report that started the request.

## What an answer must rest on (December 2026)

- Both the full lookup and the status check keep an answer only when its page came back in that same search and its link or title names this house (`server/listingAddress.ts`). Otherwise nothing is repeated; a page naming no address is offered as a link (`unverifiedUrl`).
- The prompt used to say "prefer active" when the status could not be confirmed. That made false "For sale" answers. It now says "not_found".
- Known gap: a corner building listed under its other street reads as another address.
- Details (remarks, dues, rents) are read again every 30 days while on the market. Days on market count from the listing date.
- Never call a listing "wrong" or a seller's disclosure "cleared". Listings quote earlier tax years, the county estimates lot sizes, and a sale before the listing cannot clear what the seller discloses now.
- Redfin refuses automated reads, so pasted Redfin links are no longer scraped; details saved by older reports still show with their date.
- No listing photos: they belong to the photographer or MLS. Link to the listing.

## Header standard (user, Dec 26, 2026; built, accuracy test not run yet)

User: "We really have to make sure that our listing status is accurate, 100% accurate, if it's going to be at the header."

Weak spots found by reading the code, as they were before:
- `readStatusCheck` proves the cited page is about this address, not that the page is current. Search results can be old copies.
- `checkListingStatus` gives the model the last known status, and only a change gets the second check. A stale "active" that comes back "active" is accepted on one cheap answer.
- `reconcileListing` keeps "For sale" for up to 14 days after a search finds nothing.
- `applyStatusCheck` keeps the old price when the new check saw none, and stamps it with the new date.
- Shared report links never recheck (`useAutoListingCheck` is off there), so they can show an old status.

Built: `headerListing(listing, countySales)` in `shared/marketStatus.ts` is the one rule for the top of a report. It returns what to show, or why nothing is shown; Active Listing prints the reason.
- For sale / for lease: checked within a day, found by that check, RentCast (`server/listingSecondSource.ts`) has the same address and unit active and saw it within two days, and no County deed since it was listed. For sale also needs the County to have answered.
- Price: only when that day's check saw it and both sources give the same one. `priceSeenAt` keeps the day an older price was seen.
- Under contract is never shown: RentCast has only Active and Inactive, so nothing backs it up.
- Sold: only with the County's deed, and without the listing site's price.
- RentCast is asked about once a day per listed address, alone again after 10 minutes if it failed. No answer is never read as off market.
- Since Dec 28, 2026 it is also asked when the search says "not listed" (about once a week per address). Before, nobody checked a "no", and it stood for seven days: the user found a home for sale that the report called not listed. If RentCast saw it for sale within two days, the web is searched once more. Both agree: a normal listing. Only RentCast: Active Listing says "Reported for sale" and why (`onlySecondSource`); the top of the report stays silent. A sale the page dates after the listing stands.
- `fetchSaleHistory` returns [] when the County has no sale and null when it did not answer.

What RentCast says about its listings (developers.rentcast.io, Dec 2026): public sources, not directly from the MLS; each listing updated at least daily; new ones in 12 to 24 hours; homes, apartments and land, not stores, offices or industrial. So storefront sales never reach the header today.

Limit: a home that went under contract or closed hours ago can still read "For sale" until both sources catch up. Only a licensed MRED feed closes that.

Accuracy test: `scripts/listing_status_test.ts`, about 20 addresses with the status a person confirmed in the MLS. One wrong header means the status stays out of the header until fixed. It also scores the web search and RentCast each on its own, to decide whether RentCast should lead.

"Check Live Status" (user, Dec 26, 2026: "add the live link to the active listing, no matter what"): a Google search for the address at the top of Active Listing in every state, shared reports and failed lookups included. A person can open the live Redfin page; the site cannot.

Hidden addresses (Dec 28, 2026): an agent can hide the street address, and Redfin then calls the page "Undisclosed-address". No page names the house, so the check answered "not listed", and RentCast may have nothing under the address. `listingNumbers` keeps the MLS number and the site's own home number from the listing already read, both checks search the MLS number, and `citedPage` accepts a page that names no house but carries one of them. A home whose listing was hidden from the start, with no earlier reading, still cannot be found.

RentCast's MLS number (Dec 28, 2026): the first live catch was a home RentCast had and the web search missed. RentCast's sale listing carries the MLS number, size, beds, baths and days on market, so the second web search looks for that number, and the section shows those facts, credited to RentCast, when no page could be read. Never keep its agent or office fields.
RentCast's size, lot and year may themselves come from public records, so they are shown as facts and never "checked against the County": a match would prove nothing. It has no description and no tax amount; those come only from the listing page.
A fix to the check must also reach answers already saved, or the report keeps showing the old one until its days run out: `listingNeedsRecheck` and `needsSecondSource` say which saved answers are looked up again when the report opens.

Why a new house's page was missed (Dec 28, 2026): searching the address brought up only the vacant lot's old listing, repeated on many sites. The address with "new construction", the bedrooms and the price brought up the house. `currentListingHint` now gives the second search those facts, and `withPage` checks that the page is that listing. A page at an older price gives the description only; it is not a second source agreeing.

Opening pages (Dec 28, 2026): the prompt always said to open and read the listing page, but the model was given only a search tool, so it answered from search previews. `server/listingPages.ts` now lets it open brokerage pages. Sites that refuse automated reads are listed there and are never opened. When a short status check finds nothing for a listing read within the year, the full search runs before the report says "not listed".

## Days on market need something to compare with

Days on market mean nothing alone (the owner's rule). `shared/timeForSale.ts` gives the middle number of days that homes of the same kind, for sale in the same ZIP, have been listed. It comes from the sales half of the RentCast ZIP answer the site already pays for (`/api/rentcast`, kept 30 days). It counts homes RentCast has as active listings, so it is time listed so far, not time to sell. Fewer than five homes gives no figure. RentCast's *rental* days listed is a different number: never use it for a sale.

## Rental ads (December 29, 2026)

- The listing lookup above is written for sales. Rentals: RentCast is the source for rents and dates. `server/rentalAds.ts` (`/api/rental-ads/:id`) reads Zillow and Realtor.com through Apify, only for what RentCast lacks (parking, laundry, pets, utilities, lease) and to check its price. No AI. About a third of a cent per address, kept 1 day (7 when nothing matched).
- Only accounts in `OWNER_TOOLS_EMAILS` or `ADMIN_EMAILS` see it, never a shared link or the PDF, until a lawyer clears showing these facts in a paid report. `RENTAL_ADS=on` opens it to everyone. Until then it is also kept out of the saved report record and the AI inputs, because their text reaches shared links; put it back in both when it opens. The owner chose to test first, then ask. LoopNet goes in the same conversation.
- Why these two: tried on four houses and four apartments. This Zillow scraper found 4 and 2, Realtor.com 4 and 1, a second Zillow scraper 4 and 1, Apartments.com none. An earlier AI web search never brought up the rental sites' own pages and cost $0.11.
- Traps seen live: both sites send a neighboring unit when they lack the right one; Zillow's price field holds its own value estimate once an ad is down; its pets box said yes beside an ad saying "Pets: No"; `furnished: false` appears on every home, so it is a blank; Realtor.com can write St for Ave, and that row is turned away.
- RentCast returns only active listings unless `status=Inactive` is asked for (its default is Active). Until December 29, 2026 the address history left the status out, so every past rental was missed. `rentalsOnAndOff` in `server/rentcast.ts` asks for both: two requests per address instead of one.
- Monthly and move-in costs (`monthlyCost`, `moveInCost`) add only amounts the ad states, and leave out what depends on the renter, such as pets. `RENT_LIMIT` in `shared/rentByType.ts` is the one sentence on asking rents and unsigned leases; use it wherever listed rents show.
- RentCast can lack the newest ad (seen live: another site had one from last month, RentCast's newest was two years old). `newerAd` points it out and makes it the last listed rent. RentCast rows with no listed date are never called rented.
- "Likely rented" (`rentalState` in `shared/rentalAds.ts`): the ad was up at least 7 days (an owner can pull one after a day or two), came down, 30 days passed before RentCast was asked, no new ad and no sale. No public record says a home was rented. Thirty days is our starting point, not a rule from anyone.
- `npx tsx scripts/rental_ad_test.ts "<address>" "<address>"` prints what a report would show, beside RentCast.
