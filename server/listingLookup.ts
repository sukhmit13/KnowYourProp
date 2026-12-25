import { fetchListingSnapshot, type ListingSnapshot } from "./listingSnapshot";
import { storage } from "./storage";

/** Listings are public: anyone's lookup of an address from the past week serves everyone. */
const SHARED_MS = 7 * 24 * 60 * 60 * 1000;
const inFlight = new Map<string, Promise<ListingSnapshot>>();

/** `force` is the owner's "Re-check now". People asking at the same moment share one paid lookup. */
export function listingForAddress(address: string, runId: number, force = false): Promise<ListingSnapshot> {
  const key = address.trim().toLowerCase();
  const running = inFlight.get(key);
  if (running) return running;
  const work = (async () => {
    if (!force) {
      const saved = await storage.findRecentListingSnapshotForAddress(address, runId, SHARED_MS)
        .catch((e) => { console.error("[LISTING SNAPSHOT] Saved lookup unavailable:", e); return null; });
      if (saved) return saved as ListingSnapshot;
    }
    return fetchListingSnapshot(address);
  })().finally(() => { inFlight.delete(key); });
  inFlight.set(key, work);
  return work;
}
