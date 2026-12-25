/**
 * True when a looked-up address is not in Chicago. The map lookup answers "Unknown Community
 * Area" for a point outside every Chicago community area, which must not count as a match.
 * An address on a boundary street can fall just outside the map, so its city name also counts;
 * "Chicago Heights" and "West Chicago" are other towns.
 */
export function isOutsideChicago(communityArea: string | null | undefined, formattedAddress: string | null | undefined): boolean {
  if (communityArea && communityArea !== "Unknown Community Area" && communityArea !== "Data not configured") return false;
  return !/,\s*chicago\s*(,|$)/i.test(formattedAddress ?? "");
}

/** Saved lookups can be stored without a city, so only one that names another place is refused. */
export function savedLookupIsOutsideChicago(communityArea: string | null | undefined, address: string): boolean {
  return communityArea === "Unknown Community Area" && /,[^,]+,\s*IL\b/i.test(address) && isOutsideChicago(communityArea, address);
}
