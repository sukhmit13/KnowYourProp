export const STREET_SUFFIXES: Record<string, string> = {
  ST: "ST", STREET: "ST", AVE: "AVE", AVENUE: "AVE", BLVD: "BLVD", BOULEVARD: "BLVD",
  RD: "RD", ROAD: "RD", DR: "DR", DRIVE: "DR", CT: "CT", COURT: "CT",
  PL: "PL", PLACE: "PL", LN: "LN", LANE: "LN", TER: "TER", TERRACE: "TER",
  PKWY: "PKWY", PARKWAY: "PKWY", HWY: "HWY", HIGHWAY: "HWY",
  CIR: "CIR", CIRCLE: "CIR", WAY: "WAY",
};
const STREET_SUFFIX_PATTERN = Object.keys(STREET_SUFFIXES).sort((a, b) => b.length - a.length).join("|");
const EXPLICIT_UNIT = /(?:\b(?:UNIT|APT|APARTMENT|STE|SUITE)\b\.?\s*(?:#\s*)?|#\s*)([A-Z0-9]+(?:-[A-Z0-9]+)*)(?=\s|,|;|$)/gi;
const BARE_UNIT = new RegExp(`\\b(?:${STREET_SUFFIX_PATTERN})\\.?\\s+([A-Z0-9]+(?:-[A-Z0-9]+)*)$`, "i");

// "10400 S Avenue L" and "East Circle Ave" are whole street names, not Unit L or Unit Ave.
const bareUnit = (street: string) => {
  if (/^\d+(?:-\d+)?\s+(?:(?:N|S|E|W|NORTH|SOUTH|EAST|WEST)\.?\s+)?AVENUE\s+[A-Z]$/i.test(street)) return null;
  const match = street.match(BARE_UNIT);
  return match && !STREET_SUFFIXES[match[1].toUpperCase()] ? match : null;
};

/** Unit identity is user input, not a geocoder inference. No partial/alias matches. */
export function addressUnit(address: string): string | null {
  const explicit = Array.from(address.matchAll(new RegExp(EXPLICIT_UNIT))).map(match => match[1].toUpperCase());
  // Conflicting designators must not silently pick the first unit.
  if (explicit.length) return new Set(explicit).size === 1 ? explicit[0] : null;
  const street = normalizeLocality(address).split(",")[0].trim();
  return bareUnit(street)?.[1].toUpperCase() || null;
}

export function withoutAddressUnit(address: string): string {
  const explicit = Array.from(address.matchAll(new RegExp(EXPLICIT_UNIT)));
  if (explicit.length) {
    return address.replace(new RegExp(EXPLICIT_UNIT), "").replace(/\s+,/g, ",")
      .replace(/,\s*,/g, ",").replace(/\s+/g, " ").trim();
  }
  const normalized = normalizeLocality(address);
  const comma = normalized.indexOf(",");
  const street = (comma < 0 ? normalized : normalized.slice(0, comma)).trim();
  const bare = bareUnit(street);
  return bare ? street.slice(0, street.length - bare[1].length).trim() + (comma < 0 ? "" : normalized.slice(comma)) : address.trim();
}

/** Some listing/geocoder addresses omit the separator before the city. */
function normalizeLocality(address: string): string {
  return address.replace(
    new RegExp(`(\\b(?:${STREET_SUFFIX_PATTERN})\\.?(?:\\s+[A-Z0-9]+(?:-[A-Z0-9]+)*)?)\\s+CHICAGO\\b(?:\\s*,\\s*|\\s+(?=IL\\b|ILLINOIS\\b|\\d{5}\\b)|$)`, "i"),
    "$1, Chicago, ",
  ).replace(/,\s*$/, "").trim();
}

export function propertyStreetAddress(address: string): string {
  return normalizeLocality(withoutAddressUnit(address)).split(",")[0].trim();
}

/** A query and its cache key must use the same direction/suffix normalization. */
export function normalizedStreetAddress(address: string): string {
  return propertyStreetAddress(address).toUpperCase().replace(/\./g, "")
    .replace(/\b(NORTH|SOUTH|EAST|WEST)\b/g, word => word[0])
    .replace(new RegExp(`\\b(${STREET_SUFFIX_PATTERN})$`), word => STREET_SUFFIXES[word])
    .replace(/\s+/g, " ").trim();
}

/** Match a building without conflating neighboring house numbers or streets. */
export function buildingAddressKey(address: string): string {
  return normalizedStreetAddress(address).replace(/[^A-Z0-9]/g, "");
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
