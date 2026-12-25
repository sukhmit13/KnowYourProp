import { normalizedStreetAddress, propertyStreetAddress, withoutAddressUnit } from "../shared/addressUnit";

/**
 * The City of Chicago's own address finder. Census can answer "1600 N Western"
 * with 1600 S Western, so no match on another house number or direction is ever used.
 */
const FINDER = "https://gisapps.cityofchicago.org/arcgis/rest/services/Chicago_Addresses/GeocodeServer";
const DIRECTIONS = /^(N|S|E|W|NORTH|SOUTH|EAST|WEST)$/;
const SUFFIX = /^(ST|STREET|AVE?|AVENUE|BLVD|BOULEVARD|RD|ROAD|DR|DRIVE|CT|COURT|PL|PLACE|LN|LANE|TER|TERRACE|PKWY|PARKWAY)$/;
/** Candidates this close to the best score are equally good answers. */
const SCORE_BAND = 1.5;
const MIN_SCORE = 80;

export interface CityAddress {
  street: string; zip: string | null; lat: number; lon: number;
  /** The building's own position. Use it, not the street position, to ask what zoning covers the lot. */
  lot?: { lat: number; lon: number };
}
export type CityAnswer =
  | { kind: "one"; match: CityAddress }
  /** Same number and street on more than one side of town. */
  | { kind: "choose"; options: CityAddress[] }
  | { kind: "none" };

export class AmbiguousAddressError extends Error {
  constructor(public options: string[]) {
    super(`More than one Chicago address matches: ${options.join("; ")}. Add N, S, E or W, or pick one from the list.`);
    this.name = "AmbiguousAddressError";
  }
}

export function houseAndDirection(address: string): { number: string; direction: string | null } {
  const [number = "", second = "", ...rest] = propertyStreetAddress(address).toUpperCase().replace(/\./g, "").split(/\s+/);
  // In "1600 North Ave", North is the street, not the direction.
  const isStreetName = second.length > 1 && (rest.length === 0 || (rest.length === 1 && SUFFIX.test(rest[0])));
  return { number, direction: DIRECTIONS.test(second) && !isStreetName ? second[0] : null };
}

/** A match with another house number, or on the other side of town, is a different property. */
export function sameHouse(asked: string, found: string): boolean {
  const a = houseAndDirection(asked), b = houseAndDirection(found);
  return a.number === b.number && (!a.direction || !b.direction || a.direction === b.direction);
}

/** The street part for the city's finder, or null when another city is named. */
export function chicagoStreet(address: string): string | null {
  const [street = "", ...rest] = withoutAddressUnit(address).split(",").map(part => part.trim());
  const place = rest.join(" ").replace(/\b\d{5}(-\d{4})?\b/g, "").replace(/\b(IL|ILLINOIS|USA?|UNITED STATES)\b/gi, "").trim();
  if (place && !/^chicago$/i.test(place)) return null;
  const bare = street.replace(/\s+\d{5}(-\d{4})?$/, "").replace(/\s+(IL|ILLINOIS)$/i, "").replace(/\s+chicago$/i, "").trim();
  return /^\d+\s+\S/.test(bare) ? bare : null;
}

const get = async (path: string, params: Record<string, string>, fetchImpl: typeof fetch) => {
  const res = await fetchImpl(`${FINDER}/${path}?${new URLSearchParams({ ...params, f: "json" })}`, { signal: AbortSignal.timeout(5_000) });
  if (!res.ok) throw new Error(`City address finder ${res.status}`);
  const data: any = await res.json();
  if (data?.error) throw new Error(`City address finder error ${data.error.code ?? ""}`);
  return data;
};

const split = (text: string) => {
  const [street, zip] = text.split(",").map(part => part.trim());
  return { street, zip: /^\d{5}$/.test(zip ?? "") ? zip : null };
};
/** A building point farther than this from its street position belongs somewhere else. */
const MAX_LOT_METERS = 75;
const metersApart = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  Math.hypot((a.lat - b.lat) * 111_000, (a.lon - b.lon) * 82_800);
// Highway ramps are in the city's street list but are not properties.
const isRamp = (street: string) => /\s(ER|XR)$/.test(street);

/** Throws when the finder cannot be reached, so a failure is never read as "no such address". */
export async function findCityAddress(address: string, fetchImpl: typeof fetch = fetch): Promise<CityAnswer> {
  const street = chicagoStreet(address);
  if (!street) return { kind: "none" };
  const data = await get("findAddressCandidates", { SingleLine: street, outSR: "4326", outFields: "Addr_type", maxLocations: "20" }, fetchImpl);
  if (!Array.isArray(data?.candidates)) throw new Error("City address finder sent an unexpected reply");
  const usable = data.candidates.filter((c: any) =>
    /^(PointAddress|StreetAddress)$/.test(c.attributes?.Addr_type) && c.score >= MIN_SCORE
    && !isRamp(split(c.address).street) && sameHouse(street, c.address));
  const best = Math.max(...usable.map((c: any) => c.score));
  const byStreet = new Map<string, CityAddress>();
  // Building points come second: a few sit blocks away from their own address.
  for (const type of ["StreetAddress", "PointAddress"]) {
    for (const c of usable) {
      if (c.attributes.Addr_type !== type || c.score < best - SCORE_BAND) continue;
      const found = split(c.address);
      const key = normalizedStreetAddress(found.street);
      const point = { lat: c.location.y, lon: c.location.x };
      const known = byStreet.get(key);
      if (!known) byStreet.set(key, { ...found, ...point });
      else if (type === "PointAddress" && !known.lot && metersApart(known, point) <= MAX_LOT_METERS) known.lot = point;
    }
  }
  let options = Array.from(byStreet.values());
  const zip = address.match(/\b(\d{5})(?:-\d{4})?\s*$/)?.[1];
  if (options.length > 1 && zip) {
    const inZip = options.filter(option => option.zip === zip);
    if (inZip.length === 1) options = inZip;
  }
  if (options.length === 1) return { kind: "one", match: options[0] };
  const directions = new Set(options.map(option => houseAndDirection(option.street).direction));
  return !houseAndDirection(street).direction && directions.size > 1 ? { kind: "choose", options } : { kind: "none" };
}

export const formatCityAddress = (a: { street: string; zip: string | null }) => `${a.street}, CHICAGO, IL${a.zip ? `, ${a.zip}` : ""}`;

/** Dropdown choices for a partly typed address. */
export async function suggestCityAddresses(typed: string, fetchImpl: typeof fetch = fetch): Promise<string[]> {
  const street = chicagoStreet(typed);
  if (!street) return [];
  const data = await get("suggest", { text: street, maxSuggestions: "15" }, fetchImpl);
  const found = (data?.suggestions ?? []).map((s: any) => split(String(s.text)))
    .filter((s: any) => !s.street.includes("&") && !isRamp(s.street) && sameHouse(street, s.street));
  const byStreet = new Map<string, { street: string; zip: string | null }>();
  for (const s of found) {
    const key = normalizedStreetAddress(s.street);
    const earlier = byStreet.get(key);
    // The city lists a few addresses under two ZIPs. Leave the ZIP out rather than pick one.
    byStreet.set(key, earlier && earlier.zip !== s.zip ? { ...earlier, zip: null } : earlier ?? s);
  }
  if (byStreet.size) {
    const name = (text: string) => normalizedStreetAddress(text).replace(/^\d+\s+/, "").replace(/^[NSEW]\s+/, "");
    const wanted = name(street);
    const starts = (s: { street: string }) => (name(s.street).startsWith(wanted) ? 0 : 1);
    return Array.from(byStreet.values()).sort((a, b) => starts(a) - starts(b)).map(formatCityAddress);
  }
  // Misspellings: the full search is more forgiving than the type-ahead.
  return exactCityAddresses(typed, fetchImpl);
}

export async function exactCityAddresses(typed: string, fetchImpl: typeof fetch = fetch): Promise<string[]> {
  const answer = await findCityAddress(typed, fetchImpl);
  return answer.kind === "one" ? [formatCityAddress(answer.match)] : answer.kind === "choose" ? answer.options.map(formatCityAddress) : [];
}
