import fs from "fs";
import path from "path";
import type { AreaCrime, AreaRate, CrimeGroup, CrimeTally, NearbyCrime } from "../shared/crime";
import { COMMUNITY_AREA_NAMES } from "../shared/communityAreaNames";
import { communityProfiles } from "./communityProfile";
import { countyStreet, sameCountyStreet } from "./countyStreet";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";
import { remember } from "./sharedCache";

/**
 * Crimes reported to Chicago police.
 *
 * Violent and property follow the FBI code the City puts on every report, never the City's own type name:
 * "Battery" and "Assault" cover both the aggravated kind (violent) and the simple kind (neither).
 */
const VIOLENT: Record<string, string> = {
  "01A": "Homicide", "02": "Criminal sexual assault", "03": "Robbery", "04A": "Aggravated assault", "04B": "Aggravated battery",
};
const PROPERTY = new Set(["05", "06", "07", "09"]);
export const crimeGroup = (code: string): CrimeGroup => VIOLENT[code] ? "violent" : PROPERTY.has(code) ? "property" : "other";

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
export function crimeLabel(code: string, type: string): string {
  if (VIOLENT[code]) return VIOLENT[code];
  if (code === "01B") return "Involuntary or reckless homicide";
  if (/^(ASSAULT|BATTERY)$/.test(type)) return `Simple ${type.toLowerCase()}`;
  return sentence(type || "Type not given");
}

const CITY = "https://data.cityofchicago.org/resource";
/** Reports of the last year, block by block. The other file goes back to 2001 and carries the community area. */
const LAST_YEAR = "x2n5-8w5q", HISTORY = "ijzp-q8t2";
async function ask(file: string, query: Record<string, string>, ms = 30_000): Promise<any[]> {
  const params = new URLSearchParams(Object.entries(query).map(([k, v]) => [`$${k}`, v]));
  const res = await fetch(`${CITY}/${file}.json?${params}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from the City's crime file`);
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error("The City's crime file sent something unexpected");
  return rows;
}

// ── Around one address ───────────────────────────────────────────────
export interface CrimeReport { block?: string; fbi_cd?: string; _primary_decsription?: string }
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
  const [rows, dates] = await Promise.all([
    ask(LAST_YEAR, { select: "block,fbi_cd,_primary_decsription", where: `within_circle(location, ${lat}, ${lon}, 402.336)`, limit: String(MOST) }),
    remember("crime-dates", "last-year", 1, async () => {
      const [d] = await ask(LAST_YEAR, { select: "min(date_of_occurrence) as first,max(date_of_occurrence) as last" });
      if (!d?.first || !d?.last) throw new Error("The City's crime file gave no dates");
      return { from: String(d.first).slice(0, 10), to: String(d.last).slice(0, 10) };
    }),
  ]);
  if (rows.length >= MOST) throw new Error("More reports than one request returns");
  const name = address ? blockName(address) : null;
  return { ...dates, quarterMile: tallyCrime(rows), block: name ? { name, ...tallyCrime(rows.filter((r) => onBlock(String(r.block ?? ""), address!))) } : null };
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
