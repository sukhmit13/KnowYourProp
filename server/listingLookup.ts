import { fetchListingSnapshot, type ListingSnapshot } from "./listingSnapshot";
import { listingNeedsRecheck, newestListing, reconcileListing } from "../shared/marketStatus";
import { storage } from "./storage";

const inFlight = new Map<string, Promise<ListingSnapshot>>();

/**
 * Listings are public, so one lookup serves every report on the address until its
 * status is due again. `force` is the owner's "Re-check now". People asking at the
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
    return reconcileListing(saved, await fetchListingSnapshot(address));
  })().finally(() => { inFlight.delete(key); });
  inFlight.set(key, work);
  return work;
}
