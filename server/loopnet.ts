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
import { readRentalSource, rentalCacheIsFresh, withRentalCacheLock, writeRentalSource } from "./rentalCache";
import type { LeaseListing, LeaseMarket, LeaseSpace } from "../shared/leaseMarket";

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
interface Saved { items?: SavedLease[]; total?: number; ts: number; run?: { id: string; dataset: string; at: number }; retryAfter?: number }

const key = (zip: string) => `loopnet:${zip}:lease:v2`;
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
  const url = text(item.url);
  const spaces: LeaseSpace[] = (Array.isArray(item.spaces) ? item.spaces : []).map((s: any) => ({
    name: text(s?.name), size: span([num(s?.sizeMinSf), num(s?.sizeMaxSf)].filter((n): n is number => n != null)),
    rent: num(s?.rentPerSfYear), term: text(s?.term), use: text(s?.spaceUse), available: text(s?.available),
  }));
  const uses = Array.from(new Set(spaces.map((s) => s.use).filter((u): u is string => !!u)));
  return {
    id, address, zip: text(item.zip), url: url?.startsWith("https://www.loopnet.com/") ? url : null,
    // LoopNet files a storefront under apartments as "Multifamily"; the space's own use is what is for lease.
    use: uses.join(", ") || text(item.spaceUse) || text(item.propertyType),
    rent: rentOf(item), rentText: text(item.priceText), size: sizeOf(item, spaces), spaces,
    onMarket: day(item.dateOnMarket),
    lat: typeof item.latitude === "number" ? item.latitude : null, lon: typeof item.longitude === "number" ? item.longitude : null,
  };
}

/** What a finished run gave for one ZIP. Listings from somewhere else mean LoopNet was not asked the right thing: that is no answer. */
export function readZip(zip: string, rows: any[]): { items: SavedLease[]; total: number } | null {
  const seen = new Map<string, SavedLease>();
  for (const row of rows) { const saved = toSaved(row); if (saved) seen.set(saved.id, saved); }
  const items = Array.from(seen.values());
  if (!items.length || items.filter((i) => i.zip === zip).length < items.length * 0.8) return null;
  return { items, total: Math.max(items.length, ...rows.map((r) => num(r?.searchTotal) ?? 0)) };
}

const miles = (a: [number, number], b: [number, number]) => turf.distance([a[1], a[0]], [b[1], b[0]], { units: "miles" });

function street(address: string | null | undefined) {
  const m = /^(\d+)(?:\s*-\s*(\d+))?\s+(?:(N|S|E|W|NORTH|SOUTH|EAST|WEST)\.?\s+)?(.+)$/i.exec(String(address ?? "").split(/[,#]/)[0].trim());
  if (!m) return null;
  const name = m[4].toUpperCase().replace(/\./g, "").replace(/\s+(AVE|AVENUE|ST|STREET|BLVD|BOULEVARD|DR|DRIVE|RD|ROAD|PL|PLACE|CT|COURT|PKWY|PARKWAY|TER|TERRACE|LN|LANE)\b.*$/, "").trim();
  return { from: Number(m[1]), to: Number(m[2] ?? m[1]), way: m[3]?.[0].toUpperCase() ?? null, name };
}
/** The same street, and whether it is the same building: the house number, or a range that holds it on that side of the street. */
export function sameStreet(listing: string, target: string): { street: boolean; here: boolean } {
  const a = street(listing), b = street(target);
  const same = !!a && !!b && a.name === b.name && (!a.way || !b.way || a.way === b.way);
  return { street: same, here: same && b!.from >= a!.from && b!.from <= a!.to && b!.from % 2 === a!.from % 2 };
}

let shapes: { zip: string; shape: any }[] | null = null;
/** The report's own ZIP, and every Chicago ZIP that comes within reach of the point. */
export function zipsWithinReach(lat: number, lon: number, own: string): string[] {
  shapes ??= JSON.parse(fs.readFileSync(path.join(process.cwd(), "server/data/chicago_zcta.geojson"), "utf8")).features
    .map((shape: any) => ({ zip: String(shape.properties.ZCTA5CE10), shape }));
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

async function readSaved(zips: string[]): Promise<Map<string, Saved>> {
  try {
    const { rows } = await pool.query("SELECT cache_key, data FROM rentcast_cache WHERE cache_type = $1 AND cache_key = ANY($2::text[])", [TYPE, zips.map(key)]);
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
function refreshZip(zip: string, token: string): Promise<{ saved: Saved | null; pending: boolean }> {
  return withRentalCacheLock(key(zip), async (client) => {
    const held = await readRentalSource<Saved>(client, key(zip), TYPE);
    const save = async (saved: Saved) => { await writeRentalSource(client, key(zip), TYPE, saved); return saved; };
    const rest = { items: held?.items, total: held?.total, ts: held?.ts ?? 0 };
    if (held?.items && rentalCacheIsFresh("commercial", held.ts)) return { saved: held, pending: false };
    if ((held?.retryAfter ?? 0) > Date.now()) return { saved: held, pending: false };
    if (held?.run && Date.now() - held.run.at < RUN_LIMIT_MS) {
      try {
        const { status } = (await apify(`actor-runs/${held.run.id}`, token)).data;
        if (["FAILED", "ABORTED", "TIMED-OUT"].includes(status)) return { saved: await save({ ...rest, retryAfter: Date.now() + RETRY_MS }), pending: false };
        if (status !== "SUCCEEDED") return { saved: held, pending: true };
        const rows = await apify(`datasets/${held.run.dataset}/items?clean=true&limit=${MOST}`, token);
        const found = readZip(zip, Array.isArray(rows) ? rows : []);
        if (found) return { saved: await save({ ...found, ts: Date.now() }), pending: false };
        console.error(`[loopnet] ${zip}: ${Array.isArray(rows) ? rows.length : "no"} rows came back and none could be trusted`);
        return { saved: await save({ ...rest, retryAfter: Date.now() + EMPTY_RETRY_MS }), pending: false };
      } catch (error: any) {
        // The lookup itself may be fine. It is paid for, so keep it and ask again.
        console.error(`[loopnet] ${zip}:`, error?.message);
        return { saved: held, pending: true };
      }
    }
    try {
      const { data } = await apify(`acts/${ACTOR}/runs?maxTotalChargeUsd=${SPEND_CAP}&timeout=600&memory=1024`, token, {
        startUrls: [{ url: `https://www.loopnet.com/search/commercial-real-estate/chicago-il-${zip}/for-lease/` }],
        maxItems: MOST, includeListingDetails: true,
      });
      if (!data?.id || !data.defaultDatasetId) throw new Error("Apify gave no run");
      return { saved: await save({ ...rest, run: { id: data.id, dataset: data.defaultDatasetId, at: Date.now() } }), pending: true };
    } catch (error: any) {
      console.error(`[loopnet] ${zip}:`, error?.message);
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
