import { fetchListingSnapshot, unverifiedListing, type ListingSnapshot } from "./listingSnapshot";
import { pageAddress } from "./listingAddress";
import { applyStatusCheck, checkListingStatus, detailsAreOld, fetchListingStatus, CONFIRM_MODEL } from "./listingStatus";
import { listingNeedsRecheck, needsSecondSource, newestListing, reconcileListing } from "../shared/marketStatus";
import { keepListedRents } from "../shared/listedRents";
import { isOtherListing, stillForSale, withMissingFacts, withPage, withSecondSource } from "./listingSecondSource";
import { storage } from "./storage";

const inFlight = new Map<string, Promise<ListingSnapshot>>();

/**
 * Listings are public, so one lookup serves every report on the address until its
 * status is due again. The first lookup reads the whole listing; later ones only its
 * status and price, and the details again once they are a month old. `force` is the owner's "Re-check now". People asking at the
 * same moment share one paid lookup.
 */
export function listingForAddress(address: string, force = false): Promise<ListingSnapshot> {
  const key = address.trim().toLowerCase();
  const running = inFlight.get(key);
  if (running) return running;
  const work = lookUp(address, force).finally(() => { inFlight.delete(key); });
  inFlight.set(key, work);
  return work;
}

async function lookUp(address: string, force: boolean): Promise<ListingSnapshot> {
  const saved: ListingSnapshot | null = await storage.listingSnapshotsForAddress(address)
    // An answer saved before pages were checked may be a neighbor's: its own link gives that away.
    .then((all) => newestListing(all.filter((one: any) => !one?.sourceUrl || pageAddress(one.sourceUrl, address) !== "other")))
    .catch((e) => { console.error("[LISTING SNAPSHOT] Saved lookup unavailable:", e); return null; });
  if (saved && !force && !listingNeedsRecheck(saved)) return needsSecondSource(saved) ? checkedTwice(address, saved) : saved;
  if (saved?.onlySecondSource && !hasDetails(saved)) {
    // Only the second source had it: that is asked first, and one search follows with what it knows.
    const again = await checkedTwice(address, saved);
    return again.status === "active" ? again : checkedTwice(address, await searched(address, again));
  }
  return checkedTwice(address, await searched(address, saved));
}

/** A listing page was read. RentCast's few facts are not that. */
const hasDetails = (listing: ListingSnapshot) => !!listing.sourceUrl && (!!listing.remarksSummary || listing.keyFacts.length > 0);

/** When only the second source sees it for sale, the web is searched once more, now knowing there is a listing to find. */
async function checkedTwice(address: string, found: ListingSnapshot): Promise<ListingSnapshot> {
  const asked = await withSecondSource(address, found);
  // The web found an older listing of this address, such as the lot before the house: today's is looked for instead.
  const listing = isOtherListing(asked) ? stillForSale(unverifiedListing(null), asked.secondSource!) : asked;
  if (!listing.onlySecondSource) return withMissingFacts(listing);
  console.warn("[LISTING SNAPSHOT] The search found no current listing, but RentCast has one; searching again");
  const failed = (e: unknown) => { console.error("[LISTING SNAPSHOT] Second search failed:", e); return null; };
  if (hasDetails(listing)) {
    const check = await fetchListingStatus(address, listing, CONFIRM_MODEL).catch(failed);
    const agreed = check && applyStatusCheck(listing, check);
    return withMissingFacts(agreed?.status === "active" ? { ...agreed, wasOnMarket: true, secondSource: listing.secondSource } : listing);
  }
  return withMissingFacts(withPage(listing, await fetchListingSnapshot(address, listing).catch(failed)));
}

const listedLately = (saved: ListingSnapshot, now = Date.now()) =>
  hasDetails(saved) && !saved.soldDate && now - Date.parse(saved.listedDate ?? "") < 365 * 24 * 60 * 60 * 1000;

async function searched(address: string, saved: ListingSnapshot | null): Promise<ListingSnapshot> {
  if (!saved) return fetchListingSnapshot(address);
  const onMarket = (status: string) => status === "active" || status === "pending";
  const check = await checkListingStatus(address, saved);
  // Newly on the market: a new listing, so its price, remarks and claims are all new.
  if (onMarket(check.status) && !onMarket(saved.status)) {
    // If the full reading cannot find it, two checks still did, and what was read before stands.
    const read = await fetchListingSnapshot(address, saved).catch((e) => { console.error("[LISTING SNAPSHOT] New listing not read:", e); return null; });
    return read && onMarket(read.status) ? read : applyStatusCheck(saved, check);
  }
  if (check.status === "not_found" && listedLately(saved)) {
    // A short check that finds nothing is weak evidence against a listing read within the year: look properly before saying so.
    const read = await fetchListingSnapshot(address, saved).catch((e) => { console.error("[LISTING SNAPSHOT] Full look failed:", e); return null; });
    if (read && onMarket(read.status)) return { ...keepListedRents(saved, read), wasOnMarket: true };
  }
  if (check.status === "not_found") return reconcileListing(saved, { ...saved, ...check, ...(onMarket(saved.status) ? { wasOnMarket: true } : {}) });
  const next = applyStatusCheck(saved, check);
  if (!onMarket(next.status) || !detailsAreOld(saved)) return next;
  // Still listed a month later: read the remarks, dues and rents again. If that fails, today's status still stands.
  const fresh = await fetchListingSnapshot(address, saved).catch((e) => { console.error("[LISTING SNAPSHOT] Details not read again:", e); return null; });
  return fresh && onMarket(fresh.status) ? { ...keepListedRents(saved, fresh), wasOnMarket: true } : next;
}
