import { fetchListingSnapshot, type ListingSnapshot } from "./listingSnapshot";
import { applyStatusCheck, checkListingStatus } from "./listingStatus";
import { listingNeedsRecheck, newestListing, reconcileListing } from "../shared/marketStatus";
import { storage } from "./storage";

const inFlight = new Map<string, Promise<ListingSnapshot>>();

/**
 * Listings are public, so one lookup serves every report on the address until its
 * status is due again. The first lookup reads the whole listing; later ones only its
 * status and price. `force` is the owner's "Re-check now". People asking at the
 * same moment share one paid lookup.
 */
export function listingForAddress(address: string, force = false): Promise<ListingSnapshot> {
  const key = address.trim().toLowerCase();
  const running = inFlight.get(key);
  if (running) return running;
  const work = (async () => {
    const saved: ListingSnapshot | null = await storage.listingSnapshotsForAddress(address).then(newestListing)
      .catch((e) => { console.error("[LISTING SNAPSHOT] Saved lookup unavailable:", e); return null; });
    if (saved && !force && !listingNeedsRecheck(saved)) return saved;
    if (!saved) return fetchListingSnapshot(address);
    const onMarket = (status: string) => status === "active" || status === "pending";
    const check = await checkListingStatus(address, saved);
    // Newly on the market: a new listing, so its price, remarks and claims are all new.
    if (onMarket(check.status) && !onMarket(saved.status)) return fetchListingSnapshot(address);
    if (check.status === "not_found") return reconcileListing(saved, { ...saved, ...check });
    return applyStatusCheck(saved, check);
  })().finally(() => { inFlight.delete(key); });
  inFlight.set(key, work);
  return work;
}
