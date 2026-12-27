/**
 * Commercial space for lease near an address, from LoopNet.
 *
 * LoopNet's own ZIP page is read once per ZIP through Apify and shared by everyone for 30 days. A report asks for
 * every ZIP that comes within reach of the address, so a listing across the street is not lost at a ZIP line, and
 * then keeps the listings within reach, closest first. Only facts are kept: never photos, descriptions or brokers.
 */
import fs from "fs";
import path from "path";
import * as turf from "@turf/turf";
import { pool } from "./db";
import { DATA_DIR, onListChange } from "./keptLists";
import { COMMERCIAL_LISTINGS_TTL_MS, readRentalSource, rentalCacheIsFresh, withRentalCacheLock, writeRentalSource } from "./rentalCache";
import type { LeaseListing, LeaseMarket, LeaseSpace, OwnListing, OwnListings } from "../shared/leaseMarket";

const API = "https://api.apify.com/v2";
const ACTOR = "topapi~loopnet-scraper";
const TYPE = "commercial-loopnet";
const REACH_MI = 0.75;
const MOST = 300;                     // The busiest ZIP seen had 90.
const SPEND_CAP = 1;                  // Dollars, per ZIP. A full listing costs about a quarter of a cent.
const RUN_LIMIT_MS = 15 * 60_000;
const RETRY_MS = 5 * 60_000;
const EMPTY_RETRY_MS = 24 * 60 * 60_000;

export type SavedLease = Omit<LeaseListing, "distanceMiles" | "sameStreet" | "here"> & { lat: number | null; lon: number | null };
export interface SavedSale {
  id: string; address: string; zip: string | null; url: string | null; use: string | null; price: number | null; onMarket: string | null; pins: string[]; condo: boolean;
}
type Kind = "lease" | "sale";
interface Saved<T = SavedLease> { items?: T[]; total?: number; ts: number; run?: { id: string; dataset: string; at: number }; retryAfter?: number }

const key = (zip: string, kind: Kind = "lease") => (kind === "lease" ? `loopnet:${zip}:lease:v2` : `loopnet:${zip}:sale:v1`);
const DAY_MS = 24 * 60 * 60_000;
/** A ZIP is read again after a week for a property not on it, and after a day for one that is: a listing can end any day. */
const SALE_MS = 7 * DAY_MS, LISTED_MS = DAY_MS, LEASE_MS = COMMERCIAL_LISTINGS_TTL_MS;
const link = (url: unknown) => (text(url)?.startsWith("https://www.loopnet.com/") ? text(url) : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const numbers = (v: unknown) => (String(v ?? "").match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => Number(n.replace(/,/g, ""))).filter((n) => n > 0);
const span = (all: number[]) => (all.length ? { low: Math.min(...all), high: Math.max(...all) } : null);

/** Rent per square foot per year. A rent stated any other way is shown in LoopNet's words and never converted by guess. */
function rentOf(item: any): LeaseListing["rent"] {
  const spaces = span((item.spaces ?? []).map((s: any) => num(s?.rentPerSfYear)).filter(Boolean));
  if (spaces) return spaces;
  const words = String(item.priceText ?? ""), unit = `${item.priceUnit ?? ""} ${words}`.toUpperCase().replace(/\s/g, "");
  const times = /SF\/YR/.test(unit) ? 1 : /SF\/MO/.test(unit) ? 12 : 0;
  if (!times) return null;
  const stated = numbers(words);
  const found = span(stated.length ? stated : [num(item.price), num(item.priceMax)].filter((n): n is number => n != null));
  return found && { low: Math.round(found.low * times * 100) / 100, high: Math.round(found.high * times * 100) / 100 };
}

/** "Total Space Available" is LoopNet's own figure. The size beside it can be the whole building's, so it is not used when it is. */
function sizeOf(item: any, spaces: LeaseSpace[]): LeaseListing["size"] {
  const fact = numbers(item.facts?.["Total Space Available"]);
  if (fact.length) return span(fact);
  const each = spaces.flatMap((s) => (s.size ? [s.size.low, s.size.high] : []));
  if (each.length) return span(each);
  const stated = span([num(item.spaceAvailableMinSf), num(item.spaceAvailableMaxSf)].filter((n): n is number => n != null));
  if (stated) return stated;
  const card = num(item.buildingSizeSf), building = numbers(item.facts?.["Building Size"])[0];
  return card && building && card < building ? { low: card, high: card } : null;
}

const day = (v: unknown) => {
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(v ?? "")), iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""));
  return us ? `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}` : iso ? iso[0] : null;
};

export function toSaved(item: any): SavedLease | null {
  const id = item?.listingId == null ? null : String(item.listingId), address = text(item?.address);
  if (!id || !address || item.searchType !== "for-lease") return null;
  const spaces: LeaseSpace[] = (Array.isArray(item.spaces) ? item.spaces : []).map((s: any) => ({
    name: text(s?.name), size: span([num(s?.sizeMinSf), num(s?.sizeMaxSf)].filter((n): n is number => n != null)),
    rent: num(s?.rentPerSfYear), term: text(s?.term), use: text(s?.spaceUse), available: text(s?.available),
  }));
  const uses = Array.from(new Set(spaces.map((s) => s.use).filter((u): u is string => !!u)));
  return {
    id, address, zip: text(item.zip), url: link(item.url),
    // LoopNet files a storefront under apartments as "Multifamily"; the space's own use is what is for lease.
    use: uses.join(", ") || text(item.spaceUse) || text(item.propertyType),
    rent: rentOf(item), rentText: text(item.priceText), size: sizeOf(item, spaces), spaces,
    onMarket: day(item.dateOnMarket),
    lat: typeof item.latitude === "number" ? item.latitude : null, lon: typeof item.longitude === "number" ? item.longitude : null,
  };
}

export function toSavedSale(item: any): SavedSale | null {
  const id = item?.listingId == null ? null : String(item.listingId), address = text(item?.address);
  if (!id || !address || item.searchType !== "for-sale") return null;
  return {
    id, address, zip: text(item.zip), url: link(item.url), use: text(item.propertyType), price: num(item.price), onMarket: day(item.dateOnMarket),
    pins: (String(item.parcelNumber ?? "").match(/\d{2}-?\d{2}-?\d{3}-?\d{3}-?\d{4}/g) ?? []).map((p) => p.replace(/\D/g, "")),
    condo: /condo/i.test(String(item.listingType ?? "")),
  };
}

/** What a finished run gave for one ZIP. Listings from somewhere else mean LoopNet was not asked the right thing: that is no answer. */
export function readZip<T extends { id: string; zip: string | null } = SavedLease>(zip: string, rows: any[], keep: (row: any) => T | null = toSaved as any): { items: T[]; total: number } | null {
  const seen = new Map<string, T>();
  for (const row of rows) { const saved = keep(row); if (saved) seen.set(saved.id, saved); }
  const items = Array.from(seen.values());
  if (!items.length || items.filter((i) => i.zip === zip).length < items.length * 0.8) return null;
  return { items, total: Math.max(items.length, ...rows.map((r) => num(r?.searchTotal) ?? 0)) };
}

const miles = (a: [number, number], b: [number, number]) => turf.distance([a[1], a[0]], [b[1], b[0]], { units: "miles" });

const SUFFIX: Record<string, string> = { AVENUE: "AVE", STREET: "ST", BOULEVARD: "BLVD", DRIVE: "DR", ROAD: "RD", PLACE: "PL", COURT: "CT", PARKWAY: "PKWY", TERRACE: "TER", LANE: "LN" };
function street(address: string | null | undefined) {
  const m = /^(\d+)(?:\s*-\s*(\d+))?\s+(?:(N|S|E|W|NORTH|SOUTH|EAST|WEST)\.?\s+)?(.+)$/i.exec(String(address ?? "").split(/[,#]/)[0].trim());
  if (!m) return null;
  const words = m[4].toUpperCase().replace(/\./g, "").trim();
  const end = /^(.+?)\s+(AVENUE|AVE|STREET|ST|BOULEVARD|BLVD|DRIVE|DR|ROAD|RD|PLACE|PL|COURT|CT|PARKWAY|PKWY|TERRACE|TER|LANE|LN)\b/.exec(words);
  return { from: Number(m[1]), to: Number(m[2] ?? m[1]), range: !!m[2], way: m[3]?.[0].toUpperCase() ?? null, name: end?.[1] ?? words, type: end ? SUFFIX[end[2]] ?? end[2] : null };
}
/** The same street, and whether it is the same building: the house number, or a range that holds it on that side of the street. */
export function sameStreet(listing: string, target: string): { street: boolean; here: boolean } {
  const a = street(listing), b = street(target);
  // 79th St and 79th Pl are two streets with the same house numbers.
  const same = !!a && !!b && a.name === b.name && (!a.way || !b.way || a.way === b.way) && (!a.type || !b.type || a.type === b.type);
  return { street: same, here: same && b!.from >= a!.from && b!.from <= a!.to && b!.from % 2 === a!.from % 2 };
}

/** The parcel number decides. An address range that holds this number but names another parcel is the building next door. */
export function saleHere(sale: SavedSale, address: string, pins: string[]): OwnListing["matchedBy"] | null {
  if (sale.pins.some((p) => pins.includes(p))) return "pin";
  if (!sameStreet(sale.address, address).here) return null;
  return sale.pins.length && pins.length && street(sale.address)!.range ? null : "address";
}

let shapes: { zip: string; shape: any }[] | null = null;
onListChange("chicago_zips.geojson", () => { shapes = null; });
/** The report's own ZIP, and every Chicago ZIP that comes within reach of the point. */
export function zipsWithinReach(lat: number, lon: number, own: string): string[] {
  shapes ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, "chicago_zips.geojson"), "utf8")).features
    .map((shape: any) => ({ zip: String(shape.properties.zip), shape }));
  const reach = turf.circle([lon, lat], REACH_MI, { units: "miles", steps: 48 });
  return Array.from(new Set([own, ...shapes!.filter(({ shape }) => turf.booleanIntersects(shape, reach)).map(({ zip }) => zip)]));
}

export function buildMarket(zips: { zip: string; saved: Saved | null | undefined; pending?: boolean }[], lat: number, lon: number, address: string): LeaseMarket {
  const read = zips.filter((z) => z.saved?.items), all = new Map<string, SavedLease>();
  for (const z of read) for (const item of z.saved!.items!) all.set(item.id, item);
  const listings: LeaseListing[] = [];
  let unplaced = 0;
  all.forEach(({ lat: y, lon: x, ...item }) => {
    if (y == null || x == null) { unplaced++; return; }
    const away = miles([lat, lon], [y, x]);
    if (away > REACH_MI) return;
    const on = sameStreet(item.address, address);
    listings.push({ ...item, distanceMiles: Math.round(away * 100) / 100, sameStreet: on.street, here: on.here });
  });
  listings.sort((a, b) => Number(b.here) - Number(a.here) || a.distanceMiles - b.distanceMiles || a.address.localeCompare(b.address));
  return {
    version: 2, listings, radiusMiles: REACH_MI, unplaced,
    zips: read.map((z) => z.zip),
    pendingZips: zips.filter((z) => z.pending).map((z) => z.zip),
    missingZips: zips.filter((z) => !z.saved?.items && !z.pending).map((z) => z.zip),
    notReturned: read.reduce((sum, z) => sum + Math.max(0, (z.saved!.total ?? 0) - z.saved!.items!.length), 0),
    // The oldest check, so the date is never better than the data.
    fetchedAt: read.length ? new Date(Math.min(...read.map((z) => z.saved!.ts))).toISOString() : null,
    isStale: read.some((z) => !rentalCacheIsFresh("commercial", z.saved!.ts)),
    status: zips.some((z) => z.pending) ? "pending" : "complete",
  };
}

async function readSaved<T = SavedLease>(zips: string[], kind: Kind = "lease"): Promise<Map<string, Saved<T>>> {
  try {
    const { rows } = await pool.query("SELECT cache_key, data FROM rentcast_cache WHERE cache_type = $1 AND cache_key = ANY($2::text[])", [TYPE, zips.map((z) => key(z, kind))]);
    return new Map(rows.map((r: any) => [String(r.cache_key).split(":")[1], typeof r.data === "string" ? JSON.parse(r.data) : r.data]));
  } catch (error: any) {
    if (error?.code === "42P01") return new Map();
    throw error;
  }
}

async function apify(where: string, token: string, body?: unknown): Promise<any> {
  // The token goes in a header: an address with a token in it can end up in a log.
  const res = await fetch(`${API}/${where}`, {
    method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!res.ok) throw new Error(`Apify answered ${res.status}`);
  return res.json();
}

/** One ZIP: collects a finished lookup or starts one. The lock keeps two readers from paying for the same ZIP twice. */
function refreshZip<T extends { id: string; zip: string | null } = SavedLease>(
  zip: string, token: string, kind: Kind = "lease", maxAge = LEASE_MS,
): Promise<{ saved: Saved<T> | null; pending: boolean }> {
  const at = key(zip, kind), fresh = (saved: Saved<T> | null) => !!saved?.items && Date.now() - saved.ts < maxAge;
  return withRentalCacheLock(at, async (client) => {
    const held = await readRentalSource<Saved<T>>(client, at, TYPE);
    const save = async (saved: Saved<T>) => { await writeRentalSource(client, at, TYPE, saved); return saved; };
    const rest = { items: held?.items, total: held?.total, ts: held?.ts ?? 0 };
    if (fresh(held)) return { saved: held, pending: false };
    if ((held?.retryAfter ?? 0) > Date.now()) return { saved: held, pending: false };
    if (held?.run && Date.now() - held.run.at < RUN_LIMIT_MS) {
      try {
        const { status } = (await apify(`actor-runs/${held.run.id}`, token)).data;
        if (["FAILED", "ABORTED", "TIMED-OUT"].includes(status)) return { saved: await save({ ...rest, retryAfter: Date.now() + RETRY_MS }), pending: false };
        if (status !== "SUCCEEDED") return { saved: held, pending: true };
        const rows = await apify(`datasets/${held.run.dataset}/items?clean=true&limit=${MOST}`, token);
        const found = readZip<T>(zip, Array.isArray(rows) ? rows : [], (kind === "sale" ? toSavedSale : toSaved) as any);
        if (found) return { saved: await save({ ...found, ts: Date.now() }), pending: false };
        console.error(`[loopnet] ${zip} ${kind}: ${Array.isArray(rows) ? rows.length : "no"} rows came back and none could be trusted`);
        return { saved: await save({ ...rest, retryAfter: Date.now() + EMPTY_RETRY_MS }), pending: false };
      } catch (error: any) {
        // The lookup itself may be fine. It is paid for, so keep it and ask again.
        console.error(`[loopnet] ${zip} ${kind}:`, error?.message);
        return { saved: held, pending: true };
      }
    }
    try {
      const { data } = await apify(`acts/${ACTOR}/runs?maxTotalChargeUsd=${SPEND_CAP}&timeout=600&memory=1024`, token, {
        startUrls: [{ url: `https://www.loopnet.com/search/commercial-real-estate/chicago-il-${zip}/for-${kind}/` }],
        maxItems: MOST, includeListingDetails: true,
      });
      if (!data?.id || !data.defaultDatasetId) throw new Error("Apify gave no run");
      return { saved: await save({ ...rest, run: { id: data.id, dataset: data.defaultDatasetId, at: Date.now() } }), pending: true };
    } catch (error: any) {
      console.error(`[loopnet] ${zip} ${kind}:`, error?.message);
      return { saved: await save({ ...rest, retryAfter: Date.now() + RETRY_MS }), pending: false };
    }
  });
}

export async function getLeaseMarket(lat: number, lon: number, zip: string, address: string): Promise<LeaseMarket> {
  const zips = zipsWithinReach(lat, lon, zip), held = await readSaved(zips), token = process.env.APIFY_API_TOKEN;
  return buildMarket(await Promise.all(zips.map(async (z) => {
    const saved = held.get(z);
    if (!token || (saved?.items && rentalCacheIsFresh("commercial", saved.ts))) return { zip: z, saved };
    return { zip: z, ...(await refreshZip(z, token)) };
  })), lat, lon, address);
}

/** For the Insight Report: only what is already saved. Never starts a paid lookup. */
export async function readLeaseMarket(lat: number, lon: number, zip: string, address = ""): Promise<LeaseMarket | null> {
  if (!zip || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const zips = zipsWithinReach(lat, lon, zip), held = await readSaved(zips);
  return zips.some((z) => held.get(z)?.items) ? buildMarket(zips.map((z) => ({ zip: z, saved: held.get(z) })), lat, lon, address) : null;
}

/** The listings of this very property, for sale or for lease, among those saved for its ZIP. */
export function ownListings(address: string, pins: string[], sales: SavedSale[] = [], leases: SavedLease[] = []): OwnListing[] {
  const blank = { price: null, rent: null, rentText: null, size: null, condo: false };
  return [
    ...sales.flatMap((s) => {
      const matchedBy = saleHere(s, address, pins);
      return matchedBy ? [{ ...blank, id: s.id, kind: "sale" as const, url: s.url, address: s.address, matchedBy, condo: s.condo, price: s.price, use: s.use, onMarket: s.onMarket }] : [];
    }),
    ...leases.filter((l) => sameStreet(l.address, address).here).map((l) => ({
      ...blank, id: l.id, kind: "lease" as const, url: l.url, address: l.address, matchedBy: "address" as const, rent: l.rent, rentText: l.rentText, size: l.size, use: l.use, onMarket: l.onMarket,
    })),
  ];
}

const answer = (zip: string, listings: OwnListing[], sale: { saved?: Saved<any> | null; pending: boolean }, lease: { saved?: Saved | null; pending: boolean } | null): OwnListings => {
  const when = (one: { saved?: Saved<any> | null; pending: boolean }) => ({ checkedAt: one.saved?.items ? new Date(one.saved.ts).toISOString() : null, pending: one.pending });
  return { zip, listings, sale: when(sale), lease: lease && when(lease), status: sale.pending || lease?.pending ? "pending" : "complete" };
};

/** Whether this property is itself on LoopNet, for lease too when it has commercial space. Reads its own ZIP only; everyone in that ZIP shares the answer. */
export async function getOwnListings(zip: string, address: string, pins: string[], leases = true): Promise<OwnListings> {
  const token = process.env.APIFY_API_TOKEN;
  const look = async <T extends { id: string; zip: string | null }>(kind: Kind, usual: number, here: (items: T[]) => boolean) => {
    const saved = (await readSaved<T>([zip], kind)).get(zip) ?? null;
    const maxAge = saved?.items && here(saved.items) ? LISTED_MS : usual;
    if (!token || (saved?.items && Date.now() - saved.ts < maxAge)) return { saved, pending: false };
    return refreshZip<T>(zip, token, kind, maxAge);
  };
  const [sale, lease] = await Promise.all([
    look<SavedSale>("sale", SALE_MS, (all) => all.some((s) => saleHere(s, address, pins))),
    leases ? look<SavedLease>("lease", LEASE_MS, (all) => all.some((l) => sameStreet(l.address, address).here)) : null,
  ]);
  return answer(zip, ownListings(address, pins, sale.saved?.items, lease?.saved?.items), sale, lease);
}

/** The same from what is already saved. Never starts a paid lookup. */
export async function readOwnListings(zip: string, address: string, pins: string[], leases = true): Promise<OwnListings> {
  const [sale, lease] = await Promise.all([readSaved<SavedSale>([zip], "sale"), leases ? readSaved([zip]) : null]);
  return answer(zip, ownListings(address, pins, sale.get(zip)?.items, lease?.get(zip)?.items), { saved: sale.get(zip), pending: false }, lease && { saved: lease.get(zip), pending: false });
}
