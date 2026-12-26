import fs from "fs";
import path from "path";
import * as turf from "@turf/turf";
import { titleCase } from "../shared/professionalRollUp";
import { restaurantKey } from "../shared/restaurantName";
import { DATA_DIR, type KeptList, type ListFile } from "./keptLists";

// The foundation publishes its winners only through a search page, with no download. Wikipedia keeps
// the same winners year by year. A winner is shown only where a current City license puts a business of
// that name, and the City had licensed that name there by the year of the award, so a closed
// restaurant, a later branch or an unrelated business with the same name is left out.
const FILE = "james_beard.json";
const CITY = "https://data.cityofchicago.org/resource";
const FOOD_LICENSES = "('Retail Food Establishment','Tavern','Consumption on Premises - Incidental Activity')";
/** The City's license history starts in 2002, so an older award asks only for a license from its first years. */
const FIRST_LICENSES = 2004;

export interface Award { year: number; category: string; to: string | null }
interface Win extends Award { restaurant: string }

const plain = (text: string) => text.replace(/<ref[^>]*\/>|<ref[\s\S]*?(<\/ref>|$)/g, "").replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/''+/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/** Wikipedia shortens some years: "Great Lakes Chef", "Service". */
function awardName(raw: string): string {
  const text = raw.replace(/\s*\([^)]*\)/g, "").replace(/\s*:\s*/g, ": ").trim();
  const region = text.match(/^(.+) Chef$/)?.[1];
  if (region && /^(Great Lakes|Midwest)$/.test(region)) return `Best Chef: ${region}`;
  if (text === "New Restaurant") return "Best New Restaurant";
  return /^(Restaurant|Chef|Service|Pastry Chef|Bar Program|Wine Service|Restaurateur)$/.test(text) ? `Outstanding ${text}` : text;
}

/** Chicago's restaurant and chef awards from one decade's page. Books, media and design awards are other lists. */
export function chicagoWins(page: string): Win[] {
  const wins: Win[] = [];
  let year = 0, restaurants = false;
  for (const line of page.replace(/<ref[^>/]*>[\s\S]*?<\/ref>/g, "").split("\n")) {
    const heading = line.match(/^(={2,4})\s*(.+?)\s*\1/);
    if (heading) {
      if (heading[1] === "==") { year = Number(heading[2].match(/^(\d{4}) awards/i)?.[1] ?? 0); restaurants = false; }
      else restaurants = /\bChef\b/i.test(heading[2]) && /\bRestaurant\b/i.test(heading[2]);
      continue;
    }
    if (!year || !restaurants || !line.startsWith("*")) continue;
    const text = plain(line.slice(1));
    // "Best Chef: Great Lakes (IL, IN) - Name, Place, Chicago", "Service: Place, Chicago", "Outstanding Bar, Place, Chicago"
    const split = text.match(/^(Best Chefs?: [^:]+?|[^:,]+?)\s*(?:\([^)]*\)\s*)?(?::| - |,)\s*(.+)$/);
    if (!split || /Design|Graphics|Humanitarian|Lifetime|Restaurateur/i.test(split[1])) continue;
    for (const winner of split[2].split(/;\s+(?!Chicago\b)|\s+AND\s+/)) {
      const place = winner.replace(/^\(tie\)\s*/i, "").match(/^(.+?)[,;]\s*Chicago\b/);
      if (!place) continue;
      const parts = place[1].split(/,\s*/);
      wins.push({ year, category: awardName(split[1]), restaurant: parts.pop()!, to: parts.join(", ") || null });
    }
  }
  return wins;
}

/** Chicago's rows in the table of America's Classics, whose last column is the year of the award. */
export function chicagoClassics(page: string): Win[] {
  return page.replace(/<ref[^>/]*>[\s\S]*?<\/ref>/g, "").split(/\n\|-/).flatMap(row => {
    const cells = row.split(/\n\|(?![-}+])/).slice(1).map(plain);
    const year = Number(cells[cells.length - 1]?.match(/^\d{4}/)?.[0]);
    return cells.length >= 5 && cells[2].startsWith("Chicago") && year ? [{ year, category: "America's Classic", restaurant: cells[0], to: null }] : [];
  });
}

export interface FoodLicense { doing_business_as_name?: string; legal_name?: string; address?: string; zip_code?: string; latitude?: string; longitude?: string; community_area_name?: string }
export interface PastLicense { doing_business_as_name?: string; legal_name?: string; latitude?: string; longitude?: string; address?: string; first?: string }

/** A license can name several places at one address: "FRONTERA GRILL/TOPOLOBAMPO/BAR SOTANO". */
const namesOn = (l: { doing_business_as_name?: string; legal_name?: string }) => {
  const trade = l.doing_business_as_name ?? "";
  return new Set([trade, ...trade.split("/"), l.legal_name ?? ""].map(restaurantKey).filter(Boolean));
};
const near = (a: { latitude?: string; longitude?: string }, b: { latitude?: string; longitude?: string }) =>
  Math.abs(Number(a.latitude) - Number(b.latitude)) < 0.0006 && Math.abs(Number(a.longitude) - Number(b.longitude)) < 0.0008;

/** Terminal counters carry the names of winners across town; the award went to the original. */
const atAirport = (l: FoodLicense) => /^11601 W TOUHY/i.test(l.address ?? "") || l.zip_code === "60666";
const building = (address: string | undefined) => (address ?? "").toUpperCase().replace(/\s+/g, " ").trim().match(/^\S+ [NSEW] \S+/)?.[0] ?? "";

/** Some licenses carry no map position; an earlier license for the same building supplies it. */
export const withPosition = (licenses: FoodLicense[], past: PastLicense[]) => licenses.flatMap(l => {
  if (l.latitude && l.longitude) return [l];
  const same = building(l.address) && past.find(p => p.latitude && p.longitude && building(p.address) === building(l.address));
  return same ? [{ ...l, latitude: same.latitude, longitude: same.longitude }] : [];
});

export function candidates(wins: Win[], licenses: FoodLicense[]): FoodLicense[] {
  const wanted = new Set(wins.flatMap(win => parts(win.restaurant)));
  return licenses.filter(l => !atAirport(l) && Array.from(namesOn(l)).some(key => wanted.has(key)));
}
/** One award can go to two places: "Frontera Grill and Topolobampo". */
const parts = (restaurant: string) => {
  const both = restaurant.split(/ and /);
  return [restaurant, ...(both.length > 1 ? both : [])].map(restaurantKey).filter(Boolean);
};

export function placeWinners(wins: Win[], open: FoodLicense[], past: PastLicense[], areaAt: (lat: number, lon: number) => string) {
  const places = new Map<string, any>();
  for (const win of wins) for (const written of [win.restaurant, ...(/ and /.test(win.restaurant) ? win.restaurant.split(/ and /) : [])]) {
    const key = restaurantKey(written);
    if (!key) continue;
    // A name of three words or more is one business wherever it is, so it may have moved since it won.
    const at = open.filter(l => namesOn(l).has(key) && (key.split(" ").length > 2 || past.some(p => near(p, l) && namesOn(p).has(key) && Number(p.first?.slice(0, 4)) <= Math.max(win.year, FIRST_LICENSES))));
    // Two addresses that both qualify leave no way to tell which one won.
    if (!at.length || at.some(l => !near(l, at[0]))) continue;
    const license = at[0];
    const place = places.get(key) ?? (() => {
      const [lat, lon] = [Number(license.latitude), Number(license.longitude)];
      const trade = (license.doing_business_as_name ?? "").split("/").map(s => s.trim());
      // The license can carry a newer name than the one that won.
      const today = trade.some(t => restaurantKey(t) === key) || restaurantKey(trade.join(" ")) === key ? null : /[a-z]/.test(trade[0]) ? trade[0] : titleCase(trade[0]);
      const address = titleCase((license.address ?? "").replace(/\s+/g, " ").trim().replace(/^(\d+)-\d+/, "$1").match(/^\S+ [NSEW] (?:.+? )?(?:ST|AVE|BLVD|RD|DR|PL|PKWY|CT|TER|HWY|LN|WAY|MARKET|BROADWAY)\b/i)?.[0] ?? license.address ?? "");
      return { name: today ?? written, wonAs: today ? written : null, address, zip: (license.zip_code ?? "").slice(0, 5), neighborhood: areaAt(lat, lon), lat, lon, awards: [] as Award[],
        googleUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${today ?? written}, ${address}, Chicago, IL`)}` };
    })();
    if (!place.awards.some((a: Award) => a.year === win.year && a.category === win.category)) place.awards.push({ year: win.year, category: win.category, to: win.to });
    places.set(key, place);
  }
  const restaurants = Array.from(places.values());
  for (const place of restaurants) place.awards.sort((a: Award, b: Award) => b.year - a.year);
  return restaurants.sort((a, b) => b.awards[0].year - a.awards[0].year || a.name.localeCompare(b.name));
}

async function page(title: string): Promise<string> {
  const res = await fetch(`https://en.wikipedia.org/w/index.php?${new URLSearchParams({ title, action: "raw" })}`, { headers: { "User-Agent": "property-report-site/1.0" }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Wikipedia HTTP ${res.status}`);
  return res.text();
}
async function city(dataset: string, params: Record<string, string>): Promise<any[]> {
  const res = await fetch(`${CITY}/${dataset}.json?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`City licenses HTTP ${res.status}`);
  return res.json();
}

async function build(): Promise<Record<string, ListFile>> {
  const wins: Win[] = [];
  const thisDecade = Math.floor(new Date().getFullYear() / 10) * 10;
  // One page at a time: Wikipedia turns away several requests at once.
  for (let decade = 1990; decade <= thisDecade; decade += 10) {
    const text = await page(`James Beard Foundation Award: ${decade}s`).catch(error => { if (decade === thisDecade && new Date().getFullYear() === decade) return ""; throw error; });
    wins.push(...chicagoWins(text));
    await new Promise(done => setTimeout(done, 2_000));
  }
  const classics = chicagoClassics(await page("List of James Beard America's Classics"));
  if (wins.length < 40 || classics.length < 4) throw new Error(`only ${wins.length} Chicago awards and ${classics.length} classics on Wikipedia`);
  wins.push(...classics);
  const licenses: FoodLicense[] = await city("uupf-x98q", {
    $select: "doing_business_as_name,legal_name,address,zip_code,latitude,longitude,community_area_name",
    $where: `city='CHICAGO' AND license_status='AAI' AND license_description in ${FOOD_LICENSES}`, $limit: "50000",
  });
  if (licenses.length < 5_000) throw new Error(`the City returned only ${licenses.length} food licenses`);
  const named = candidates(wins, licenses);
  const placed = named.filter(l => l.latitude && l.longitude), unplaced = named.filter(l => !l.latitude || !l.longitude);
  const owners = Array.from(new Set(unplaced.map(l => `'${(l.legal_name ?? "").replace(/'/g, "''")}'`)));
  const past: PastLicense[] = await city("r5kz-chrr", {
    $select: "doing_business_as_name,legal_name,address,latitude,longitude,min(license_start_date) as first", $group: "doing_business_as_name,legal_name,address,latitude,longitude", $limit: "5000",
    $where: `license_description in ${FOOD_LICENSES} AND (${[...Array.from(new Set(placed.map(l => `within_circle(location,${l.latitude},${l.longitude},50)`))), ...(owners.length ? [`legal_name in (${owners.join(",")})`] : [])].join(" OR ")})`,
  });
  const areas = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "chicago_community_areas.geojson"), "utf8"));
  const areaAt = (lat: number, lon: number) => titleCase(areas.features.find((f: any) => turf.booleanPointInPolygon([lon, lat], f))?.properties.community ?? "");
  const restaurants = placeWinners(wins, withPosition(named, past), past, areaAt);
  if (restaurants.length < 12) throw new Error(`only ${restaurants.length} James Beard winners matched a current license`);
  return { [FILE]: { generatedAt: new Date().toISOString(), latestAward: Math.max(...wins.map(w => w.year)), restaurants } };
}

export const JAMES_BEARD: KeptList = { key: "james-beard-v1", files: [FILE], days: 14, build };
export { build as buildJamesBeard };
export type { Win };
