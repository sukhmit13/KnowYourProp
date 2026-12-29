import { isOnMarket, marketStatus, type MarketStatus } from "./marketStatus";

/** What the saved listing itself says about parking, in its own words. The seller's side, never checked. */
export interface ListingParking {
  /** Empty when the listing was read and does not mention parking. */
  facts: string[];
  onMarket: boolean;
  /** "Aug 21, 2026", or null when the listing gives no day. */
  listed: string | null;
}

const PARKING = /\b(garages?|carports?|parking|driveways?|(?:side|shared|private|circular|front|rear|paved|concrete)[- ]drives?|(?:car|vehicle) (?:pads?|spaces?))\b/i;
/** Who listed it, what is a trip away, and what could be built are not parking at this address. */
const NOT_HERE = /^(?:listed|listing|represented|marketed) by\b|\b(?:brokerage|listing (?:agent|office))\b|\b(?:room|space|potential|zoned|possible|possibility|option|able|ability) (?:for|to)\b[^,;.]*\b(?:garage|parking|carport|driveway)\b/i;

const day = (value: unknown) => {
  const at = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? `${value}T12:00:00Z` : String(value ?? ""));
  return Number.isFinite(at) ? new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago" }) : null;
};
const mentions = (lines: string[]) => lines.map((line) => line.trim()).filter((line) => PARKING.test(line) && !NOT_HERE.test(line));

/** Null when there is no listing, or its page was never read. */
export function listingParking(listing: any, market: MarketStatus | null = marketStatus(listing)): ListingParking | null {
  const summary = typeof listing?.remarksSummary === "string" ? listing.remarksSummary : "";
  const lines: string[] = Array.isArray(listing?.keyFacts) ? listing.keyFacts.filter((f: unknown) => typeof f === "string") : [];
  if (!listing || listing.status === "not_found") return null;
  // The listing's own list of facts is exact. The summary only fills in when that list says nothing.
  const listedFacts = mentions(lines);
  const found = listedFacts.length ? listedFacts : mentions(summary.split(/(?<=[.!?])\s+/));
  if (!found.length && !(summary && lines.length)) return null;
  const facts = found.filter((fact, i) => found.findIndex((other) => other.toLowerCase() === fact.toLowerCase()) === i);
  return { facts, onMarket: isOnMarket(market), listed: day(listing.listedDate) };
}

export const listingParkingText = (p: ListingParking) => p.facts.length ? p.facts.map((f) => f.replace(/[.\s]+$/, "")).join("; ") : "Not mentioned";
export const listingParkingSource = (p: ListingParking) =>
  `From the ${p.onMarket ? "current" : "last"} listing${p.listed ? `, listed ${p.listed}` : ""}. ${p.facts.length
    ? "It's the seller's or landlord's claim, so ask what comes with the home."
    : "That doesn't mean there is none, so ask."}`;
