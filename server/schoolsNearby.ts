import fs from "fs";
import path from "path";
import * as turf from "@turf/turf";
import { stateRatings } from "./schoolRatings";
import type { StateRating } from "../shared/schoolRating";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";

/**
 * Chicago Public Schools near an address, and the ones whose attendance area holds it.
 *
 * CPS publishes a new dataset, with a new id, for every school year. The newest of each kind is
 * looked up by name, because a fixed id quietly keeps answering with the year it was made for.
 *  - Locations say which schools are open. - Profiles add names, grades and enrollment.
 *  - Boundary maps say who has an attendance area. The yes/no field in the profiles is wrong for
 *    dozens of schools, so it is not used.
 * CPS stopped rating schools in 2023. The rating shown is the State's, from server/schoolRatings.ts.
 */
const CITY = "https://data.cityofchicago.org";
const FILE = "cps_schools.json";
type Level = "elementary" | "middle" | "high";
interface School { id: string; name: string; lat: number; lon: number; grades: string | null; students: number | null; levels: Level[] }
interface Zone { id: string; name: string; level: Level; grades: string; shape: any }
interface Years { locations: string; profiles: string; elementary: string; middle: string; high: string }

export interface CpsSchool { schoolId: string; name: string; gradesOffered: string; studentCount: number | null; attendanceBoundary: boolean; servesAddress: boolean; distanceMiles: number; /** Left out when the school was not matched to the State's list. */ stateRating?: StateRating | null }
export interface SchoolZone { schoolId: string; name: string; level: Level; grades: string; distanceMiles: number | null; stateRating?: StateRating | null }
export interface NearbySchoolsResult {
  /** The year of the State's ratings, or null when they could not be read. */
  ratingYear: number | null;
  elementary: CpsSchool[]; middle: CpsSchool[]; high: CpsSchool[];
  /** The neighborhood schools of this address, by level. */
  zones: SchoolZone[]; total: number; radiusMiles: number; dataSource: string; years: Years;
}

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from the City's school records`);
  return res.json();
}

const KINDS = {
  locations: /^Chicago Public Schools - School Locations SY(\d{4})$/i,
  profiles: /^Chicago Public Schools - School Profile Information SY(\d{4})$/i,
  elementary: /^Chicago Public Schools - Elementary (?:School )?Attendance Boundaries SY(\d{4})$/i,
  middle: /^Chicago Public Schools - Middle School Attendance Boundaries SY(\d{4})$/i,
  high: /^Chicago Public Schools - High School Attendance Boundaries SY(\d{4})$/i,
} as const;
type Kind = keyof typeof KINDS;

/** The newest dataset of one kind. "SY2627" is the 2026–27 school year. */
export function newestDataset(kind: Kind, listed: { id: string; name: string; type: string }[]): { id: string; year: string } | null {
  const found = listed.flatMap(({ id, name, type }) => {
    const sy = type === "dataset" ? name.trim().replace(/\s+/g, " ").match(KINDS[kind])?.[1] : null;
    return sy && (Number(sy.slice(0, 2)) + 1) % 100 === Number(sy.slice(2)) ? [{ id, sy }] : [];
  }).sort((a, b) => b.sy.localeCompare(a.sy))[0];
  return found ? { id: found.id, year: `20${found.sy.slice(0, 2)}–${found.sy.slice(2)}` } : null;
}

const NAMES: Record<Kind, string> = { locations: "School Locations", profiles: "School Profile Information", elementary: "Elementary Attendance Boundaries", middle: "Middle School Attendance Boundaries", high: "High School Attendance Boundaries" };
async function readKind(kind: Kind): Promise<{ year: string; rows: any[] }> {
  const q = new URLSearchParams({ domains: "data.cityofchicago.org", search_context: "data.cityofchicago.org", only: "datasets", limit: "100", q: `Chicago Public Schools ${NAMES[kind]}` });
  const listed = (await getJson(`${CITY}/api/catalog/v1?${q}`)).results.map((r: any) => r.resource);
  const newest = newestDataset(kind, listed);
  if (!newest) throw new Error(`no CPS ${NAMES[kind]} dataset found`);
  return { year: newest.year, rows: await getJson(`${CITY}/resource/${newest.id}.json?$limit=5000`) };
}

const text = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
const yes = (v: unknown) => v === true || v === "true" || v === "Y";
const schoolId = (v: unknown) => String(Math.trunc(Number(v)) || "");
const round = (c: any): any => (typeof c === "number" ? Math.round(c * 1e6) / 1e6 : c.map(round));

export function sortSchools(read: Record<Kind, { year: string; rows: any[] }>, generatedAt: string): Record<string, ListFile> {
  const profiles = new Map(read.profiles.rows.map((r) => [schoolId(r.school_id), r]));
  const schools: School[] = read.locations.rows.flatMap((r) => {
    const id = schoolId(r.school_id), p = profiles.get(id), [lat, lon] = [Number(r.lat), Number(r.long)];
    if (!id || !lat || !lon) return [];
    const category = text(p?.primary_category || r.grade_cat).toUpperCase();
    const elementary = category === "ES" || yes(p?.is_elementary_school), high = category === "HS" || yes(p?.is_high_school);
    const levels: Level[] = [...(elementary ? ["elementary" as const] : []), ...(high ? ["high" as const] : [])];
    return [{
      id, name: text(p?.long_name || r.short_name), lat, lon, grades: text(p?.grades_offered) || null,
      students: Number(p?.student_count_total) || null, levels: levels.length ? levels : ["middle"],
    }];
  });
  const byId = new Map(schools.map((s) => [s.id, s]));
  const zones: Zone[] = (["elementary", "middle", "high"] as const).flatMap((level) => read[level].rows.flatMap((r) => {
    const id = schoolId(r.school_id), grades = text(r.boundarygr).split(/\s*,\s*/).filter(Boolean);
    if (!id || !grades.length || !/Polygon$/.test(r.the_geom?.type ?? "")) return [];
    return [{ id, level, name: byId.get(id)?.name ?? text(r.short_name ?? r.school_nam), grades: grades.length > 1 ? `${grades[0]}–${grades.at(-1)}` : grades[0], shape: { type: r.the_geom.type, coordinates: round(r.the_geom.coordinates) } }];
  }));
  const count = (level: Level) => zones.filter((z) => z.level === level).length;
  if (schools.length < 550 || schools.filter((s) => s.grades).length < schools.length * 0.9) throw new Error(`only ${schools.length} usable CPS schools`);
  if (count("elementary") < 300 || count("high") < 40 || count("middle") < 5) throw new Error("the CPS boundary maps are incomplete");
  const years = Object.fromEntries((Object.keys(KINDS) as Kind[]).map((k) => [k, read[k].year]));
  return { [FILE]: { generatedAt, years, schools, zones } };
}

export const CPS_SCHOOLS: KeptList = {
  key: "cps-schools-v1", files: [FILE], days: 14,
  build: async () => {
    const kinds = Object.keys(KINDS) as Kind[];
    const read = await Promise.all(kinds.map(readKind));
    return sortSchools(Object.fromEntries(kinds.map((k, i) => [k, read[i]])) as Record<Kind, { year: string; rows: any[] }>, new Date().toISOString());
  },
};

interface Held { schools: School[]; zones: (Zone & { box: number[] })[]; years: Years }
let held: Held | null = null;
onListChange(FILE, () => { held = null; });
function load(): Held {
  if (held) return held;
  const { schools, zones, years } = JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8"));
  return held = { schools, years, zones: zones.map((z: Zone) => ({ ...z, box: turf.bbox(z.shape) })) };
}

function miles(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180, dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function getNearbySchools(lat: number, lon: number, radiusMiles = 1.5): Promise<NearbySchoolsResult> {
  const { schools, zones, years } = load();
  const holding = zones.filter((z) => lon >= z.box[0] && lat >= z.box[1] && lon <= z.box[2] && lat <= z.box[3] && turf.booleanPointInPolygon([lon, lat], z.shape));
  const serves = new Set(holding.map((z) => z.id)), bounded = new Set(zones.map((z) => z.id));
  const distance = new Map(schools.map((s) => [s.id, miles(lat, lon, s.lat, s.lon)]));
  const nearby = schools.filter((s) => distance.get(s.id)! <= radiusMiles).sort((a, b) => distance.get(a.id)! - distance.get(b.id)!);
  const ratings = stateRatings(), rated = (id: string) => (ratings?.byCps.has(id) ? { stateRating: ratings.byCps.get(id)! } : {});
  const list = (level: Level): CpsSchool[] => nearby.filter((s) => s.levels.includes(level)).map((s) => ({
    schoolId: s.id, name: s.name, gradesOffered: (s.grades ?? "").replace(/\s*,\s*/g, ", "), studentCount: s.students,
    attendanceBoundary: bounded.has(s.id), servesAddress: serves.has(s.id), distanceMiles: distance.get(s.id)!, ...rated(s.id),
  }));
  return {
    elementary: list("elementary"), middle: list("middle"), high: list("high"), total: nearby.length, radiusMiles, years, ratingYear: ratings?.year ?? null,
    zones: holding.map((z) => ({ schoolId: z.id, name: z.name, level: z.level, grades: z.grades, distanceMiles: distance.get(z.id) ?? null, ...rated(z.id) })),
    dataSource: "Chicago Public Schools (Chicago Data Portal)",
  };
}
