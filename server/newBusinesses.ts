import { titleCaseBusiness } from "../shared/businessLicenses";
import { parseAddresses } from "../shared/recordAddress";
import { businessType, RECENT_YEARS, type AreaOfBusinesses, type NewBusiness, type NewBusinesses, type OpeningKind, type YearOfBusinesses } from "../shared/newBusinesses";
import * as turf from "@turf/turf";
import fs from "fs";
import path from "path";
import { finder } from "./areaIndex";
import { DATA_DIR, onListChange, type KeptList } from "./keptLists";
import { mainStreetAt } from "./mainStreets";
import { getShared, putShared } from "./sharedCache";
import { milesBetween } from "./zoningCases/store";

const FIRST_YEAR = 2019;
/** One in eight renewals is issued more than 90 days after the old license ran out, so an expired license counts as ended only after this long. */
export const LATE_RENEWAL_DAYS = 180;

/** Licenses that are not a business opening its doors at a place: events, pop-ups, street sellers, vehicles, home businesses, garages. */
const NOT_A_PLACE = ["Pop-Up Retail User", "Pop-Up Food Est. User - Tier I", "Pop-Up Food Est. User - Tier II", "Pop-Up Food Est. User - Tier III", "Pop-Up Establishment Host - Tier I", "Pop-Up Establishment Host - Tier II", "Pop-Up Establishment Host - Tier III",
  "Special Event Food", "Special Event Liquor", "Indoor Special Event", "Class A - Indoor Special Event", "Itinerant Merchant, Class I", "Itinerant Merchant, Class II", "Peddler License", "Pharmaceutical Representative", "Raffles", "Valet Parking Operator", "Mobile Food License",
  "Shared Kitchen User (Long Term)", "Shared Kitchen User (Short Term)", "Food - Shared Kitchen - Supplemental", "Shared Housing Unit Operator", "Short Term Residential Rental Intermediary", "Towing - Tow Truck", "Private Booting Registration",
  "Commercial Garage", "Accessory Garage", "Commercial Passenger Vessel", "Explosives", "Affiliation", "License Manager", "Transportation Network Provider", "Scooter Sharing License", "Bicycle Messenger Service", "Taxicab Two-Way Dispatch Service License",
  "Navy Pier Kiosk License", "Emerging Business", "Heliports", "Fast-Track Business Sign Registration", "Caterer's Liquor License", "Home Occupation", "Home Repair", "Video Gaming Terminal", "Video Gaming Location"];
const NOT_A_PLACE_ACTIVITY = ["Vending Machines (Sodas, Candy, Chips)", "Automatic Food Vending Machine Business", "Private Scavenger Vehicle", "Employee of Expediter Service", "Junk Peddler", "Home Repair Services", "Home Repair / Handy Man Services",
  "Residential Construction / Minor Home Repair Services", "Heating, Ventilation and Air Conditioning Services - Residential", "Roof Repair and Installation", "Residential Landscaping Services", "Commercial Landscaping Services", "Snowplowing", "Excavation Services",
  "Fence Installation, Brick Patios, Retaining Walls, Cement Work In Residential Properties", "Residential Installation of Appliances / Blinds / Carpet", "Acquisition and Improvement of Land/Residential Buildings (Residential Real Estate Developer)",
  "Vacation Rental Building Containing Five or More Dwelling Units For Transient Occupancy", "Vacation Rental Building Containing Two to Four Dwelling Units For Transient Occupancy", "Placement of Non-Gambling Automatic Amusement Devices", "Distribution, Placing, Leasing or Sales of Automatic Amusement Devices", "Virtual Office Services"];
const quoted = (list: string[]) => list.map((v) => `'${v.replace(/'/g, "''")}'`).join(",");
const AT_A_PLACE = `license_description not in(${quoted(NOT_A_PLACE)}) AND (business_activity is null OR (business_activity not like '%(Home Based%' AND business_activity not in(${quoted(NOT_A_PLACE_ACTIVITY)})))`;

/** The same test for a record already in hand. */
export const isAtAPlace = (license: string, activity?: string) => !NOT_A_PLACE.includes(license)
  && (!activity || (!activity.includes("(Home Based") && !NOT_A_PLACE_ACTIVITY.includes(activity)));

export interface SiteRow { account_number: string; site_number: string; address: string; dba?: string; legal?: string; first: string; last?: string; renewed: string; does?: string; license?: string; lat?: string; lon?: string }
export interface LicenseRow { account_number: string; site_number: string; address: string; doing_business_as_name?: string; legal_name?: string; license_description: string; business_activity?: string; application_type: string; license_start_date: string }

interface Operator { units: Set<string>; type: string; accounts: Set<string>; names: Set<string>; name: string; first: string; last: string; renewed: string }
interface Place { street: string; lo: number; hi: number; address: string; lat: number; lon: number; miles: number; operators: Operator[] }

const day = (v?: string) => (v ?? "").slice(0, 10);
const activities = (r: LicenseRow) => (r.business_activity ?? "").split(" | ").map((a) => a.trim()).filter(Boolean);
export const nameKey = (v?: string) => (v ?? "").toUpperCase().replace(/&/g, " AND ").replace(/\b(INC|LLC|L L C|CORP|CORPORATION|CO|LTD|THE)\b\.?/g, " ").replace(/[^A-Z0-9]+/g, " ").trim();
const shift = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
const yearsBefore = (date: string, years: number) => `${Number(date.slice(0, 4)) - years}${date.slice(4)}`;

/**
 * Street number and street, with the suite apart. The City writes "325 N HOYNE AVE 2 C-228" (floor, then suite) and "2427 W CHICAGO AVE INSIDE CVS8740".
 * A floor alone does not name a space, so only a suite counts as a unit.
 */
export function spot(address: string): { street: string; lo: number; hi: number; unit: string } | null {
  const at = parseAddresses(address)[0];
  if (!at) return null;
  const after = address.toUpperCase().replace(/[.,#]/g, " ").replace(/\s+/g, " ").trim().match(/^[\d-]+ (?:[NSEW] )?.*?\b(?:AVE|ST|BLVD|RD|DR|PL|CT|LN|WAY|PKWY|TER|SQ|PLZ|HWY|BROADWAY)\b ?(.*)$/)?.[1] ?? "";
  const unit = after.replace(/^(?:\d{1,2}(?:ST|ND|RD|TH)?|FIRST|LL|BSMT|LOWER|UPPER|STE|SUITE|UNIT)\b ?/, "").replace(/\b(FL|FLR|FLOOR|STE|SUITE|UNIT)\b/g, "").replace(/[^A-Z0-9]/g, "");
  return { street: `${at.dir}|${at.name}|${at.suffix}`, lo: at.lo, hi: at.hi, unit };
}

/** Everyone ever licensed at each address. The same account or the same name at one address is one business, however many licenses or accounts it has had. */
export function placesFrom(rows: SiteRow[], lat: number, lon: number, radiusMi: number): Place[] {
  const streets = new Map<string, Place[]>();
  for (const row of [...rows].sort((a, b) => a.first < b.first ? -1 : 1)) {
    const la = Number(row.lat), lo = Number(row.lon), miles = milesBetween(lat, lon, la, lo), at = row.address ? spot(row.address) : null;
    if (!at || !row.first || !row.lat || !(miles <= radiusMi)) continue;
    const street = streets.get(at.street) ?? [];
    streets.set(at.street, street);
    let place = street.find((p) => p.lo <= at.hi && at.lo <= p.hi && p.lo % 2 === at.lo % 2);
    if (!place) street.push(place = { ...at, address: row.address, lat: la, lon: lo, miles, operators: [] });
    const names = [nameKey(row.dba), nameKey(row.legal)].filter((n) => n.length > 2);
    const first = day(row.first), last = day(row.last), renewed = day(row.renewed);
    let who = place.operators.find((o) => o.accounts.has(row.account_number) || names.some((n) => o.names.has(n)));
    if (!who) place.operators.push(who = { units: new Set(), type: "", accounts: new Set(), names: new Set(), name: "", first, last, renewed: "" });
    who.accounts.add(row.account_number);
    names.forEach((n) => who!.names.add(n));
    if (at.unit) who.units.add(at.unit);
    if (renewed >= who.renewed) { who.renewed = renewed; who.name = row.dba || row.legal || who.name; who.type = businessType((row.does ?? "").split(" | ").filter(Boolean), row.license ? [row.license] : []); }
    if (first < who.first) who.first = first;
    if (last > who.last) who.last = last;
  }
  return Array.from(streets.values()).flat();
}

/** Was the space unlicensed before, taken over from someone, or can the license history not say? */
export function openingKind(place: Pick<Place, "operators">, who: Operator): { kind: OpeningKind; before: { name: string; ended: string | null } | null; sharedWith: number } {
  const since = yearsBefore(who.first, RECENT_YEARS);
  const earlier = place.operators.filter((o) => o !== who && o.first < who.first && o.last >= since).sort((a, b) => a.last < b.last ? 1 : -1);
  const replaced = (o: Operator) => ({ kind: "replaced" as const, before: { name: titleCaseBusiness(o.name), ended: o.last < who.first ? o.last : null }, sharedWith: 0 });
  // The same suite is the same space, whoever else is in the building.
  const sameSuite = earlier.find((o) => Array.from(o.units).some((u) => who.units.has(u)) && o.renewed <= who.first);
  if (sameSuite) return replaced(sameSuite);
  const still = earlier.filter((o) => o.last >= who.first);
  // A license runs up to two years, so a business that left can still hold one. One earlier business of the same type that took out nothing since is the one replaced.
  // Offices and workshops often share a building, so their type proves nothing.
  if (still.length === 1 && still[0].type === who.type && !/^(Offices|Making)/.test(who.type) && still[0].renewed < who.first && !still[0].units.size && !who.units.size) return replaced(earlier.find((o) => o.first > still[0].first) ?? still[0]);
  if (still.length) return { kind: "unclear", before: null, sharedWith: still.length };
  return earlier.length ? replaced(earlier[0]) : { kind: "newLocation", before: null, sharedWith: 0 };
}

function yearly(places: Place[], today: string): YearOfBusinesses[] {
  const thisYear = Number(today.slice(0, 4)), settled = shift(today, -LATE_RENEWAL_DAYS);
  return Array.from({ length: thisYear - FIRST_YEAR + 1 }, (_, i) => {
    const year = FIRST_YEAR + i, end = `${year}-12-31`;
    const row: YearOfBusinesses = { year, newLocation: 0, replaced: 0, unclear: 0, ended: settled > end ? 0 : null, licensed: settled > end ? 0 : null, types: {} };
    for (const place of places) for (const who of place.operators) {
      if (who.first.startsWith(String(year)) && who.first <= today) {
        row[openingKind(place, who).kind]++;
        row.types[who.type] = (row.types[who.type] ?? 0) + 1;
      }
      if (row.ended !== null && who.last.startsWith(String(year))) row.ended++;
      if (row.licensed !== null && who.first <= end && who.last >= end) row.licensed++;
    }
    return row;
  });
}

/** The first-time licenses each business took out, oldest first, which also say what it is. */
function withIssued(places: Place[], recent: LicenseRow[]): Map<Operator, LicenseRow[]> {
  const byAccount = new Map<string, LicenseRow[]>(), found = new Map<Operator, LicenseRow[]>();
  for (const row of recent) {
    const all = activities(row);
    if (all.length && all.every((a) => /\(Home Based/.test(a) || NOT_A_PLACE_ACTIVITY.includes(a))) continue;
    const own = byAccount.get(row.account_number);
    if (own) own.push(row); else byAccount.set(row.account_number, [row]);
  }
  for (const place of places) for (const who of place.operators) {
    const rows = Array.from(who.accounts).flatMap((account) => byAccount.get(account) ?? []).filter((r) => {
      const at = spot(r.address);
      return !!at && at.street === place.street && at.lo <= place.hi && place.lo <= at.hi;
    }).sort((a, b) => a.license_start_date < b.license_start_date ? -1 : 1);
    if (!rows.length) continue;
    found.set(who, rows);
    who.type = businessType(rows.flatMap(activities), rows.map((r) => r.license_description));
  }
  return found;
}

/** The stretch of each main street among these places. A handful of businesses is too few to call a trend. */
function byStreet(places: Place[], today: string): AreaOfBusinesses[] {
  const streets = new Map<string, Place[]>();
  for (const place of places) {
    const name = mainStreetAt(place.address, place.lat, place.lon);
    if (name) streets.set(name, [...(streets.get(name) ?? []), place]);
  }
  const last = (a: AreaOfBusinesses) => a.years.filter((y) => y.licensed !== null).pop()?.licensed ?? 0;
  return Array.from(streets, ([name, own]) => ({ name, years: yearly(own, today) })).filter((a) => Math.max(...a.years.map((y) => y.licensed ?? 0)) >= 10).sort((a, b) => last(b) - last(a) || a.name.localeCompare(b.name));
}

export function buildNewBusinesses(lat: number, lon: number, radiusMi: number, sites: SiteRow[], recent: LicenseRow[], now = new Date()): NewBusinesses {
  const to = now.toISOString().slice(0, 10), from = yearsBefore(to, 1);
  const places = placesFrom(sites, lat, lon, radiusMi), issuedTo = withIssued(places, recent);
  const businesses: NewBusiness[] = [], existing: NewBusinesses["existing"] = [];
  for (const place of places) for (const who of place.operators) {
    const rows = (issuedTo.get(who) ?? []).filter((r) => day(r.license_start_date) > from && day(r.license_start_date) <= to);
    const isNew = who.first > from && who.first <= to;
    if (!rows.length) continue;
    const licenses = Array.from(new Set(rows.map((r) => r.license_description)));
    const at = { name: titleCaseBusiness(who.name), address: titleCaseBusiness(rows[rows.length - 1].address), distanceMi: Math.round(place.miles * 100) / 100 };
    if (!isNew) { if (rows.some((r) => r.application_type === "ISSUE")) existing.push({ ...at, licenses, licensed: day(rows[rows.length - 1].license_start_date) }); continue; }
    const does = Array.from(new Set(rows.flatMap(activities)));
    businesses.push({ ...at, lat: place.lat, lon: place.lon, licensed: who.first, ...openingKind(place, who), category: who.type, does, licenses,
      movedHere: rows[0]?.application_type === "C_LOC", mainStreet: mainStreetAt(place.address, place.lat, place.lon) });
  }
  const byDistance = (a: { distanceMi: number; licensed: string }, b: { distanceMi: number; licensed: string }) => a.distanceMi - b.distanceMi || (a.licensed < b.licensed ? 1 : -1);
  return { radiusMi, checkedAt: now.toISOString(), from, to, businesses: businesses.sort(byDistance), existing: existing.sort(byDistance),
    years: { half: yearly(places.filter((p) => p.miles <= 0.5), to), mile: yearly(places, to) },
    streets: { half: byStreet(places.filter((p) => p.miles <= 0.5), to), mile: byStreet(places, to) }, neighborhoods: neighborhoodsNear(lat, lon, radiusMi) };
}

async function licenses<T>(query: Record<string, string>, limit = 50_000): Promise<T[]> {
  const res = await fetch(`https://data.cityofchicago.org/resource/r5kz-chrr.json?${new URLSearchParams({ ...query, $limit: String(limit) })}`, { signal: AbortSignal.timeout(limit > 50_000 ? 180_000 : 40_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from the City license file`);
  const rows = await res.json();
  // A full page means there could be more, and a cut-off history would turn old businesses into new ones.
  if (!Array.isArray(rows) || rows.length >= limit) throw new Error("The City license file came back incomplete");
  return rows;
}

/** Every business at each site, with its first and last day. A canceled or revoked license ends on the day the City changed it, not on the date printed on it. */
const SITES = {
  $select: "account_number,site_number,address,doing_business_as_name as dba,legal_name as legal,min(license_start_date) as first,max(license_start_date) as renewed,max(case(license_status='AAI',expiration_date,true,license_status_change_date)) as last,max(business_activity) as does,max(license_description) as license,max(latitude) as lat,max(longitude) as lon",
  $group: "account_number,site_number,address,doing_business_as_name,legal_name", $having: `max(expiration_date)>='${FIRST_YEAR - RECENT_YEARS}-01-01'`,
};

const ISSUED = { $select: "account_number,site_number,address,doing_business_as_name,legal_name,license_description,business_activity,application_type,license_start_date" };
const FIRST_TIME = `application_type in('ISSUE','C_LOC') AND license_start_date>='${FIRST_YEAR}-01-01'`;

const FILE = "neighborhood_businesses.json";
interface Part extends AreaOfBusinesses { community: string }
interface Neighborhoods { generatedAt: string; communities: AreaOfBusinesses[]; parts: Part[] }
const features = (file: string): any[] => JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), "utf8")).features;
/** The two City maps: 98 neighborhoods, such as Wicker Park, and the 77 official community areas they sit in, such as West Town. */
const maps = () => ({
  neighborhoods: features("chicago_neighborhoods.geojson").map((shape) => ({ id: shape.properties.pri_neigh as string, shape })),
  communities: features("chicago_community_areas.geojson").map((shape) => ({ id: shape.properties.community as string, shape })),
});

/** Splits places by neighborhood within each community area. A neighborhood that only grazes another area along a shared street is counted whole in its own. */
export function byCommunity<T>(places: { item: T; neighborhood: string; community: string }[]): Map<string, Map<string, T[]>> {
  const held = new Map<string, Map<string, number>>();
  for (const p of places) {
    const own = held.get(p.neighborhood) ?? new Map<string, number>();
    held.set(p.neighborhood, own.set(p.community, (own.get(p.community) ?? 0) + 1));
  }
  const found = new Map<string, Map<string, T[]>>();
  for (const p of places) {
    const counts = Array.from(held.get(p.neighborhood)!).sort((a, b) => b[1] - a[1]), all = counts.reduce((sum, [, n]) => sum + n, 0);
    const community = held.get(p.neighborhood)!.get(p.community)! >= all * 0.05 ? p.community : counts[0][0];
    const parts = found.get(community) ?? new Map<string, T[]>();
    found.set(community, parts);
    const own = parts.get(p.neighborhood);
    if (own) own.push(p.item); else parts.set(p.neighborhood, [p.item]);
  }
  return found;
}

/** The whole city once a week, for everyone. */
export const NEIGHBORHOOD_BUSINESSES: KeptList = {
  key: "neighborhood-businesses-v3", files: [FILE], days: 7,
  build: async () => {
    const inCity = `latitude is not null AND ${AT_A_PLACE}`;
    const [rows, recent] = await Promise.all([licenses<SiteRow>({ ...SITES, $where: inCity }, 400_000), licenses<LicenseRow>({ ...ISSUED, $where: `${inCity} AND ${FIRST_TIME}` }, 200_000)]);
    if (rows.length < 60_000) throw new Error("The City license file came back short");
    const map = maps(), neighborhoodAt = finder(map.neighborhoods), communityAt = finder(map.communities), places = placesFrom(rows, 41.88, -87.63, 100);
    withIssued(places, recent);
    const split = byCommunity(places.flatMap((item) => {
      const neighborhood = neighborhoodAt(item.lon, item.lat), community = communityAt(item.lon, item.lat);
      return neighborhood && community ? [{ item, neighborhood, community }] : [];
    }));
    const now = new Date().toISOString(), today = now.slice(0, 10);
    const communities = Array.from(split, ([name, parts]) => ({ name, years: yearly(Array.from(parts.values()).flat(), today) }));
    const parts = Array.from(split).flatMap(([community, own]) => Array.from(own, ([name, list]) => ({ community, name, years: yearly(list, today) })));
    return { [FILE]: { generatedAt: now, source: "City of Chicago Business Licenses, Boundaries - Neighborhoods, Boundaries - Community Areas", communities, parts } };
  },
};
let kept: { counts: Neighborhoods; maps: ReturnType<typeof maps> } | null = null;
for (const file of [FILE, "chicago_neighborhoods.geojson", "chicago_community_areas.geojson"]) onListChange(file, () => { kept = null; });

const said = (name: string) => name === "Millenium Park" ? "Millennium Park" : name;
const areaName = (name: string) => name === "OHARE" ? "O'Hare" : name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

function neighborhoodsNear(lat: number, lon: number, radiusMi: number): NewBusinesses["neighborhoods"] {
  try { kept ??= { counts: JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")), maps: maps() }; } catch { return null; }
  const { counts, maps: map } = kept, at = [lon, lat];
  const here = map.communities.find((c) => turf.booleanPointInPolygon(at, c.shape))?.id, whole = counts.communities.find((c) => c.name === here);
  const own = map.neighborhoods.find((n) => turf.booleanPointInPolygon(at, n.shape))?.id;
  if (!whole) return null;
  // On the neighborhood map "West Town" is only what is left once Wicker Park and the others are taken out, so it is never given the whole area's name.
  const label = (part: Part) => {
    const alone = counts.parts.filter((p) => p.community === part.community).length === 1, split = counts.parts.filter((p) => p.name === part.name).length > 1;
    return part.name.toUpperCase() === part.community && !alone ? `Rest of ${areaName(part.community)}` : split && !alone ? `${said(part.name)} (part)` : said(part.name);
  };
  const latest = (a: AreaOfBusinesses) => a.years.filter((y) => y.licensed !== null).pop()?.licensed ?? 0;
  const parts = counts.parts.filter((p) => p.community === here).map((p) => ({ name: label(p), years: p.years, here: p.name === own }));
  const mile = turf.circle(at, radiusMi, { units: "miles" }), half = turf.circle(at, 0.5, { units: "miles" });
  const nearby = map.neighborhoods.filter((n) => turf.booleanIntersects(n.shape, mile)).flatMap((n) => counts.parts.filter((p) => p.name === n.id && p.community !== here).flatMap((p) => {
    const split = counts.parts.filter((o) => o.name === p.name).length > 1;
    const shape = split ? turf.intersect(turf.featureCollection([n.shape, map.communities.find((c) => c.id === p.community)!.shape])) : n.shape;
    if (!shape || !turf.booleanIntersects(shape, mile)) return [];
    const name = label(p), area = areaName(p.community);
    return [{ name: name.toUpperCase().includes(p.community) ? name : `${name}, ${area}`, years: p.years, half: turf.booleanIntersects(shape, half) }];
  }));
  return { checkedAt: counts.generatedAt, community: { name: areaName(whole.name), years: whole.years }, parts: parts.length > 1 ? parts.sort((a, b) => Number(b.here) - Number(a.here) || latest(b) - latest(a)) : [], nearby: nearby.sort((a, b) => latest(b) - latest(a)) };
}

const running = new Map<string, Promise<NewBusinesses>>();
/** One lookup a day per spot, shared by everyone. */
export async function getNewBusinesses(lat: number, lon: number, radiusMi = 1): Promise<NewBusinesses> {
  const key = `v8:${lat.toFixed(4)},${lon.toFixed(4)},${radiusMi}`;
  const kept = await getShared("new-businesses", key, 1).catch(() => null);
  if (kept) return kept.body as NewBusinesses;
  const active = running.get(key);
  if (active) return active;
  const work = (async () => {
    const near = `within_circle(location,${lat},${lon},${Math.ceil(radiusMi * 1609.344)}) AND ${AT_A_PLACE}`;
    const [sites, recent] = await Promise.all([
      licenses<SiteRow>({ ...SITES, $where: near }),
      licenses<LicenseRow>({ ...ISSUED, $where: `${near} AND ${FIRST_TIME}` }),
    ]);
    const body = buildNewBusinesses(lat, lon, radiusMi, sites, recent);
    await putShared("new-businesses", key, body).catch(() => undefined);
    return body;
  })().finally(() => running.delete(key));
  running.set(key, work);
  return work;
}
