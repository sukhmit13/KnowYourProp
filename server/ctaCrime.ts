import fs from "fs";
import type { BusCount, BusCrime, CtaCrime } from "../shared/crime";
import { crimeGroup } from "./crimeGroup";
import { communityShapes, finder } from "./areaIndex";
import { ask, LAST_YEAR } from "./crimeFile";
import { RAIL_FILE } from "./ridershipRefresh";
import { remember } from "./sharedCache";
import { ctaBusStops, ctaRailStations, type RailStation } from "./transit";

/** The City's own words for the place. Car parks, tracks and buses are left out: they can be far from any station. */
export const AT_A_STATION = ["CTA STATION", "CTA PLATFORM", "CTA TRAIN", 'CTA "L" TRAIN'];
export const BUS_STOP = "CTA BUS STOP", ON_A_BUS = "CTA BUS";
/** Measured on the year to December 2026: 96% of station and platform reports and 90% of train reports are this close to a station. */
const REACH_MILES = 250 / 1609.344;
const NEARBY_MILES = 1, SHOWN = 2;

export interface CtaReport { block?: string; fbi_cd?: string; _location_description?: string; latitude?: string; longitude?: string }
export type Ridership = Record<string, { months: Record<string, { total: number }> }>;

function miles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180, a = Math.sin((lat2 - lat1) * rad / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lon2 - lon1) * rad / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(a));
}
const away = (s: RailStation, lat: number, lon: number) => Math.min(...s.points.map((p) => miles(p.lat, p.lon, lat, lon)));

/** Each report goes to its closest station only, so no report is counted at two. `stations` must be the ones inside Chicago: other cities' police are not in the file. */
export function stationCrime(lat: number, lon: number, reports: CtaReport[], stations: RailStation[], ridership: Ridership): Omit<CtaCrime, "busStops" | "bus"> {
  const months = Array.from(new Set(Object.values(ridership).flatMap((s) => Object.keys(s.months)))).sort().slice(-12);
  const counts = new Map(stations.map((s) => [s.id, { total: 0, onTrains: 0, violent: 0, property: 0 }]));
  for (const row of reports) {
    const y = Number(row.latitude), x = Number(row.longitude);
    if (!AT_A_STATION.includes(row._location_description ?? "") || !y || !x) continue;
    let best: RailStation | null = null, least = REACH_MILES;
    for (const s of stations) { const d = away(s, y, x); if (d <= least) { best = s; least = d; } }
    if (!best) continue;
    const c = counts.get(best.id)!, group = crimeGroup(String(row.fbi_cd ?? "").trim().toUpperCase());
    c.total++;
    if (row._location_description!.includes("TRAIN")) c.onTrains++;
    if (group !== "other") c[group]++;
  }
  // A station with a month missing was closed or renamed for part of the year, so it gets no rate.
  const riders = (id: string) => {
    const kept = months.map((m) => ridership[id]?.months[m]?.total);
    return months.length === 12 && kept.every((n) => typeof n === "number" && n > 0) ? kept.reduce((sum: number, n) => sum + n!, 0) : null;
  };
  const rate = (count: number, people: number) => Math.round(count / people * 1e7) / 10;
  const rated = stations.map((s) => ({ count: counts.get(s.id)!.total, riders: riders(s.id) })).filter((s): s is { count: number; riders: number } => s.riders != null);
  const all = rated.reduce((sum, s) => sum + s.riders, 0);
  // Compared before rounding, so two stations that only look equal are not treated as a tie.
  const lowerThan = (count: number, people: number) => {
    const higher = rated.filter((s) => s.count / s.riders > count / people).length;
    return rated.length > 1 ? Math.floor(higher / (rated.length - 1) * 100) : null;
  };
  return {
    stations: stations.map((s) => ({ s, d: away(s, lat, lon) })).filter(({ d }) => d <= NEARBY_MILES).sort((a, b) => a.d - b.d).slice(0, SHOWN).map(({ s, d }) => {
      const c = counts.get(s.id)!, people = riders(s.id);
      return { name: s.name, lines: s.lines, miles: Math.round(d * 100) / 100, ...c, riders: people, perMillion: people ? rate(c.total, people) : null, lowerThanPercent: people ? lowerThan(c.total, people) : null };
    }),
    city: all ? { perMillion: rate(rated.reduce((sum, s) => sum + s.count, 0), all), stations: rated.length } : null,
    ridersTo: months.length === 12 ? months[11] : null,
  };
}

/** One download a day, shared by every report. */
export async function fetchStationCrime(lat: number, lon: number): Promise<Omit<CtaCrime, "busStops" | "bus">> {
  const reports = await remember<CtaReport[]>("crime-dates", "cta-stations-v1", 1, async () => {
    const rows = await ask(LAST_YEAR, {
      select: "fbi_cd,_location_description,latitude,longitude",
      where: `_location_description in (${AT_A_STATION.map((p) => `'${p}'`).join(",")})`, limit: "50000",
    });
    // An empty answer means the City renamed the places, never that a year passed without a report.
    if (!rows.length || rows.length >= 50_000) throw new Error(`The City's crime file gave ${rows.length} station reports`);
    return rows;
  });
  const inChicago = finder(communityShapes());
  const stations = ctaRailStations().filter((s) => inChicago(s.points[0].lon, s.points[0].lat));
  if (!stations.length) throw new Error("CTA stations are not loaded yet");
  return stationCrime(lat, lon, reports, stations, JSON.parse(await fs.promises.readFile(RAIL_FILE, "utf8")));
}

// ── Buses and bus stops ──────────────────────────────────────────────
const QUARTER_MILE = 0.25;
/** "005XX N SAMPLE AVE" reads as "500 block of N Sample Ave". */
export function plainBlock(block: string): string | null {
  const m = block.trim().match(/^(\d+)X+ (.+)$/);
  return m && `${Number(m[1]) * 100} block of ${m[2].toLowerCase().replace(/(^| )([a-z])/g, (_, gap, letter) => gap + letter.toUpperCase())}`;
}
interface Placed { lat: number; lon: number; row: CtaReport }
const placed = (reports: CtaReport[]): Placed[] => reports
  .filter((r) => (r._location_description === BUS_STOP || r._location_description === ON_A_BUS) && Number(r.latitude) && Number(r.longitude))
  .map((row) => ({ lat: Number(row.latitude), lon: Number(row.longitude), row }));
const within = (lat: number, lon: number, reports: Placed[]) =>
  reports.filter((r) => Math.abs(r.lat - lat) < 0.004 && Math.abs(r.lon - lon) < 0.0055 && miles(r.lat, r.lon, lat, lon) <= QUARTER_MILE);

/** How many reports are within a quarter mile of each stop, fewest first. */
export function aroundEachStop(reports: CtaReport[], stops: { lat: number; lon: number }[]): number[] {
  const all = placed(reports);
  return stops.map((s) => within(s.lat, s.lon, all).length).sort((a, b) => a - b);
}
export function busCrime(lat: number, lon: number, reports: CtaReport[], everyStop: number[]): BusCrime {
  const near = within(lat, lon, placed(reports));
  const count = (place: string): BusCount => {
    const c = { total: 0, violent: 0, property: 0 };
    for (const { row } of near) if (row._location_description === place) {
      const group = crimeGroup(String(row.fbi_cd ?? "").trim().toUpperCase());
      c.total++;
      if (group !== "other") c[group]++;
    }
    return c;
  };
  const blocks = new Map<string, { block: string; atStops: number; onBuses: number }>();
  for (const { row } of near) {
    const block = plainBlock(row.block ?? "") ?? "Block not given", seen = blocks.get(block) ?? { block, atStops: 0, onBuses: 0 };
    seen[row._location_description === BUS_STOP ? "atStops" : "onBuses"]++;
    blocks.set(block, seen);
  }
  return {
    blocks: Array.from(blocks.values()).sort((a, b) => b.atStops + b.onBuses - a.atStops - a.onBuses || a.block.localeCompare(b.block)),
    atStops: count(BUS_STOP), onBuses: count(ON_A_BUS),
    // Rounded down, so a home level with the busiest stops is never said to have fewer.
    compared: everyStop.length ? {
      stops: everyStop.length, morePercent: Math.floor(everyStop.filter((n) => n > near.length).length / everyStop.length * 100),
      typical: everyStop[Math.floor((everyStop.length - 1) / 2)],
    } : null,
  };
}

let around: { reports: CtaReport[]; stops: { lat: number; lon: number }[]; counts: number[] } | null = null;
/** One download a day, shared by every report. */
export async function fetchBusCrime(lat: number, lon: number): Promise<BusCrime> {
  const reports = await remember<CtaReport[]>("crime-dates", "cta-buses-v2", 1, async () => {
    const rows = await ask(LAST_YEAR, {
      select: "block,fbi_cd,_location_description,latitude,longitude", where: `_location_description in ('${BUS_STOP}','${ON_A_BUS}')`, limit: "50000",
    });
    // An empty answer for either place means the City renamed it, never that a year passed without a report.
    if (rows.length >= 50_000 || [BUS_STOP, ON_A_BUS].some((p) => !rows.some((r) => r._location_description === p))) throw new Error(`The City's crime file gave ${rows.length} bus reports`);
    return rows;
  });
  const stops = ctaBusStops();
  if (around?.reports !== reports || around.stops !== stops) {
    // Other cities' police are not in the file.
    const inChicago = finder(communityShapes());
    around = { reports, stops, counts: aroundEachStop(reports, stops.filter((s) => inChicago(s.lon, s.lat))) };
  }
  return busCrime(lat, lon, reports, around.counts);
}
