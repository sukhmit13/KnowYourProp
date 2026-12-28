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
    listedDate: isDate(newest.listedDate), lastSeenAt: isDate(newest.lastSeenDate),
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
  return {
    ...rest, status: "active", statusLabel: "For sale", onlySecondSource: true, secondSource: second, wasOnMarket: true, whyHistorical: null, soldDate: null, soldPrice: null,
    listPrice: second.price ?? snapshot.listPrice, priceSeenAt: second.price != null ? second.checkedAt : snapshot.priceSeenAt ?? snapshot.checkedAt,
    listedDate: snapshot.listedDate ?? second.listedDate?.slice(0, 10) ?? null, daysOnMarket: null,
    checkedAt: second.checkedAt, detailsCheckedAt: snapshot.detailsCheckedAt ?? snapshot.checkedAt,
  } as unknown as T;
}
