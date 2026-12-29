import fs from "fs";
import os from "os";
import path from "path";
import { createInterface } from "readline";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import { createInflateRaw } from "zlib";
import AdmZip from "adm-zip";
import * as turf from "@turf/turf";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";
import { busRouteNumber } from "../shared/transit";
import type { RideTo, Rides, RouteRides } from "../shared/gettingAround";

/**
 * How long a ride takes without a transfer, from the CTA's and Metra's own schedule files. Every trip on one ordinary
 * weekday is read once a month and boiled down to each route's stops and minutes, so a report looks nothing up online.
 */
const FILE = "transit_rides.json";
const FEEDS = { CTA: "https://www.transitchicago.com/downloads/sch_data/google_transit.zip", Metra: "https://schedules.metrarail.com/gtfs/schedule.zip" } as const;
type Agency = keyof typeof FEEDS;
type Row = Record<string, string>;
/** [name, lat, lon, City neighborhood or null, station's parent id] */
export type RideStop = [string, number, number, string | null];
/** One order of stops: indexes into the stop list, minutes from the first stop midday and at rush hour, then trips midday, at rush hour and all day. */
export interface Pattern { s: number[]; m: number[]; r: number[] | null; n: [number, number, number] }
export interface RideRoute { agency: Agency; kind: "rail" | "bus"; name: string; dir: string; patterns: Pattern[] }
export interface RideList extends ListFile { serviceDay: string; stops: RideStop[]; routes: RideRoute[] }

export function csvLine(line: string): string[] {
  if (!line.includes('"')) return line.split(",").map((v) => v.trim());
  const out: string[] = []; let now = "", quoted = false;
  for (const c of line) { if (c === '"') quoted = !quoted; else if (c === "," && !quoted) { out.push(now.trim()); now = ""; } else now += c; }
  return [...out, now.trim()];
}
function table(text: string, only?: string[]): Row[] {
  const [head, ...rows] = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  const keys = csvLine(head).map((k, i) => [k, i] as const).filter(([k]) => !only || only.includes(k));
  return rows.map((row) => { const v = csvLine(row); return Object.fromEntries(keys.map(([k, i]) => [k, v[i] ?? ""])); });
}
const seconds = (t: string) => { const [h, m, s] = t.split(":").map(Number); return h * 3600 + m * 60 + (s || 0); };
const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };

/** The Tuesday, Wednesday or Thursday in the next three weeks with the most trips, so a holiday is never taken for a normal day. */
export function ordinaryWeekday(calendar: Row[], exceptions: Row[], trips: Row[], from = new Date()): { day: string; services: Set<string> } {
  const perService = new Map<string, number>();
  for (const t of trips) perService.set(t.service_id, (perService.get(t.service_id) ?? 0) + 1);
  let best = { day: "", services: new Set<string>(), trips: 0 };
  for (let i = 1; i <= 21; i++) {
    const date = new Date(from.getTime() + i * 86_400_000), weekday = date.getUTCDay();
    if (weekday < 2 || weekday > 4) continue;
    const day = date.toISOString().slice(0, 10).replace(/-/g, ""), column = ["", "", "tuesday", "wednesday", "thursday"][weekday];
    const services = new Set(calendar.filter((c) => c[column] === "1" && c.start_date <= day && day <= c.end_date).map((c) => c.service_id));
    for (const e of exceptions) if (e.date === day) { if (e.exception_type === "1") services.add(e.service_id); else services.delete(e.service_id); }
    let count = 0;
    services.forEach((s) => { count += perService.get(s) ?? 0; });
    if (count > best.trips) best = { day, services, trips: count };
  }
  return best;
}

export interface Trip { route: string; dir: string; stops: string[]; times: number[] }
const MIDDAY = [10 * 3600, 16 * 3600], RUSH = [7 * 3600, 9 * 3600];
/** Trips that make the same stops become one pattern with the median minutes. */
export function patternsOf(trips: Trip[], index: (stop: string) => number): Map<string, Pattern[]> {
  const groups = new Map<string, Trip[]>();
  for (const t of trips) { const key = JSON.stringify([t.route, t.dir, t.stops]); const g = groups.get(key); if (g) g.push(t); else groups.set(key, [t]); }
  const out = new Map<string, Pattern[]>();
  groups.forEach((same) => {
    const [first] = same, within = ([a, b]: number[]) => same.filter((t) => { const at = t.times[t.times.length >> 1]; return at >= a && at < b; });
    const minutes = (some: Trip[]) => first.stops.map((_, i) => Math.round(median(some.map((t) => t.times[i] - t.times[0])) / 6) / 10);
    const mid = within(MIDDAY), rush = within(RUSH), key = `${first.route}|${first.dir}`;
    out.set(key, [...(out.get(key) ?? []), { s: first.stops.map(index), m: minutes(mid.length ? mid : same), r: rush.length ? minutes(rush) : null, n: [mid.length, rush.length, same.length] }]);
  });
  return out;
}

/** "Damen (Blue)" and "Clark/Lake (Inner Loop)" are read as the station's own name. */
const station = (name: string) => name.replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
/** The City's own neighborhood names, with its spelling slips put right and the arena's neighborhood told apart from the arena. */
const SAID: Record<string, string> = { "Millenium Park": "Millennium Park", "Mckinley Park": "McKinley Park", "Sauganash,Forest Glen": "Sauganash & Forest Glen", "Little Italy, UIC": "Little Italy & UIC", "United Center": "United Center area", Loop: "The Loop" };
type Places = (lat: number, lon: number) => string | null;
function neighborhoods(): Places {
  const map = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "chicago_neighborhoods.geojson"), "utf8"));
  const areas = map.features.map((f: any) => ({ f, box: turf.bbox(f), name: SAID[f.properties.pri_neigh] ?? String(f.properties.pri_neigh) }));
  return (lat, lon) => areas.find(({ f, box }: any) => lon >= box[0] && lon <= box[2] && lat >= box[1] && lat <= box[3] && turf.booleanPointInPolygon([lon, lat], f))?.name ?? null;
}

async function readFeed(agency: Agency, placeOf: Places, stops: RideStop[]): Promise<{ day: string; routes: RideRoute[] }> {
  const file = path.join(os.tmpdir(), `${agency}-${process.pid}-${Date.now()}.zip`);
  try {
    const res = await fetch(FEEDS[agency], { signal: AbortSignal.timeout(300_000) });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} from the ${agency} schedule`);
    await pipeline(Readable.fromWeb(res.body as any), fs.createWriteStream(file));
    const zip = new AdmZip(file);
    const read = (name: string) => { const entry = zip.getEntry(name); if (!entry) throw new Error(`${agency} schedule has no ${name}`); return entry; };
    const text = (name: string, only?: string[]) => table(read(name).getData().toString("utf8"), only);
    const trips = text("trips.txt", ["route_id", "service_id", "trip_id", "direction_id"]);
    const { day, services } = ordinaryWeekday(text("calendar.txt"), zip.getEntry("calendar_dates.txt") ? text("calendar_dates.txt") : [], trips);
    const wanted = new Map(trips.filter((t) => services.has(t.service_id)).map((t) => [t.trip_id, t] as const));
    // 5 million rows, 370 MB unpacked: read as a stream, and only this day's trips are kept.
    // Stops are kept as numbers: a piece of text cut from a line would hold the whole line in memory.
    const calls = new Map<string, number[]>(), stopNumber = new Map<string, number>(), stopIds: string[] = [];
    const numberOf = (id: string) => { let n = stopNumber.get(id); if (n == null) { n = stopIds.push(id) - 1; stopNumber.set(id, n); } return n; };
    const lines = createInterface({ input: Readable.from([read("stop_times.txt").getCompressedData()]).pipe(createInflateRaw()), crlfDelay: Infinity });
    let at: number[] | null = null;
    for await (const line of lines) {
      if (!at) { const head = csvLine(line.replace(/^\uFEFF/, "")); at = ["trip_id", "departure_time", "stop_id", "stop_sequence"].map((k) => head.indexOf(k)); if (at.includes(-1)) throw new Error(`${agency} stop times changed shape`); continue; }
      if (at[0] === 0 && line[0] !== '"' && !wanted.has(line.slice(0, line.indexOf(",")).trim())) continue;
      const v = csvLine(line), trip = wanted.get(v[at[0]]);
      if (!trip) continue;
      let known = calls.get(trip.trip_id);
      if (!known) calls.set(trip.trip_id, known = []);
      known.push(Number(v[at[3]]), numberOf(v[at[2]]), seconds(v[at[1]]));
    }
    const places = new Map(text("stops.txt").map((s) => [s.stop_id, s] as const)), index = new Map<string, number>();
    const indexOf = (id: string) => {
      const known = index.get(id);
      if (known != null) return known;
      const s = places.get(id)!, lat = Number(s.stop_lat), lon = Number(s.stop_lon);
      // A platform is called "Damen-O'Hare"; its station is just "Damen".
      stops.push([(places.get(s.parent_station) ?? s).stop_name, Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5, placeOf(lat, lon)]);
      index.set(id, stops.length - 1);
      return stops.length - 1;
    };
    const kinds = new Map(text("routes.txt").map((r) => [r.route_id, r] as const));
    const dayTrips: Trip[] = [];
    calls.forEach((flat, id) => {
      const trip = wanted.get(id)!, order = Array.from({ length: flat.length / 3 }, (_, i) => i * 3).sort((a, b) => flat[a] - flat[b]);
      const stopsHere = order.map((i) => stopIds[flat[i + 1]]), times = order.map((i) => flat[i + 2]);
      if (stopsHere.every((s) => places.has(s)) && times.every(Number.isFinite)) dayTrips.push({ route: trip.route_id, dir: trip.direction_id, stops: stopsHere, times });
    });
    const routes: RideRoute[] = [];
    patternsOf(dayTrips, indexOf).forEach((patterns, key) => {
      const [id, dir] = key.split("|"), r = kinds.get(id);
      if (!r) return;
      const kind = r.route_type === "3" ? "bus" as const : "rail" as const, long = r.route_long_name || r.route_short_name;
      if (kind === "rail") for (const p of patterns) for (const s of p.s) stops[s][0] = station(stops[s][0]);
      routes.push({ agency, kind, name: kind === "bus" ? `${r.route_short_name} ${long}` : long, dir, patterns });
    });
    console.log(`[rides] ${agency}: ${dayTrips.length} trips on ${day}`);
    if (dayTrips.length < (agency === "CTA" ? 10_000 : 300)) throw new Error(`${agency} schedule came back short: ${dayTrips.length} trips`);
    return { day, routes };
  } finally { fs.promises.unlink(file).catch(() => {}); }
}

export const TRANSIT_RIDES: KeptList = {
  key: "transit-rides-v1", files: [FILE], days: 30,
  build: async () => {
    const placeOf = neighborhoods(), stops: RideStop[] = [], routes: RideRoute[] = [];
    let serviceDay = "";
    for (const agency of ["CTA", "Metra"] as const) { const feed = await readFeed(agency, placeOf, stops); routes.push(...feed.routes); serviceDay ||= feed.day; }
    return { [FILE]: { generatedAt: new Date().toISOString(), serviceDay: serviceDay.replace(/(\d{4})(\d\d)(\d\d)/, "$1-$2-$3"), stops, routes } as RideList };
  },
};

const miles = (aLat: number, aLon: number, bLat: number, bLon: number) => Math.hypot((bLat - aLat) * 69.0, (bLon - aLon) * 69.172 * Math.cos(aLat * Math.PI / 180));
/** Airports sit inside a larger neighborhood, so the station names them. */
const AIRPORT: Record<string, string> = { "O'Hare": "O'Hare Airport", Midway: "Midway Airport", "O'Hare Transfer": "O'Hare Airport" }, LONGEST = 60;
const REACH = { bus: 0.5, rail: 1 };

/** Every route with a stop in walking range, and the neighborhoods it reaches without a transfer. */
export function ridesFrom(lat: number, lon: number, list: Pick<RideList, "stops" | "routes" | "serviceDay" | "generatedAt">): Rides {
  const far = list.stops.map((s) => miles(lat, lon, s[1], s[2]));
  const byRoute = new Map<string, RouteRides & { quick: Map<string, RideTo> }>();
  const home = new Set<string>();
  for (const route of list.routes) {
    // The closest stop with real service this way; a stop only a few trips a day use does not stand for the route.
    const served = new Map<number, [number, number, number]>();
    for (const p of route.patterns) p.s.slice(0, -1).forEach((s) => { if (far[s] <= REACH[route.kind]) { const n = served.get(s) ?? [0, 0, 0]; served.set(s, [n[0] + p.n[0], n[1] + p.n[1], n[2] + p.n[2]]); } });
    const most = Math.max(0, ...Array.from(served.values()).map((n) => n[2]));
    const from = Array.from(served.entries()).filter(([, n]) => n[2] >= most / 2).sort((a, b) => far[a[0]] - far[b[0]])[0];
    if (!from) continue;
    const [origin, trips] = from, reached = new Map<number, { mid: number; midN: number; rush: number; rushN: number; n: number }>();
    for (const p of route.patterns) {
      const i = p.s.indexOf(origin);
      if (i < 0) continue;
      const seen = new Set<number>();
      for (let j = i + 1; j < p.s.length; j++) {
        if (seen.has(p.s[j])) continue;
        seen.add(p.s[j]);
        // Midday trips set the time where there are any; otherwise all of the day's trips do.
        const w = trips[0] ? p.n[0] : p.n[2], g = reached.get(p.s[j]) ?? { mid: 0, midN: 0, rush: 0, rushN: 0, n: 0 };
        g.mid += (p.m[j] - p.m[i]) * w; g.midN += w;
        if (p.r) { g.rush += (p.r[j] - p.r[i]) * p.n[1]; g.rushN += p.n[1]; }
        reached.set(p.s[j], g);
      }
    }
    const key = `${route.agency}|${route.name}`;
    const row = byRoute.get(key) ?? { agency: route.agency, kind: route.kind, route: route.name, stop: list.stops[origin][0], miles: far[origin], everyMidday: null, everyRush: null, weekdayTrips: 0, to: [], quick: new Map() };
    if (far[origin] < row.miles) { row.miles = far[origin]; row.stop = list.stops[origin][0]; }
    const gap = (span: number, n: number) => n >= 4 ? Math.round(span / n) : null, less = (a: number | null, b: number | null) => a == null ? b : b == null ? a : Math.min(a, b);
    row.everyMidday = less(row.everyMidday, gap(360, trips[0])); row.everyRush = less(row.everyRush, gap(120, trips[1])); row.weekdayTrips = Math.max(row.weekdayTrips, trips[2]);
    if (list.stops[origin][3]) home.add(list.stops[origin][3]!);
    const usual = trips[0] || trips[2];
    reached.forEach((g, s) => {
      if (!g.midN || g.midN < usual * 0.4) return;
      const [name, , , hood] = list.stops[s];
      const add = (place: string) => {
        const ride = { place, at: name, midday: Math.max(1, Math.round(g.mid / g.midN)), rush: g.rushN ? Math.max(1, Math.round(g.rush / g.rushN)) : null };
        const known = row.quick.get(place);
        if (!known || ride.midday < known.midday) row.quick.set(place, ride);
      };
      const airport = route.kind === "rail" ? AIRPORT[name] : undefined;
      if (airport) add(airport); else if (hood) add(hood);
    });
    byRoute.set(key, row);
  }
  const routes = Array.from(byRoute.values()).map(({ quick, ...row }) => ({ ...row, miles: Math.round(row.miles * 100) / 100,
    to: Array.from(quick.values()).filter((t) => t.midday <= LONGEST && !home.has(t.place)).sort((a, b) => a.midday - b.midday || a.place.localeCompare(b.place)) }))
    .filter((r) => r.to.length)
    .sort((a, b) => Number(b.kind === "rail") - Number(a.kind === "rail") || Number(b.agency === "CTA") - Number(a.agency === "CTA") || a.miles - b.miles || (busRouteNumber(a.route) ?? "").localeCompare(busRouteNumber(b.route) ?? "", undefined, { numeric: true }));
  return { serviceDay: list.serviceDay, collected: list.generatedAt, routes };
}

let kept: RideList | null = null;
onListChange(FILE, () => { kept = null; });
export function nearbyRides(lat: number, lon: number): Rides | null {
  try { kept ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")) as RideList; } catch { return null; }
  return ridesFrom(lat, lon, kept);
}
