// A second source for a listing that a web search says is on the market. RentCast collects listings on its own and
// reads each one again every day. It covers homes, apartment buildings and land; not stores, offices or industrial.
import { addressUnit } from "../shared/addressUnit";
import { isLease, saleInListing, secondSourceDoubts, seenLately, type SecondSource } from "../shared/marketStatus";
import { pageAddress } from "./listingAddress";
import type { ListingSnapshot } from "./listingSnapshot";

type Ask = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>;
const askRentcastLater: Ask = async (url) => (await import("./rentcast")).askRentcast(url, { totalMs: 15_000 });

const isDate = (value: unknown) => typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null;
const plainUnit = (text: string) => (addressUnit(text) ?? "").replace(/^0+(?=.)/, "");

const count = (value: unknown, min = 1) => typeof value === "number" && Number.isFinite(value) && value >= min ? value : null;
const homeFacts = (one: any): NonNullable<SecondSource["home"]> => ({
  mls: /^\d{7,9}$/.test(String(one.mlsNumber ?? "")) ? String(one.mlsNumber) : null,
  propertyType: typeof one.propertyType === "string" ? one.propertyType : null,
  beds: count(one.bedrooms, 0), baths: count(one.bathrooms, 0), squareFeet: count(one.squareFootage), lotSquareFeet: count(one.lotSize),
  yearBuilt: count(one.yearBuilt, 1800), hoaMonthly: count(one.hoa?.fee), daysOnMarket: count(one.daysOnMarket, 0),
});
/** The same facts as lines for "What the listing says", used when no listing page could be read. */
export function homeLines(home: SecondSource["home"]): string[] {
  if (!home) return [];
  const n = (value: number) => value.toLocaleString("en-US"), many = (value: number, one: string) => `${value} ${one}${value === 1 ? "" : "s"}`;
  return [
    home.propertyType, [home.beds != null && many(home.beds, "bedroom"), home.baths != null && many(home.baths, "bath")].filter(Boolean).join(", "),
    home.squareFeet && `${n(home.squareFeet)} square feet`, home.lotSquareFeet && `Lot size ${n(home.lotSquareFeet)} sq ft`,
    home.yearBuilt && `Built in ${home.yearBuilt}`, home.hoaMonthly && `HOA dues $${n(home.hoaMonthly)}/month`, home.mls && `MLS# ${home.mls}`,
  ].filter((line): line is string => !!line);
}

/** What the listing page left out and the second source has, each line credited. Nothing the page said is replaced. */
export function withMissingFacts<T extends ListingSnapshot>(listing: T): T {
  const second = (listing as T & { secondSource?: SecondSource }).secondSource, home = second?.home, facts = listing.keyFacts ?? [];
  if (!home || second?.state !== "active" || listing.status !== "active" || facts.some((fact) => /\(RentCast\)$/.test(fact)) || facts.join() === homeLines(home).join()) return listing;
  const said = (pattern: RegExp) => pattern.test([...facts, listing.remarksSummary ?? ""].join("\n"));
  const claimed = (field: string) => (listing.claims ?? []).some((claim) => claim.field === field);
  const missing = homeLines({
    ...home, propertyType: listing.propertyType ? null : home.propertyType,
    beds: listing.bedrooms != null || said(/\bbed(?:room)?s?\b/i) ? null : home.beds, baths: listing.bathrooms != null || said(/\bbath/i) ? null : home.baths,
    squareFeet: listing.squareFeet != null || said(/\b(?:sq\.? ?ft|square feet|sf)\b/i) ? null : home.squareFeet,
    lotSquareFeet: claimed("lotSizeSf") || said(/\blot\b/i) ? null : home.lotSquareFeet, yearBuilt: claimed("yearBuilt") || said(/\bbuilt\b/i) ? null : home.yearBuilt,
    hoaMonthly: listing.hoaDues || said(/\b(?:HOA|association|assessments?)\b/i) ? null : home.hoaMonthly, mls: said(/\bMLS\b/i) ? null : home.mls,
  });
  return missing.length ? { ...listing, keyFacts: [...facts, ...missing.map((line) => `${line} (RentCast)`)] } : listing;
}

/** This exact address and unit only: a unit's listing says nothing about the building, or the other way round. */
export function readSecondSource(listings: any, address: string, kind: SecondSource["kind"], checkedAt: string): SecondSource {
  const base = { name: "RentCast" as const, kind, checkedAt, price: null, listedDate: null, lastSeenAt: null };
  if (!Array.isArray(listings)) return { ...base, state: "unavailable" };
  const same = listings.filter((one) => {
    const theirs = String(one?.formattedAddress ?? "");
    return pageAddress(theirs, address) === "same" && plainUnit(theirs) === plainUnit(address);
  });
  // Two records for one address: the one seen for sale most recently is the current one.
  const newest = same.sort((a, b) => (Date.parse(b.lastSeenDate) || 0) - (Date.parse(a.lastSeenDate) || 0))[0];
  if (!newest) return { ...base, state: "none" };
  return {
    ...base, state: newest.status === "Active" && !newest.removedDate ? "active" : "inactive",
    price: typeof newest.price === "number" && newest.price > 0 ? newest.price : null,
    listedDate: isDate(newest.listedDate), lastSeenAt: isDate(newest.lastSeenDate), home: homeFacts(newest),
  };
}

export async function askSecondSource(address: string, kind: SecondSource["kind"], ask: Ask = askRentcastLater): Promise<SecondSource> {
  const path = kind === "lease" ? "rental/long-term" : "sale";
  let listings: any = null;
  try {
    const res = await ask(`https://api.rentcast.io/v1/listings/${path}?address=${encodeURIComponent(address)}&limit=50`);
    if (res.ok) listings = await res.json();
    else if (res.status === 404) listings = [];
    else console.warn(`[LISTING SECOND SOURCE] RentCast answered ${res.status}`);
  } catch (err: any) { console.warn(`[LISTING SECOND SOURCE] RentCast did not answer: ${err?.message}`); }
  return readSecondSource(listings, address, kind, new Date().toISOString());
}

/**
 * Asked whether the search found the listing or not: a web search can miss a home that is plainly for sale.
 * "Not listed" is held for a week, so that costs one question an address a week.
 */
export async function withSecondSource<T extends ListingSnapshot>(address: string, snapshot: T, ask?: Ask): Promise<T> {
  const { secondSource: _before, ...rest } = snapshot;
  const doubted = secondSourceDoubts(snapshot);
  if (!doubted && (snapshot.status !== "active" || (snapshot as any).unconfirmedAt)) return rest as T;
  const secondSource = await askSecondSource(address, !doubted && isLease(snapshot.statusLabel) ? "lease" : "sale", ask);
  return (doubted ? stillForSale(rest as T, secondSource) : { ...rest, secondSource }) as T;
}

/** The second source sees it for sale now, so "not listed" is not repeated. Anything less changes nothing. */
export function stillForSale<T extends ListingSnapshot>(snapshot: T, second: SecondSource): T {
  if (second.state !== "active" || !seenLately(second, Date.parse(second.checkedAt)) || saleInListing(snapshot.soldDate, second)) return { ...snapshot, secondSource: second };
  const { unconfirmedAt: _seenAgain, unverifiedUrl: _page, ...rest } = snapshot as T & { unconfirmedAt?: string };
  const read = !!snapshot.remarksSummary || (snapshot.keyFacts ?? []).length > 0, home = second.home;
  return {
    ...rest, ...(read ? {} : {
      keyFacts: homeLines(home), propertyType: home?.propertyType ?? null, bedrooms: home?.beds ?? null, bathrooms: home?.baths ?? null, squareFeet: home?.squareFeet ?? null,
    }),
    sourceName: snapshot.sourceName ?? "RentCast",
    status: "active", statusLabel: "For sale", onlySecondSource: true, secondSource: second, wasOnMarket: true, whyHistorical: null, soldDate: null, soldPrice: null,
    listPrice: second.price ?? snapshot.listPrice, priceSeenAt: second.price != null ? second.checkedAt : snapshot.priceSeenAt ?? snapshot.checkedAt,
    listedDate: read ? snapshot.listedDate ?? second.listedDate?.slice(0, 10) ?? null : second.listedDate?.slice(0, 10) ?? null, daysOnMarket: read ? null : home?.daysOnMarket ?? null,
    checkedAt: second.checkedAt, detailsCheckedAt: snapshot.detailsCheckedAt ?? snapshot.checkedAt,
  } as unknown as T;
}
