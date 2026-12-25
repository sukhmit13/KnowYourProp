// Turns a pasted listing link into a street address. Nothing here guesses: a link that
// does not name its city, or leaves out N/S/E/W where that matters, is handed back to
// the user to confirm rather than being assumed.
import { addressFromRedfinUrl, addressUnit, buildingAddressKey, withoutAddressUnit } from "../shared/addressUnit";

export interface ListingAddress {
  /** House number, street and any unit. */
  street: string;
  city: string | null;
  state: string | null;
  zip: string | null;
}

export interface ListingPropertyDetails {
  buildingSqFt?: number;
  landSqFt?: number;
  stories?: number;
}

const STATES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT",
  delaware: "DE", florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA",
  kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI",
  minnesota: "MN", mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV",
  "new-hampshire": "NH", "new-jersey": "NJ", "new-mexico": "NM", "new-york": "NY", "north-carolina": "NC",
  "north-dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR", pennsylvania: "PA", "rhode-island": "RI",
  "south-carolina": "SC", "south-dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT",
  virginia: "VA", washington: "WA", "west-virginia": "WV", wisconsin: "WI", wyoming: "WY",
};
const STATE_CODES = [...Object.values(STATES), "DC"].join("|");
const SUFFIX = /^(st|street|ave|avenue|blvd|boulevard|rd|road|dr|drive|ct|court|pl|place|ln|lane|ter|terrace|pkwy|parkway|hwy|highway|cir|circle|way)$/i;
const DIRECTION = /^(n|s|e|w|north|south|east|west)\.?$/i;
// "West Chicago" and "North Chicago" are separate towns, with their own ZIP codes.
const WEST_CHICAGO_ZIPS = ["60185", "60186"];
const NORTH_CHICAGO_ZIPS = ["60064", "60086", "60088"];

const words = (slug: string) => slug.split(/[-\s]+/).filter(Boolean);

function tidy(tokens: string[]): string {
  // "2821-2823 N Milwaukee": a range is filed under its first number.
  if (tokens.length > 3 && /^\d+$/.test(tokens[0]) && /^\d+$/.test(tokens[1])
    && tokens[0].length === tokens[1].length && Number(tokens[1]) > Number(tokens[0])
    && Number(tokens[1]) - Number(tokens[0]) <= 100) tokens = [tokens[0], ...tokens.slice(2)];
  return tokens.map((word, i) => {
    if (/^[nsew]$/i.test(word) || /^(unit|apt|ste|suite|#)$/i.test(tokens[i - 1] ?? "")) return word.toUpperCase();
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }).join(" ");
}

const looksLikeStreet = (tokens: string[]) => tokens.length >= 2 && /^\d+[a-z]?$/i.test(tokens[0]) && tokens.slice(1).some(t => /[a-z]/i.test(t));

/** Split "800 Main St Evanston" into street and city. */
function splitCity(tokens: string[], zip: string | null): { street: string[]; city: string | null } {
  if (/^chicago$/i.test(tokens[tokens.length - 1])) {
    const before = tokens[tokens.length - 2] ?? "";
    const afterSuffix = SUFFIX.test(tokens[tokens.length - 3] ?? "");
    const suburb = (/^west$/i.test(before) && (zip ? WEST_CHICAGO_ZIPS.includes(zip) : afterSuffix))
      || (/^north$/i.test(before) && (zip ? NORTH_CHICAGO_ZIPS.includes(zip) : afterSuffix));
    return suburb
      ? { street: tokens.slice(0, -2), city: `${before.charAt(0).toUpperCase()}${before.slice(1).toLowerCase()} Chicago` }
      : { street: tokens.slice(0, -1), city: "Chicago" };
  }
  const end = tokens.findIndex((t, i) => i >= 2 && SUFFIX.test(t) && !SUFFIX.test(tokens[i + 1] ?? ""));
  return end > 0 && end < tokens.length - 1
    ? { street: tokens.slice(0, end + 1), city: tidy(tokens.slice(end + 1)) }
    : { street: tokens, city: null };
}

export function addressFromListingLink(url: URL): ListingAddress | null {
  let path: string;
  try { path = decodeURIComponent(url.pathname); } catch { return null; }

  const redfin = addressFromRedfinUrl(url.href);
  if (redfin) {
    const m = redfin.match(/^(.*), ([^,]+), ([A-Z]{2})(?: (\d{5}))?$/i);
    return m && /^\d/.test(m[1]) ? { street: tidy(m[1].split(/\s+/)), city: tidy(m[2].split(/\s+/)), state: m[3].toUpperCase(), zip: m[4] ?? null } : null;
  }

  const segments = path.split("/").filter(Boolean);
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    // realtor.com: 2418-N-Milwaukee-Ave_Chicago_IL_60647_M12345
    const parts = segment.match(/^(\d[^_]*)_([^_]+)_([A-Z]{2})(?:_(\d{5}))?(?:_|$)/i);
    if (parts && looksLikeStreet(words(parts[1]))) {
      return { street: tidy(words(parts[1])), city: tidy(words(parts[2])), state: parts[3].toUpperCase(), zip: parts[4] ?? null };
    }

    // Zillow, LoopNet, Compass, Trulia, Crexi records: 2418-N-Milwaukee-Ave-Chicago-IL-60647
    const tail = segment.match(/^(\d.*)-(IL)(?:-(\d{5}))?(?:-.*)?$/i)
      ?? segment.match(new RegExp(`^(\\d.*)-(${STATE_CODES})(?:-(\\d{5}))?$`, "i"));
    if (tail && looksLikeStreet(words(tail[1]))) {
      const zip = tail[3] ?? null;
      const { street, city } = splitCity(words(tail[1]), zip);
      if (!looksLikeStreet(street)) return null;
      return { street: tidy(street), city, state: tail[2].toUpperCase(), zip };
    }

    // Crexi: /properties/2080151/illinois-2252-n-milwaukee-avenue (no city)
    const crexi = segment.match(/^([a-z]+(?:-[a-z]+)?)-(\d.*)$/i);
    const crexiState = crexi && STATES[crexi[1].toLowerCase()];
    if (crexi && crexiState && looksLikeStreet(words(crexi[2]))) {
      return { street: tidy(words(crexi[2])), city: null, state: crexiState, zip: null };
    }

    // Coldwell Banker and others: /il/chicago/2418-n-milwaukee-ave/
    const state = segments[i - 2];
    if (i >= 2 && new RegExp(`^(${STATE_CODES})$`, "i").test(state) && looksLikeStreet(words(segment)) && !/^\d/.test(segments[i - 1])) {
      return { street: tidy(words(segment)), city: tidy(words(segments[i - 1])), state: state.toUpperCase(), zip: null };
    }
  }
  return null;
}

export function formatListingAddress(a: ListingAddress): string {
  return `${a.street}${a.city ? `, ${a.city}` : ""}, ${a.state ?? "IL"}${a.zip ? ` ${a.zip}` : ""}`;
}

export const isChicago = (a: ListingAddress) => /^chicago$/i.test(a.city ?? "") && a.state === "IL";
export const hasDirection = (street: string) => DIRECTION.test(street.split(/\s+/)[1] ?? "");

// ---- The listing page ------------------------------------------------------

const NOT_A_PROPERTY = /Agent|Organization|Business|Broker|Person|WebSite|Corporation|Office/i;
// Whoever is selling, and other listings shown on the page, are not this property.
const SKIP_KEYS = /seller|agent|broker|provider|offeredBy|author|publisher|creator|similar|related|isRelatedTo|itemListElement|review|parentOrganization|worksFor/i;

function propertyNodes(node: any, depth = 0): any[] {
  if (!node || typeof node !== "object" || depth > 8) return [];
  if (Array.isArray(node)) return node.flatMap(n => propertyNodes(n, depth + 1));
  if (NOT_A_PROPERTY.test([node["@type"]].flat().join(" "))) return [];
  const found = typeof node.address?.streetAddress === "string" && /^\d/.test(node.address.streetAddress.trim()) ? [node] : [];
  for (const [key, value] of Object.entries(node)) {
    if (key !== "address" && !SKIP_KEYS.test(key)) found.push(...propertyNodes(value, depth + 1));
  }
  return found;
}

function nodesOnPage(html: string): any[] {
  return Array.from(html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)).flatMap(match => {
    try { return propertyNodes(JSON.parse(match[1])); } catch { return []; }
  });
}

function nodeAddress(node: any): ListingAddress {
  const text = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
  const region = text(node.address.addressRegion);
  return {
    street: node.address.streetAddress.trim().replace(/\s+/g, " "),
    city: text(node.address.addressLocality),
    state: region ? STATES[region.toLowerCase().replace(/\s+/g, "-")] ?? region.toUpperCase() : null,
    zip: text(node.address.postalCode)?.slice(0, 5) ?? null,
  };
}

/** The one property the page is about, or null when it names none or several. */
export function addressFromListingPage(html: string): ListingAddress | null {
  const addresses = nodesOnPage(html).map(nodeAddress).filter(a => a.city && a.state);
  const distinct = new Set(addresses.map(a => `${buildingAddressKey(a.street)}|${addressUnit(a.street) ?? ""}|${a.city!.toLowerCase()}`));
  if (distinct.size === 1) return addresses[0];
  if (distinct.size > 1) return null;
  const title = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ?? "";
  const named = title.match(/^\s*(\d+[^,|]*[a-z][^,|]*),\s*([a-z .'-]+),\s*([A-Z]{2})\b(?:\s+(\d{5}))?/i);
  return named ? { street: named[1].trim(), city: named[2].trim(), state: named[3].toUpperCase(), zip: named[4] ?? null } : null;
}

/** A size counts only when the listing states its unit of measure. */
function squareFeet(value: any): number | null {
  const amount = typeof value === "string" ? value : value?.value;
  const unit = typeof value === "string" ? value : `${value?.unitCode ?? ""} ${value?.unitText ?? ""}`;
  const text = String(amount ?? "").replace(/,/g, "").trim();
  // One number only: "1,200 - 2,400 sq ft" is a range, not a size.
  const numbers = text.match(/\d+(?:\.\d+)?/g);
  if (numbers?.length !== 1) return null;
  const n = Number(numbers[0]);
  const size = /\bFTK\b|sq\.?\s*ft|sqft|square\s*f(?:ee|oo)t/i.test(unit) ? n : /\bACR\b|\bacres?\b/i.test(unit) ? n * 43_560 : NaN;
  return size > 100 && size < 100_000_000 ? Math.round(size) : null;
}

/** Sizes the page labels as belonging to this exact building. Never read from loose page text. */
export function detailsFromListingPage(html: string, address: ListingAddress): ListingPropertyDetails {
  // A condo's floor area is the unit's, not the building's.
  if (addressUnit(address.street)) return {};
  const key = buildingAddressKey(address.street);
  const nodes = nodesOnPage(html).filter(node => {
    const found = nodeAddress(node);
    return !addressUnit(found.street) && buildingAddressKey(found.street) === key
      && (!found.zip || !address.zip || found.zip === address.zip);
  });
  const agreed = (read: (node: any) => number | null) => {
    const values = new Set(nodes.map(read).filter((v): v is number => v != null));
    return values.size === 1 ? Array.from(values)[0] : undefined;
  };
  const floors = (node: any) => {
    const n = Number(node.numberOfFloors?.value ?? node.numberOfFloors);
    return Number.isInteger(n) && n > 0 && n < 200 ? n : null;
  };
  const details: ListingPropertyDetails = {
    buildingSqFt: agreed(node => squareFeet(node.floorSize)),
    landSqFt: agreed(node => squareFeet(node.lotSize)),
    stories: agreed(floors),
  };
  return Object.fromEntries(Object.entries(details).filter(([, v]) => v !== undefined));
}

// ---- Missing N/S/E/W -------------------------------------------------------

/**
 * "2252 Milwaukee, Chicago 60647" is N Milwaukee, but "1600 Western" exists on both sides of
 * town and the Census service may offer only one. The link's own ZIP code has to agree.
 */
export async function addDirection(address: ListingAddress, fetchImpl: typeof fetch = fetch): Promise<ListingAddress | null> {
  if (!address.zip) return null;
  try {
    const query = encodeURIComponent(formatListingAddress({ ...address, street: withoutAddressUnit(address.street) }));
    const response = await fetchImpl(
      `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=${query}&benchmark=Public_AR_Current&format=json`,
      { signal: AbortSignal.timeout(10_000) },
    );
    if (!response.ok) return null;
    const matches: any[] = (await response.json())?.result?.addressMatches ?? [];
    const number = address.street.split(/\s+/)[0];
    const streets = new Set(matches
      .filter(m => /^chicago$/i.test(m.addressComponents?.city ?? "") && m.addressComponents?.zip === address.zip)
      .map(m => String(m.matchedAddress).split(",")[0].trim())
      .filter(street => street.split(/\s+/)[0] === number && hasDirection(street)));
    if (streets.size !== 1) return null;
    const unit = addressUnit(address.street);
    return { ...address, street: `${Array.from(streets)[0]}${unit ? ` Unit ${unit}` : ""}` };
  } catch { return null; }
}

// ---- The whole lookup ------------------------------------------------------

export type ListingLinkResult =
  | { kind: "found"; address: string; fromLink: boolean; propertyDetails?: ListingPropertyDetails }
  /** The user must check or finish this address before a report is run. */
  | { kind: "confirm"; suggestion: string; message: string }
  | { kind: "outside" }
  | { kind: "none" };

export async function resolveListingLink(url: URL, fetchImpl: typeof fetch = fetch): Promise<ListingLinkResult> {
  const fromLink = addressFromListingLink(url);
  if (fromLink?.state && fromLink.state !== "IL") return { kind: "outside" };

  let html = "";
  try {
    const response = await fetchImpl(url.href, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      // The page is only a bonus once the link itself has given the address.
      signal: AbortSignal.timeout(fromLink?.city ? 6_000 : 15_000),
      redirect: "follow",
    });
    if (response.ok) html = await response.text();
  } catch { /* the link may still be enough */ }

  const fromPage = html ? addressFromListingPage(html) : null;
  let address = fromLink ?? fromPage;
  if (!address) return { kind: "none" };
  if (!address.city && fromPage && buildingAddressKey(fromPage.street) === buildingAddressKey(address.street)) address = fromPage;
  if (address.state && address.state !== "IL") return { kind: "outside" };

  if (!address.city) {
    return {
      kind: "confirm",
      suggestion: `${address.street}, Chicago, IL${address.zip ? ` ${address.zip}` : ""}`,
      message: "This link doesn't say which city the property is in. If the address in the box is right, search again.",
    };
  }
  if (isChicago(address) && !hasDirection(address.street)) {
    const completed = await addDirection(address, fetchImpl);
    if (!completed) {
      return {
        kind: "confirm",
        suggestion: formatListingAddress(address),
        message: "This link leaves out the street direction. Add N, S, E or W to the address in the box, then search again.",
      };
    }
    address = completed;
  }

  const propertyDetails = html ? detailsFromListingPage(html, address) : {};
  return {
    kind: "found", address: formatListingAddress(address), fromLink: !!fromLink,
    ...(Object.keys(propertyDetails).length ? { propertyDetails } : {}),
  };
}
