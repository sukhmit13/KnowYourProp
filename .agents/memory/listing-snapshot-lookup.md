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

## Header standard (user, Dec 26, 2026; fixes below not built)

User: "We really have to make sure that our listing status is accurate, 100% accurate, if it's going to be at the header."

Weak spots found by reading the code:
- `readStatusCheck` proves the cited page is about this address, not that the page is current. Search results can be old copies.
- `checkListingStatus` gives the model the last known status, and only a change gets the second check. A stale "active" that comes back "active" is accepted on one cheap answer.
- `reconcileListing` keeps "For sale" for up to 14 days after a search finds nothing.
- `applyStatusCheck` keeps the old price when the new check saw none, and stamps it with the new date.
- Shared report links never recheck (`useAutoListingCheck` is off there), so they can show an old status.

Proposed: the header shows a status only when it was checked within a day, was found again, two independent sources agree (web search plus RentCast sale listings), and no County deed is newer than the listing. Price only when that same check saw it. Show the date. Otherwise no box; the Active Listing section explains. Measure on addresses with known status before launch. Only a licensed MLS feed (MRED) can come close to certain.

