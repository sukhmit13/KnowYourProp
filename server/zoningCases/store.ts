import fs from "fs";
import path from "path";
import { gunzipSync } from "zlib";
import { sql } from "drizzle-orm";
import { db } from "../db";
import { anyMatch, parseAddresses, pointInRings } from "./address";
import type { Outcome, ZoningCase } from "./sources";
import type { Filer, SimilarCases, WardFilings } from "@shared/zoningFilings";

const SNAPSHOT = path.join(process.cwd(), "server/data/zoning_cases.json.gz");

export async function saveCases(cases: ZoningCase[], at: string): Promise<void> {
  for (let i = 0; i < cases.length; i += 1000) {
    const rows = cases.slice(i, i + 1000).map((c) => ({ record: c.record, kind: c.kind, year: c.year, ward: c.wardFiled ?? c.ward, address: c.address, lat: c.lat, lon: c.lon, body: c }));
    await db.execute(sql`INSERT INTO zoning_cases (record, kind, year, ward, address, lat, lon, body, updated_at)
      SELECT record, kind, year, ward, address, lat, lon, body, ${at}::timestamptz
      FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r(record text, kind text, year int, ward int, address text, lat real, lon real, body jsonb)
      ON CONFLICT (record) DO UPDATE SET kind = EXCLUDED.kind, year = EXCLUDED.year, ward = EXCLUDED.ward, address = EXCLUDED.address,
        lat = EXCLUDED.lat, lon = EXCLUDED.lon, body = EXCLUDED.body, updated_at = EXCLUDED.updated_at
      WHERE zoning_cases.updated_at <= EXCLUDED.updated_at`);
  }
}

export async function removeCases(records: string[]): Promise<void> {
  if (records.length) await db.execute(sql`DELETE FROM zoning_cases WHERE record IN (SELECT jsonb_array_elements_text(${JSON.stringify(records)}::jsonb))`);
}

let ready: Promise<void> | null = null;
/** Creates the table and loads the copy that ships with the site. Rows updated since then are kept. */
export function ensureCases(): Promise<void> {
  ready ??= (async () => {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS zoning_cases (record text PRIMARY KEY, kind text NOT NULL, year integer NOT NULL, ward integer,
      address text, lat real, lon real, body jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS zoning_cases_ward ON zoning_cases (kind, year, ward)`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS zoning_cases_place ON zoning_cases (lat, lon)`);
    if (!fs.existsSync(SNAPSHOT)) return;
    const { builtAt, cases } = JSON.parse(gunzipSync(fs.readFileSync(SNAPSHOT)).toString("utf8")) as { builtAt: string; cases: ZoningCase[] };
    const have: any = await db.execute(sql`SELECT count(*)::int AS n FROM zoning_cases WHERE updated_at >= ${builtAt}::timestamptz`);
    if (have.rows[0].n < cases.length) {
      await saveCases(cases, builtAt);
      await db.execute(sql`DELETE FROM zoning_cases WHERE updated_at < ${builtAt}::timestamptz`);
    }
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

/** Lists that only count cases leave out the drawn outlines and the applicants' words, which are most of the size. */
export async function casesWhere(where: ReturnType<typeof sql>, outlines = false): Promise<ZoningCase[]> {
  await ensureCases();
  const r: any = await db.execute(sql`SELECT ${outlines ? sql`body` : sql`body - 'shape' - 'statement' AS body`} FROM zoning_cases WHERE ${where}`);
  return r.rows.map((x: any) => x.body);
}
/** Rezonings and Board cases filed near a point since a year, with the applicant's own words but not the outlines. */
export async function casesNear(lat: number, lon: number, miles: number, sinceYear: number): Promise<ZoningCase[]> {
  await ensureCases();
  const dLat = miles / 69, dLon = miles / (69.17 * Math.cos(lat * Math.PI / 180));
  const r: any = await db.execute(sql`SELECT body - 'shape' AS body FROM zoning_cases WHERE year >= ${sinceYear}
    AND lat BETWEEN ${lat - dLat} AND ${lat + dLat} AND lon BETWEEN ${lon - dLon} AND ${lon + dLon}`);
  return r.rows.map((x: any) => x.body);
}
async function lastUpdated(): Promise<string> {
  const r: any = await db.execute(sql`SELECT max(updated_at) AS at FROM zoning_cases`);
  return new Date(r.rows[0].at).toISOString();
}

// ── Who files in a ward ──────────────────────────────────────────────
const count = (cases: ZoningCase[], outcome: Outcome) => cases.filter((c) => c.outcome === outcome).length;

export function filers(cases: ZoningCase[]): Filer[] {
  const people = new Map<string, { firm: string | null; cases: ZoningCase[] }>();
  for (const c of cases) {
    if (c.nameStatus !== "named") continue;
    // Two attorneys on one application each filed it. A firm stands alone only when no person is named.
    for (const name of c.attorney ? c.attorney.split("; ") : [c.firm!]) {
      const entry = people.get(name) ?? { firm: null, cases: [] };
      if (c.attorney && c.firm) entry.firm = c.firm;
      entry.cases.push(c);
      people.set(name, entry);
    }
  }
  return Array.from(people, ([name, { firm, cases: own }]) => ({
    name, firm, cases: own.length, granted: count(own, "granted"), denied: count(own, "denied"), withdrawn: count(own, "withdrawn"),
    continued: count(own, "continued"), passed: count(own, "passed"),
    last: own.map((c) => c.filed ?? c.decided ?? String(c.year)).sort().pop()!,
  })).sort((a, b) => b.cases - a.cases || b.last.localeCompare(a.last));
}

/** The first year of the rolling five-year window. */
export const windowStart = (now = new Date()) => now.getFullYear() - 5;

export function summarize(ward: number, since: number, updatedAt: string, cases: ZoningCase[]): WardFilings {
  const zba = cases.filter((c) => c.kind === "zba" && !c.record.endsWith("-A"));
  const rez = cases.filter((c) => c.kind === "rezoning");
  const special = zba.filter((c) => c.record.endsWith("-S"));
  const status = (list: ZoningCase[], s: string) => list.filter((c) => c.nameStatus === s).length;
  return {
    ward, since, updatedAt,
    zba: {
      total: zba.length, granted: count(zba, "granted"), denied: count(zba, "denied"), withdrawn: count(zba, "withdrawn"), continued: count(zba, "continued"),
      named: status(zba, "named"), self: status(zba, "self"), special: { total: special.length, granted: count(special, "granted") }, people: filers(zba),
    },
    rezonings: {
      total: rez.length, passed: count(rez, "passed"), named: status(rez, "named"), self: status(rez, "self"), alderman: status(rez, "alderman"),
      unread: rez.length - status(rez, "named") - status(rez, "self") - status(rez, "alderman"), people: filers(rez),
    },
  };
}

export async function wardFilings(ward: number, since = windowStart()): Promise<WardFilings> {
  const own = await casesWhere(sql`ward = ${ward} AND year >= ${since}`);
  const result = summarize(ward, since, await lastUpdated(), own);
  const thin = (part: { total: number; people: Filer[] }) => part.total < 10 || part.people.length < 3;
  if (thin(result.zba) || thin(result.rezonings)) {
    const city = summarize(0, since, result.updatedAt, await casesWhere(sql`year >= ${since}`));
    result.city = {
      ...(thin(result.zba) ? { zba: city.zba.people.slice(0, 10) } : {}),
      ...(thin(result.rezonings) ? { rezonings: city.rezonings.people.slice(0, 10) } : {}),
    };
  }
  // The union of both sort orders, so either button on the page has its ten.
  const both = (people: Filer[]) => {
    const recent = new Set([...people].sort((a, b) => b.last.localeCompare(a.last)).slice(0, 10));
    return people.filter((p, i) => i < 10 || recent.has(p));
  };
  result.zba.people = both(result.zba.people);
  result.rezonings.people = both(result.rezonings.people);
  return result;
}

// ── Similar special uses the Board has decided ───────────────────────
/** The words the docket uses for a use. A use without an entry shows no comparison rather than a loose one. */
const DOCKET_WORDS: Record<string, RegExp> = {
  "Hotel / Motel": /\bHOTEL|MOTEL/, "Bed and Breakfast": /BED AND BREAKFAST|BED & BREAKFAST/,
  "Tavern / Bar": /^(?!.*PATIO).*TAVERN/, "Liquor Store (Package Goods)": /LIQUOR STORE|PACKAGE GOODS|PACKAGED? LIQUOR/,
  "Drive-Through Facility": /DRIVE[- ]?(THR|IN)/, "Gas Station": /GAS ?-?STATION|(?<!GAS )FILLING STATION/, "Car Wash": /CAR ?WASH/,
  "Cannabis Dispensary": /CANNABIS.*(DISPENS|RETAIL)|DISPENS.*CANNABIS/, "Currency Exchange": /CURRENCY EXCHANGE/, "Pawn Shop": /PAWN/,
  "Payday / Consumer Loan": /PAY ?DAY|CONSUMER LOAN/, "Day Care Center": /DAY ?-?CARE/, "Religious Assembly (Church, Temple, Mosque)": /CHURCH|RELIGIOUS|TEMPLE|MOSQUE|SYNAGOGUE/,
  "Hair Salon / Barbershop": /BARBER|HAIR SALON|BEAUTY SALON/, "Nail Salon": /NAIL SALON/, "Spa / Massage": /MASSAGE/, "Body Art Services (Tattoo, Piercing)": /TATTOO|BODY ART|PIERCING/,
  "Parking Lot (Non-Accessory)": /NON-?ACC\w* PARKING/, "Funeral Home": /FUNERAL/, "School (Private K-12)": /^(?!.*(DRIVING|PARKING)).*SCHOOL/,
  "Residential Care Home": /COMMUNITY HOME|RESIDENTIAL CARE/, "Emergency Shelter": /(TRANSITIONAL|EMERGENCY|HOMELESS|BED) SHELTER/, "Outdoor Storage (Accessory)": /OUTDOOR STORAGE/,
  "Wireless Telecommunications Facility": /WIRELESS|CELL TOWER|MONOPOLE/, "Animal Hospital / Veterinary": /ANIMAL HOSPITAL|VETERINAR/, "Kennel (Indoor Only)": /KENNEL|ANIMAL BOARDING/,
  "Recycling Facility (Class II-III)": /CLASS (II|III|2|3) RECYCL/,
};

export const milesBetween = (lat1: number, lon1: number, lat2: number, lon2: number) =>
  Math.hypot((lon1 - lon2) * Math.cos((lat1 * Math.PI) / 180) * 69.17, (lat1 - lat2) * 69.05);

export function pickSimilar(use: string, lat: number, lon: number, since: number, cases: ZoningCase[]): SimilarCases | null {
  const words = DOCKET_WORDS[use];
  if (!words) return null;
  // "Convert hotel to residential" asks for homes, not a hotel.
  const asked = (c: ZoningCase) => (c.description ?? "").toUpperCase().replace(/CONVERT\w*\s.*?\s(?=TO\b)/, "");
  const found = cases.filter((c) => c.record.endsWith("-S") && c.lat != null && c.lon != null && words.test(asked(c)));
  if (!found.length) return null;
  const nearest = found.map((c) => ({
    record: c.record, address: c.address ?? "", description: c.description!, outcome: c.outcome, year: c.year, miles: milesBetween(lat, lon, c.lat!, c.lon!),
  })).sort((a, b) => a.miles - b.miles).slice(0, 5);
  return { total: found.length, granted: count(found, "granted"), since, nearest };
}
export async function similarCases(use: string, lat: number, lon: number, since = windowStart()): Promise<SimilarCases | null> {
  return DOCKET_WORDS[use] ? pickSimilar(use, lat, lon, since, await casesWhere(sql`kind = 'zba' AND year >= ${since}`)) : null;
}

// ── Everything recorded at an address ────────────────────────────────
export interface Place { address: string; lat?: number | null; lon?: number | null }
/** A case is this lot's when its address range covers it, or the lot sits inside the area the city drew for the case. */
export function isAt(c: ZoningCase, place: Place): "address" | "map" | null {
  if (anyMatch(c.address, place.address)) return "address";
  return c.shape && place.lat != null && place.lon != null && pointInRings([place.lon, place.lat], c.shape) ? "map" : null;
}
export async function casesAt(places: Place[]): Promise<{ found: ZoningCase; by: "address" | "map" }[]> {
  const found = new Map<string, { found: ZoningCase; by: "address" | "map" }>();
  for (const place of places) {
    const street = parseAddresses(place.address)[0]?.name;
    const near = place.lat != null && place.lon != null
      ? sql`(lat BETWEEN ${place.lat - 0.02} AND ${place.lat + 0.02} AND lon BETWEEN ${place.lon - 0.02} AND ${place.lon + 0.02})` : sql`false`;
    for (const c of await casesWhere(sql`${near} OR upper(address) LIKE ${`%${street ?? "(no street)"}%`}`, true)) {
      const by = isAt(c, place);
      if (by && !found.has(c.record)) found.set(c.record, { found: c, by });
    }
  }
  return Array.from(found.values());
}
/** Filings citywide since the window opened that name this attorney or firm. */
export async function citywideCount(name: string, since = windowStart()): Promise<number> {
  const r: any = await db.execute(sql`SELECT count(*)::int AS n FROM zoning_cases WHERE year >= ${since} AND body->>'nameStatus' = 'named'
    AND (body->>'attorney' = ${name} OR ${name} = ANY(string_to_array(body->>'attorney', '; ')) OR (body->>'attorney' IS NULL AND body->>'firm' = ${name}))`);
  return r.rows[0].n;
}
/** How far back each source goes, for the coverage note. */
export async function coverage(): Promise<{ council: number; map: number; board: number; updatedAt: string }> {
  await ensureCases();
  const r: any = await db.execute(sql`SELECT min(year) FILTER (WHERE kind = 'zba') AS board, min(year) FILTER (WHERE kind = 'rezoning' AND record LIKE 'Map change%') AS map,
    min(year) FILTER (WHERE kind = 'rezoning' AND record NOT LIKE 'Map change%') AS council FROM zoning_cases`);
  return { ...r.rows[0], updatedAt: await lastUpdated() };
}

/** Attorneys by ward and citywide for the discovery page: Zoning Board cases in the rolling window. */
export async function attorneyRankings(search: string) {
  const since = windowStart();
  const plain = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  const wanted = plain(search);
  const cases = (await casesWhere(sql`kind = 'zba' AND year >= ${since}`)).filter((c) => !c.record.endsWith("-A"));
  const list = (own: ZoningCase[], top: number) => {
    const people = filers(own).filter((p) => p.cases >= 2 && (!wanted || plain(p.name).includes(wanted) || wanted.includes(plain(p.name))));
    return (wanted ? people : people.slice(0, top)).map((p) => ({
      name: p.name, totalCases: p.cases, approvedCount: p.granted, deniedCount: p.denied,
      mostRecentCaseDate: p.last.slice(0, 10),
    }));
  };
  const byWard = Array.from({ length: 50 }, (_, i) => {
    const own = cases.filter((c) => c.ward === i + 1);
    return { ward: i + 1, topAttorneys: list(own, 3), totalCases: own.length };
  }).filter((w) => w.topAttorneys.length).sort((a, b) => b.totalCases - a.totalCases);
  return { indexBuilt: cases.length > 0, since, byWard: byWard.slice(0, 20), citywide: list(cases, 10), totalCityCases: cases.length };
}
