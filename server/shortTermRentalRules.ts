import type { AreaCheck } from "../shared/officialAreas";
import type { ShortTermRentalRules } from "../shared/shortTermRental";
import { countyStreet, countyStreetNames } from "./countyStreet";
import { remember } from "./sharedCache";

const CITY = "https://data.cityofchicago.org";
const BUILDINGS = "7bzs-jsyj";
const PRECINCTS = "8eww-pamb";
/** Precinct lines by the years they were in force. Numbers were reused when the lines moved. */
const MAPS = { old: "nvke-umup", from2023: "6piy-vbxa", from2025: "i8fv-xe4b" } as const;
type Lines = Record<keyof typeof MAPS, string | null>;
/** The City redrew these lists for the new precincts from this date. Earlier rows use the old lines. */
const REDRAWN = "2023-09-01";

async function rows(dataset: string, params: Record<string, string>): Promise<any[]> {
  const res = await fetch(`${CITY}/resource/${dataset}.json?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`City data portal answered ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error("Unexpected reply");
  return data;
}

const pin10s = (text: string) => (text.match(/\d{2}-?\d{2}-?\d{3}-?\d{3}(?!\d{5,})/g) ?? []).map((p) => p.replace(/-/g, ""));
const spelled = (name: string) => name.toUpperCase().replace(/[^A-Z0-9 ]/g, "").replace(/\b0*(\d+)(?:ST|ND|RD|TH)\b/g, "$1").trim();

/** The building's parcel number, or its address where the parcel was renumbered since. */
export function listedBuilding(list: any[], pins: string[], address: string): any | null {
  const mine = new Set(pins.map((p) => p.replace(/\D/g, "").slice(0, 10)).filter((p) => p.length === 10));
  const street = countyStreet(address);
  const names = street ? countyStreetNames(street.name).map(spelled) : [];
  return list.find((row) => {
    if (pin10s(String(row.pin ?? "")).some((p) => mine.has(p))) return true;
    if (!street?.direction || !names.includes(spelled(String(row.street_name ?? "")))) return false;
    const suffix = String(row.street_type ?? "").toUpperCase();
    if (String(row.street_direction ?? "").toUpperCase()[0] !== street.direction || (suffix && street.suffix && suffix !== street.suffix)) return false;
    const [low, high = low] = (String(row.address_number ?? "").match(/\d+/g) ?? []).map(Number);
    const number = Number(street.houseNumber);
    // A range covers one side of the street.
    return number === low || (number > low && number <= high && high - low < 100 && number % 2 === low % 2);
  }) ?? null;
}

export type PrecinctAnswer = { status: "yes" | "no" | "unknown"; name?: string; since?: string; url?: string; olderOnly?: boolean };
export function restrictedPrecinct(list: any[], at: Lines, today: string): PrecinctAnswer {
  const inForce = list.filter((r) => r.ordinance_effective_date && r.ordinance_effective_date.slice(0, 10) <= today
    && !(r.repeal_ordinance_effective_date && r.repeal_ordinance_effective_date.slice(0, 10) <= today))
    .sort((a, b) => b.ordinance_effective_date.localeCompare(a.ordinance_effective_date));
  const is = (r: any, map: keyof Lines) => at[map] === `${Number(r.ward)}-${Number(r.precinct)}`;
  const day = (r: any) => r.ordinance_effective_date.slice(0, 10);
  const row = inForce.find((r) => day(r) >= "2025" ? is(r, "from2025") : day(r) >= REDRAWN && is(r, "from2023"));
  if (row) return { status: "yes", name: `Ward ${Number(row.ward)}, precinct ${Number(row.precinct)}`, since: day(row), url: row.enacting_ordinance?.url };
  if (!at.from2025 || !at.from2023) return { status: "unknown" };
  // The City never restated a few older restrictions for the new precincts, so neither answer is safe there.
  const redrawnWards = new Set(inForce.filter((r) => day(r) >= REDRAWN).map((r) => Number(r.ward)));
  const older = inForce.find((r) => day(r) < REDRAWN && !redrawnWards.has(Number(r.ward)) && (is(r, "old") || is(r, "from2023")));
  return older ? { status: "unknown", olderOnly: true, since: day(older), name: `Ward ${Number(older.ward)}, precinct ${Number(older.precinct)}`, url: older.enacting_ordinance?.url } : { status: "no" };
}

const precinctsAt = (lat: number, lon: number) => remember("str-precincts-at", [lat.toFixed(6), lon.toFixed(6)], DAYS, () => readPrecinctsAt(lat, lon), (at) => !!at.from2025);
async function readPrecinctsAt(lat: number, lon: number): Promise<Lines> {
  const found = await Promise.all((Object.keys(MAPS) as (keyof Lines)[]).map(async (map) => {
    const [hit] = await rows(MAPS[map], { $select: "ward,precinct", $where: `intersects(the_geom,'POINT(${lon} ${lat})')`, $limit: "1" });
    return [map, hit ? `${Number(hit.ward)}-${Number(hit.precinct)}` : null];
  }));
  return Object.fromEntries(found);
}

const DAYS = 3;
const buildings = () => remember("str-buildings", "list", DAYS, () => rows(BUILDINGS, {
  $select: "address_number,street_direction,street_name,street_type,pin,association_cooperative_or_owner,signed_date", $limit: "50000",
}), (list) => list.length > 1000);
const precincts = () => remember("str-precincts", "list", DAYS, () => rows(PRECINCTS, { $limit: "5000" }), (list) => list.length > 100);

/** Everything the rules need that does not depend on the parcel, so the page does not wait for it afterwards. */
export const getShortTermRulesAhead = (lat: number, lon: number) => Promise.all([buildings(), precincts(), precinctsAt(lat, lon)]);

async function check(source: string, dataset: string, run: () => Promise<Partial<AreaCheck> & { status: AreaCheck["status"] }>): Promise<AreaCheck> {
  const base = { source, sourceUrl: `${CITY}/d/${dataset}`, checkedAt: new Date().toISOString() };
  try { return { ...base, ...(await run()) }; }
  catch (err) {
    console.warn(`[shortTermRental] ${source} unavailable:`, (err as Error).message);
    return { ...base, status: "unknown" };
  }
}

const said = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

export async function getShortTermRentalRules(q: { lat: number; lon: number; pins: string[]; address: string }): Promise<ShortTermRentalRules> {
  const [building, precinct] = await Promise.all([
    check("City of Chicago House Share Prohibited Buildings List", BUILDINGS, async () => {
      const row = listedBuilding(await buildings(), q.pins, q.address);
      return row ? {
        status: "yes", name: row.association_cooperative_or_owner,
        detail: row.signed_date ? `Affidavit signed ${said(row.signed_date.slice(0, 10))}.` : undefined,
      } : { status: "no" };
    }),
    check("City of Chicago House Share Restricted Precincts", PRECINCTS, async () => {
      const [list, at] = await Promise.all([precincts(), precinctsAt(q.lat, q.lon)]);
      const { status, name, since, olderOnly } = restrictedPrecinct(list, at, new Date().toISOString().slice(0, 10));
      return {
        status, name,
        detail: olderOnly ? `${name} was restricted on ${said(since!)}, before the precinct lines moved. The City has not restated it.`
          : since ? `New or additional short-term rentals barred since ${said(since)}.` : undefined,
      };
    }),
  ]);
  return { building, precinct };
}
