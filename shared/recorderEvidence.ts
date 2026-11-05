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
