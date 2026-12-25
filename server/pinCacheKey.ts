/** The one key for a saved PIN search. A new version number makes every older answer be looked up again. */
export const pinCacheKey = (address: string) => "own_parcel_v4_" + address.toUpperCase().replace(/[^A-Z0-9]/g, "");
