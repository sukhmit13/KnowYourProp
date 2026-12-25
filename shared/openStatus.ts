/** Whether a licensed business is still trading, according to Google Maps. */
export type OpenStatus = "open" | "temporarily_closed" | "closed" | "not_found" | "unknown";

export interface LicensedBusiness { name: string; address: string }
export interface MapsListing { name: string; address: string | null; businessStatus?: string | null }

const GENERIC = new Set("the and of at in on a inc llc ltd co corp company chicago restaurant cafe coffee shop store bar grill food market no".split(" "));
const DIRECTIONS = new Set(["n", "s", "e", "w", "north", "south", "east", "west"]);

const words = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").split(/[^a-z0-9]+/).filter(Boolean);

function sameAddress(a: string, b: string): boolean {
  const parse = (text: string) => {
    const [, from, to, rest] = text.trim().match(/^(\d+)(?:\s*-\s*(\d+))?\s+(.*)$/) ?? [];
    if (!from) return null;
    const street = words(rest.split(",")[0]).find((w) => !DIRECTIONS.has(w));
    return street ? { from: Number(from), to: Math.max(Number(to ?? from), Number(from)), street } : null;
  };
  const x = parse(a), y = parse(b);
  return !!x && !!y && x.street === y.street && x.from <= y.to && y.from <= x.to;
}

function sameName(a: string, b: string): boolean {
  const distinct = (text: string) => new Set(words(text).filter((w) => !GENERIC.has(w) && !/^\d+$/.test(w)));
  const x = distinct(a), y = distinct(b);
  if (!x.size || !y.size) return words(a).join(" ") === words(b).join(" ");
  const shared = Array.from(x).filter((w) => y.has(w)).length;
  return shared >= Math.ceil(Math.min(x.size, y.size) / 2);
}

/** Null when none of the listings is this business. An open listing beats a closed duplicate. */
export function matchOpenStatus(business: LicensedBusiness, listings: readonly MapsListing[]): Exclude<OpenStatus, "not_found" | "unknown"> | null {
  const found = listings
    .filter((l) => l.address && l.businessStatus && sameAddress(business.address, l.address) && sameName(business.name, l.name))
    .map((l) => l.businessStatus);
  if (found.includes("OPERATIONAL")) return "open";
  if (found.includes("CLOSED_TEMPORARILY")) return "temporarily_closed";
  return found.includes("CLOSED_PERMANENTLY") ? "closed" : null;
}
