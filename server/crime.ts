import fs from "fs";
import path from "path";
import type { AreaCrime, AreaRate, CrimeGroup, CrimeTally, NearbyCrime } from "../shared/crime";
import { COMMUNITY_AREA_NAMES } from "../shared/communityAreaNames";
import { communityProfiles } from "./communityProfile";
import { ask, HISTORY, LAST_YEAR } from "./crimeFile";
import { crimeGroup, VIOLENT } from "./crimeGroup";
import { BUS_STOP, fetchBusCrime, fetchStationCrime } from "./ctaCrime";
import { countyStreet, sameCountyStreet } from "./countyStreet";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";
import { remember } from "./sharedCache";

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
export function crimeLabel(code: string, type: string): string {
  if (VIOLENT[code]) return VIOLENT[code];
  if (code === "01B") return "Involuntary or reckless homicide";
  if (/^(ASSAULT|BATTERY)$/.test(type)) return `Simple ${type.toLowerCase()}`;
  return sentence(type || "Type not given");
}

// ── Around one address ───────────────────────────────────────────────
export { crimeGroup };
export interface CrimeReport { block?: string; fbi_cd?: string; _primary_decsription?: string; _location_description?: string }
export function tallyCrime(rows: CrimeReport[]): CrimeTally {
  const types = new Map<string, { type: string; group: CrimeGroup; count: number }>();
  const tally = { total: rows.length, violent: 0, property: 0, other: 0 };
  for (const row of rows) {
    const code = String(row.fbi_cd ?? "").trim().toUpperCase(), group = crimeGroup(code), type = crimeLabel(code, String(row._primary_decsription ?? "").trim());
    tally[group]++;
    const seen = types.get(type) ?? { type, group, count: 0 };
    seen.count++;
    types.set(type, seen);
  }
  return { ...tally, types: Array.from(types.values()).sort((a, b) => b.count - a.count || a.type.localeCompare(b.type)) };
}

/** The City hides house numbers ("028XX W WALNUT ST"), so the report's own block is matched by name, not by distance. */
export function onBlock(block: string, address: string): boolean {
  const wanted = countyStreet(address), parts = block.trim().match(/^(\d+)X+ (.+?)(?: (?:NB|SB|EB|WB|SD))?$/);
  if (!wanted || !parts || Number(parts[1]) !== Math.floor(Number(wanted.houseNumber) / 100)) return false;
  return sameCountyStreet(`${wanted.houseNumber} ${parts[2]}`, wanted) === "same";
}
export function blockName(address: string): string | null {
  const s = countyStreet(address);
  if (!s) return null;
  const words = [s.name, s.suffix].filter(Boolean).join(" ").toLowerCase().replace(/(^| )([a-z])/g, (_, gap, letter) => gap + letter.toUpperCase());
  return `${Math.floor(Number(s.houseNumber) / 100) * 100} block of ${[s.direction, words].filter(Boolean).join(" ")}`;
}

const MOST = 20_000;
export async function fetchNearbyCrime(lat: number, lon: number, address?: string | null): Promise<NearbyCrime> {
  const [rows, dates, stations, bus] = await Promise.all([
    ask(LAST_YEAR, { select: "block,fbi_cd,_primary_decsription,_location_description", where: `within_circle(location, ${lat}, ${lon}, 402.336)`, limit: String(MOST) }),
    remember("crime-dates", "last-year", 1, async () => {
      const [d] = await ask(LAST_YEAR, { select: "min(date_of_occurrence) as first,max(date_of_occurrence) as last" });
      if (!d?.first || !d?.last) throw new Error("The City's crime file gave no dates");
      return { from: String(d.first).slice(0, 10), to: String(d.last).slice(0, 10) };
    }),
    // The counts around the address stand on their own if the stations can't be checked.
    fetchStationCrime(lat, lon).catch((err) => { console.error("[crime] at CTA stations:", err?.message); return null; }),
    fetchBusCrime(lat, lon).catch((err) => { console.error("[crime] on CTA buses:", err?.message); return null; }),
  ]);
  if (rows.length >= MOST) throw new Error("More reports than one request returns");
  const name = address ? blockName(address) : null;
  return {
    ...dates, quarterMile: tallyCrime(rows), block: name ? { name, ...tallyCrime(rows.filter((r) => onBlock(String(r.block ?? ""), address!))) } : null,
    cta: stations && { ...stations, busStops: rows.filter((r) => r._location_description === BUS_STOP).length, bus },
  };
}

// ── Community areas ──────────────────────────────────────────────────
const FILE = "crime_by_area.json";
const FIRST_YEAR = 2019;
type Counts = { violent: number; property: number; all: number };
/** Every period is the same twelve months, so no year is compared with part of another. */
export interface CrimeByArea extends ListFile { periods: { from: string; to: string; areas: Record<string, Counts> }[] }

const day = (d: Date) => d.toISOString().slice(0, 10);
/** Twelve full months ending with the last month the City has finished, for each year back to 2019. */
export function crimePeriods(lastDate: string): { from: string; to: string; before: string }[] {
  const last = new Date(`${lastDate.slice(0, 10)}T00:00:00Z`);
  const nextDay = new Date(last.getTime() + 86_400_000);
  // `before` is the first day after the period.
  const year = nextDay.getUTCFullYear(), month = nextDay.getUTCMonth();
  const ends: number[] = [];
  const lastYear = new Date(Date.UTC(year, month, 0)).getUTCFullYear();
  for (let y = FIRST_YEAR; y <= lastYear; y++) ends.push(year - (lastYear - y));
  return ends.map((y) => {
    const before = new Date(Date.UTC(y, month, 1));
    return { from: day(new Date(Date.UTC(y - 1, month, 1))), to: day(new Date(before.getTime() - 86_400_000)), before: day(before) };
  });
}
export function countByArea(rows: { community_area?: string; fbi_code?: string; count: string }[]): Record<string, Counts> {
  const areas: Record<string, Counts> = {};
  for (const row of rows) {
    const id = Number(row.community_area), count = Number(row.count);
    if (!(id >= 1 && id <= 77) || !Number.isFinite(count)) continue;
    const area = areas[id] ??= { violent: 0, property: 0, all: 0 }, group = crimeGroup(String(row.fbi_code ?? "").trim().toUpperCase());
    area.all += count;
    if (group !== "other") area[group] += count;
  }
  if (Object.keys(areas).length !== 77) throw new Error(`The City's crime file covered ${Object.keys(areas).length} of 77 community areas`);
  return areas;
}
async function build(): Promise<Record<string, ListFile>> {
  const [{ last }] = await ask(HISTORY, { select: "max(date) as last" }, 60_000);
  const periods = crimePeriods(String(last));
  const done: CrimeByArea["periods"] = [];
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < periods.length) {
      const i = next++, { from, to, before } = periods[i];
      done[i] = { from, to, areas: countByArea(await ask(HISTORY, {
        select: "community_area,fbi_code,count(*) as count", where: `date >= '${from}' AND date < '${before}'`, group: "community_area,fbi_code", limit: "50000",
      }, 60_000)) };
    }
  }));
  return { [FILE]: { generatedAt: new Date().toISOString(), periods: done } as CrimeByArea };
}
export const CRIME_BY_AREA: KeptList = { key: "crime-by-area-v1", files: [FILE], days: 14, build };

let kept: CrimeByArea | null = null;
onListChange(FILE, () => { kept = null; });
const list = () => kept ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")) as CrimeByArea;

const plain = (name: string) => name.toUpperCase().replace(/[^A-Z]/g, "");
const change = (now: number, then: number) => then > 0 ? Math.round((now - then) / then * 100) : null;
const tenth = (n: number) => Math.round(n * 10) / 10;

export function areaCrime(name: string, { periods }: CrimeByArea, people: { dataYear: number; areas: { communityNumber: number; population: number }[] }): AreaCrime | null {
  const id = Object.keys(COMMUNITY_AREA_NAMES).find((n) => plain(COMMUNITY_AREA_NAMES[n]) === plain(name));
  const population = new Map(people.areas.map((a) => [String(a.communityNumber), a.population]));
  if (!id || !population.get(id)) return null;
  const now = periods[periods.length - 1], ids = Object.keys(now.areas).filter((n) => population.get(n));
  const residents = ids.reduce((sum, n) => sum + population.get(n)!, 0);
  const rate = (group: "violent" | "property"): AreaRate => {
    const per = (n: string) => now.areas[n][group] / population.get(n)! * 1000, count = now.areas[id][group];
    return {
      count, per1000: tenth(per(id)), cityPer1000: tenth(ids.reduce((sum, n) => sum + now.areas[n][group], 0) / residents * 1000),
      lowerThanPercent: Math.round(ids.filter((n) => per(n) > per(id)).length / ids.length * 100),
      sinceLastYear: periods.length > 1 ? change(count, periods[periods.length - 2].areas[id][group]) : null,
      since2019: change(count, periods[0].areas[id][group]),
    };
  };
  return {
    communityArea: COMMUNITY_AREA_NAMES[id], from: now.from, to: now.to,
    population: population.get(id)!, populationYear: people.dataYear, areas: ids.length,
    violent: rate("violent"), property: rate("property"), years: periods.map((p) => ({ to: p.to, count: p.areas[id].all })),
  };
}
export function fetchAreaCrime(name: string): AreaCrime | null {
  const people = communityProfiles();
  if (!people) throw new Error("Community area populations are unavailable");
  return areaCrime(name, list(), people);
}
