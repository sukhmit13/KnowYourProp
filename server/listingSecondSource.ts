// A second source for a listing that a web search says is on the market. RentCast collects listings on its own and
// reads each one again every day. It covers homes, apartment buildings and land; not stores, offices or industrial.
import { addressUnit } from "../shared/addressUnit";
import { isLease, type SecondSource } from "../shared/marketStatus";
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

/** Asked only when the search found it on the market just now, so most reports cost nothing extra. */
export async function withSecondSource<T extends ListingSnapshot>(address: string, snapshot: T, ask?: Ask): Promise<T> {
  const { secondSource: _before, ...rest } = snapshot;
  if (snapshot.status !== "active" || (snapshot as any).unconfirmedAt) return rest as T;
  return { ...rest, secondSource: await askSecondSource(address, isLease(snapshot.statusLabel) ? "lease" : "sale", ask) } as T;
}
