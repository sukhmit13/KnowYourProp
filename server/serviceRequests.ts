import fs from "fs";
import path from "path";
import { blockName, onBlock } from "./crime";
import { countyStreet, sameCountyStreet } from "./countyStreet";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";
import { remember } from "./sharedCache";
import { REQUEST_TOPICS, type AgainstHomes, type NearbyRequests, type RequestTopic } from "../shared/serviceRequests";

/**
 * 311 reports of water, sewers, rats and dumping near an address.
 *
 * Every count is of different addresses, not calls: one rat address in Chicago had 36 requests in a year. That also makes the
 * City's duplicate mark unnecessary. Canceled requests are left out.
 */
const REQUESTS = "https://data.cityofchicago.org/resource/v6vf-nfxy.json", PARCELS = "https://datacatalog.cookcountyil.gov/resource/pabr-t5kh.json";
const FIRST_YEAR = 2019, QUARTER_MILE = 402.336, MOST = 100_000;
const TOPIC_OF = new Map(REQUEST_TOPICS.flatMap((t) => t.types.map((type) => [type, t.id] as [string, RequestTopic])));
const quoted = (types: string[]) => types.map((t) => `'${t.replace(/'/g, "''")}'`).join(",");

export interface RequestRow { sr_type?: string; street_address?: string; created_date?: string; latitude?: string; longitude?: string }
async function ask(url: string, query: Record<string, string>, ms: number): Promise<any[]> {
  const res = await fetch(`${url}?${new URLSearchParams(Object.entries({ ...query, limit: String(MOST) }).map(([k, v]) => [`$${k}`, v]))}`, { signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error(`${new URL(url).host} sent something unexpected`);
  if (rows.length >= MOST) throw new Error("More rows than one request returns");
  return rows;
}
const placeOf = (r: RequestRow) => String(r.street_address ?? "").toUpperCase().replace(/\s+/g, " ").trim() || (r.latitude && r.longitude ? `${Number(r.latitude).toFixed(4)},${Number(r.longitude).toFixed(4)}` : "");
const dayOf = (r: RequestRow) => String(r.created_date ?? "").slice(0, 10);
const yearBefore = (day: string) => `${Number(day.slice(0, 4)) - 1}${day.slice(4)}`;

// ── What a Chicago home usually has around it ────────────────────────
/**
 * The same quarter-mile count around a sample of homes: every residential parcel numbered 017 on its tax block, about 10,000
 * homes across the city. `homes[key][count]` is how many of them have that many addresses around them.
 */
export interface HomesAround extends ListFile { sample: number; surgeDays: string[]; homes: Record<RequestTopic | "basementSince2019", number[]> }
const FILE = "service_requests_by_home.json";

/** Counts different addresses within a quarter mile of each spot, using a grid so only nearby points are measured. */
export function countAround(spots: { lat: number; lon: number }[], points: { lat: number; lon: number }[], meters = QUARTER_MILE): number[] {
  const LAT = 111_320, LON = LAT * Math.cos(41.85 * Math.PI / 180), cell = (v: number, scale: number) => Math.floor(v * scale / meters);
  const grid = new Map<string, { lat: number; lon: number }[]>();
  for (const p of points) {
    const key = `${cell(p.lat, LAT)},${cell(p.lon, LON)}`, here = grid.get(key);
    if (here) here.push(p); else grid.set(key, [p]);
  }
  return spots.map((s) => {
    let count = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++)
      for (const p of grid.get(`${cell(s.lat, LAT) + a},${cell(s.lon, LON) + b}`) ?? []) if (Math.hypot((p.lat - s.lat) * LAT, (p.lon - s.lon) * LON) <= meters) count++;
    return count;
  });
}
const tally = (counts: number[]) => { const homes: number[] = []; for (const c of counts) homes[c] = (homes[c] ?? 0) + 1; return Array.from(homes, (h) => h ?? 0); };
const pointsOf = (rows: RequestRow[]) => {
  const seen = new Map<string, { lat: number; lon: number }>();
  for (const r of rows) if (r.latitude && r.longitude && !seen.has(placeOf(r))) seen.set(placeOf(r), { lat: Number(r.latitude), lon: Number(r.longitude) });
  return Array.from(seen.values());
};
/** Days with at least 20 times the usual number of basement reports. */
export function surgeDays(rows: RequestRow[]): string[] {
  const days = new Map<string, number>();
  for (const r of rows) days.set(dayOf(r), (days.get(dayOf(r)) ?? 0) + 1);
  const sorted = Array.from(days.values()).sort((a, b) => a - b), usual = sorted[Math.floor(sorted.length / 2)] ?? 0;
  return Array.from(days.entries()).filter(([, count]) => usual > 0 && count >= usual * 20).map(([d]) => d).sort();
}

export const REQUESTS_BY_HOME: KeptList = {
  key: "service-requests-by-home-v1", files: [FILE], days: 14,
  build: async () => {
    const now = new Date().toISOString(), from = yearBefore(now.slice(0, 10)), select = "street_address,created_date,latitude,longitude";
    const [homes, basement, ...others] = await Promise.all([
      ask(PARCELS, { select: "lat,lon", where: `year=${now.slice(0, 4)} AND pin like '%0170000' AND class like '2%' AND chicago_community_area_name is not null AND lat is not null` }, 90_000)
        // The County opens a new year some weeks into January.
        .then((rows) => rows.length ? rows : ask(PARCELS, { select: "lat,lon", where: `year=${Number(now.slice(0, 4)) - 1} AND pin like '%0170000' AND class like '2%' AND chicago_community_area_name is not null AND lat is not null` }, 90_000)),
      ask(REQUESTS, { select, where: `sr_type in(${quoted(REQUEST_TOPICS[0].types)}) AND status!='Canceled' AND created_date>='${FIRST_YEAR}-01-01'` }, 90_000),
      ...REQUEST_TOPICS.slice(1).map((t) => ask(REQUESTS, { select, where: `sr_type in(${quoted(t.types)}) AND status!='Canceled' AND created_date>'${from}'` }, 90_000)),
    ]);
    const spots = homes.map((h) => ({ lat: Number(h.lat), lon: Number(h.lon) }));
    if (spots.length < 5_000 || [basement, ...others].some((rows) => rows.length < 500)) throw new Error("The City or County sent too few rows");
    const around = (rows: RequestRow[]) => tally(countAround(spots, pointsOf(rows)));
    const file: HomesAround = {
      generatedAt: now, sample: spots.length, surgeDays: surgeDays(basement),
      homes: {
        basement: around(basement.filter((r) => dayOf(r) > from)), basementSince2019: around(basement),
        ...Object.fromEntries(others.map((rows, i) => [REQUEST_TOPICS[i + 1].id, around(rows)])),
      } as HomesAround["homes"],
    };
    return { [FILE]: file };
  },
};
let kept: HomesAround | null = null;
onListChange(FILE, () => { kept = null; });
function homesAround(): HomesAround | null {
  try { return kept ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")) as HomesAround; }
  catch { return null; }
}
export function against(homes: number[] | undefined, count: number): AgainstHomes | null {
  const all = homes?.reduce((sum, h) => sum + h, 0) ?? 0;
  if (!homes || !all) return null;
  const share = (part: number[]) => Math.min(99, Math.floor(part.reduce((sum, h) => sum + h, 0) / all * 100));
  return { fewerAt: share(homes.slice(0, count)), moreAt: share(homes.slice(count + 1)) };
}

// ── Around one address ───────────────────────────────────────────────
export function buildNearbyRequests(rows: RequestRow[], address: string | null, now: string, list: HomesAround | null): NearbyRequests {
  const to = now.slice(0, 10), from = yearBefore(to), wanted = address ? countyStreet(address) : null, name = address ? blockName(address) : null;
  const years = Array.from({ length: Number(to.slice(0, 4)) - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
  const places = (some: RequestRow[]) => new Set(some.map(placeOf).filter(Boolean)).size;
  // onBlock reads the "028XX W SAMPLE ST" form the crime file uses.
  const sameBlock = (r: RequestRow) => { const at = String(r.street_address ?? "").match(/^(\d+) (.+)$/); return !!at && !!address && onBlock(`${Math.floor(Number(at[1]) / 100)}XX ${at[2]}`, address); };
  const of = (id: RequestTopic) => rows.filter((r) => TOPIC_OF.get(r.sr_type ?? "") === id);
  const basement = of("basement"), surge = new Set(list?.surgeDays ?? []);
  const here = new Map<string, { id: RequestTopic; date: string }>();
  if (wanted) for (const r of rows) {
    const id = TOPIC_OF.get(r.sr_type ?? "");
    if (id && sameCountyStreet(String(r.street_address ?? ""), wanted) === "same") here.set(`${id} ${dayOf(r)}`, { id, date: dayOf(r) });
  }
  const months = new Map<string, RequestRow[]>();
  for (const r of basement) months.set(dayOf(r).slice(0, 7), [...(months.get(dayOf(r).slice(0, 7)) ?? []), r]);
  const peak = Array.from(months.entries()).map(([month, some]) => ({ month, count: places(some) })).sort((a, b) => b.count - a.count || b.month.localeCompare(a.month))[0];
  return {
    checkedAt: now, from, to, blockName: name, years, sample: list?.sample ?? null,
    topics: REQUEST_TOPICS.map(({ id }) => {
      const all = of(id), lately = all.filter((r) => dayOf(r) > from), near = places(lately);
      return { id, near, block: name ? places(lately.filter(sameBlock)) : null, compared: against(list?.homes[id], near), byYear: years.map((y) => places(all.filter((r) => dayOf(r).startsWith(String(y))))) };
    }),
    here: Array.from(here.values()).sort((a, b) => b.date.localeCompare(a.date)),
    basement: { near: places(basement), compared: against(list?.homes.basementSince2019, places(basement)), surge: list ? places(basement.filter((r) => surge.has(dayOf(r)))) : null, peak: peak?.month ?? null },
  };
}

/** One lookup a day per address, shared by everyone. */
export async function getNearbyRequests(lat: number, lon: number, address: string | null): Promise<NearbyRequests> {
  const { rows, at } = await remember("service-requests-v1", [lat.toFixed(5), lon.toFixed(5)], 1, async () => ({
    at: new Date().toISOString(),
    rows: await ask(REQUESTS, {
      select: "sr_type,street_address,created_date,latitude,longitude",
      where: `within_circle(location, ${lat}, ${lon}, ${QUARTER_MILE}) AND created_date>='${FIRST_YEAR}-01-01' AND status!='Canceled' AND sr_type in(${quoted(Array.from(TOPIC_OF.keys()))})`,
    }, 25_000) as RequestRow[],
  }));
  return buildNearbyRequests(rows, address, at, homesAround());
}
