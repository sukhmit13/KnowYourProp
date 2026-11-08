/** Unit identity is user input, not a geocoder inference. */
export function addressUnit(address: string): string | null {
  const match = address.match(/(?:\b(?:UNIT|APT|APARTMENT|STE|SUITE)\b\.?\s*|#\s*)([A-Z0-9][A-Z0-9-]*)(?=\s|,|;|$)/i);
  return match ? match[1].toUpperCase() : null;
}

export function withoutAddressUnit(address: string): string {
  return address.replace(/(?:\s*,?\s*\b(?:UNIT|APT|APARTMENT|STE|SUITE)\b\.?\s*|\s*#\s*)[A-Z0-9][A-Z0-9-]*(?=\s|,|;|$)/gi, "").trim();
}

/** Some listing/geocoder addresses omit the separator before the city. */
function normalizeLocality(address: string): string {
  return address.replace(
    /(\b(?:ST|STREET|AVE|AVENUE|BLVD|BOULEVARD|RD|ROAD|DR|DRIVE|CT|COURT|PL|PLACE|LN|LANE|TER|TERRACE|PKWY|PARKWAY)\.?)\s+CHICAGO\b(?:\s*,\s*|\s+|$)/i,
    "$1, Chicago, ",
  ).replace(/,\s*$/, "").trim();
}

export function propertyStreetAddress(address: string): string {
  return normalizeLocality(withoutAddressUnit(address)).split(",")[0].trim();
}

/** Match a building without conflating neighboring house numbers or streets. */
export function buildingAddressKey(address: string): string {
  return propertyStreetAddress(address).toUpperCase()
    .replace(/\b(NORTH|SOUTH|EAST|WEST)\b/g, word => word[0])
    .replace(/\b(STREET|AVENUE|BOULEVARD|ROAD|DRIVE|COURT|PLACE|LANE|TERRACE|PARKWAY)\b/g, word => ({
      STREET: "ST", AVENUE: "AVE", BOULEVARD: "BLVD", ROAD: "RD", DRIVE: "DR",
      COURT: "CT", PLACE: "PL", LANE: "LN", TERRACE: "TER", PARKWAY: "PKWY",
    }[word]!))
    .replace(/[^A-Z0-9]/g, "");
}

export function withAddressUnit(address: string, unit: string): string {
  const base = normalizeLocality(withoutAddressUnit(address));
  return base.includes(",") ? base.replace(",", ` Unit ${unit},`) : `${base} Unit ${unit}`;
}

/** Carry an explicitly typed unit through geocoding or same-building suggestions. */
export function preserveAddressUnit(resolvedAddress: string, enteredAddress: string): string {
  const unit = addressUnit(enteredAddress);
  if (!unit || buildingAddressKey(resolvedAddress) !== buildingAddressKey(enteredAddress)) return resolvedAddress;
  return withAddressUnit(resolvedAddress, unit);
}

/** Recover explicit listing identity, never a guessed relationship between unit labels. */
export function addressFromRedfinUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (!/(^|\.)redfin\.com$/i.test(url.hostname)) return null;
    const match = decodeURIComponent(url.pathname).match(/^\/([A-Z]{2})\/([^/]+)\/([^/]+?)(?:\/unit-([^/]+))?\/home(?:\/|$)/i);
    if (!match) return null;
    const zip = match[3].match(/-(\d{5})$/)?.[1];
    const street = match[3].replace(/-\d{5}$/, "").replace(/-/g, " ");
    const base = `${street}, ${match[2].replace(/-/g, " ")}, ${match[1]}${zip ? " " + zip : ""}`;
    return match[4] ? withAddressUnit(base, match[4].toUpperCase()) : base;
  } catch { return null; }
}

export function savedReportAddress(address: string, sourceListingUrl?: string | null): string {
  if (addressUnit(address) || !sourceListingUrl) return address;
  const listingAddress = addressFromRedfinUrl(sourceListingUrl);
  if (!listingAddress || !addressUnit(listingAddress)
    || buildingAddressKey(listingAddress) !== buildingAddressKey(address)) return address;
  return withAddressUnit(address, addressUnit(listingAddress)!);
}
