export function hasVerifiedRecorderSearch(result: any): boolean {
  if (!result || result.searchFailed || result.overallStatus === "unknown") return false;
  return result.searchVerified === true
    || (Array.isArray(result.documents) && result.documents.some((doc: any) => !!doc.documentNumber));
}

// Legacy empty caches cannot distinguish a blocked page from a real empty result.
// Empty searches must be confirmed live; they never replace stored history.
export function hasUsableRecorderCache(cache: any): boolean {
  return !!cache?.scrapedAt && Array.isArray(cache.documentsJson) && cache.documentsJson.length > 0;
}

/** A failed name search is not a verified empty search. Preserve prior evidence
 * only for the same owner; never attach another owner's liens to a new owner.
 */
export function ownerSearchCacheUpdate(ownerName: string, cached: any, verifiedSearch: any) {
  const sameOwner = String(cached?.ownerName || "").trim().toUpperCase() === ownerName.trim().toUpperCase();
  const previousDate = sameOwner && cached?.ownerLienScrapedAt ? new Date(cached.ownerLienScrapedAt) : null;
  return {
    ownerName,
    ownerLiens: verifiedSearch?.ownerLiens ?? (sameOwner ? cached?.ownerLiensJson || [] : []),
    ownerLienScrapedAt: verifiedSearch?.scrapedAt
      ?? (previousDate && Number.isFinite(previousDate.getTime()) ? previousDate.toISOString() : null),
  };
}
