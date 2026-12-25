import { addressUnit, withAddressUnit } from "@shared/addressUnit";
import { OutsideChicagoError } from "@/hooks/use-runs";

interface ListingLinkResponse {
  address: string;
  source: string;
  extractedFromUrl?: boolean;
  propertyDetails?: { buildingSqFt?: number; landSqFt?: number; stories?: number };
}

/** The link alone was not enough; the user has to check or finish this address. */
export class ConfirmAddressError extends Error {
  constructor(message: string, public suggestion: string) {
    super(message);
    this.name = "ConfirmAddressError";
  }
}

async function readListingLink(url: string): Promise<ListingLinkResponse> {
  const response = await fetch("/api/extract-address", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  if (data.message === "OUTSIDE_CHICAGO") throw new OutsideChicagoError();
  if (data.suggestion) throw new ConfirmAddressError(data.message, data.suggestion);
  throw new Error(data.message || "Could not read this link. Please type the address.");
}

const numberAndDirection = (address: string) => {
  const [number, second = ""] = address.trim().toUpperCase().split(/\s+/);
  return { number, direction: /^(N|S|E|W|NORTH|SOUTH|EAST|WEST)\.?$/.test(second) ? second[0] : null };
};

/** The address found must be the one asked for, not a nearby or other-side-of-town match. */
export function sameHouse(asked: string, found: string): boolean {
  const a = numberAndDirection(asked), b = numberAndDirection(found);
  return a.number === b.number && (!a.direction || !b.direction || a.direction === b.direction);
}

/** Link → checked Chicago address. Returns null when the user closes the unit picker. */
export async function resolveListing(
  url: string,
  geocode: (address: string) => Promise<{ formattedAddress: string }>,
  verifyUnit: (address: string) => Promise<string | null>,
) {
  const listing = await readListingLink(url);
  const facts = await geocode(listing.address);
  if (!sameHouse(listing.address, facts.formattedAddress)) {
    throw new ConfirmAddressError("We couldn't match this listing to one exact address. Please check the address in the box, then try again.", listing.address);
  }
  const selected = await verifyUnit(listing.address);
  if (!selected) return null;
  const unit = addressUnit(selected);
  return {
    listing,
    runAddress: unit ? withAddressUnit(facts.formattedAddress, unit) : facts.formattedAddress,
    unitMatches: addressUnit(listing.address) === unit,
  };
}
