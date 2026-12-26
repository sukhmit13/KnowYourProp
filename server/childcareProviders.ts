import fs from "fs";
import path from "path";
import { load } from "cheerio";
import { CHICAGO_ZIPS } from "../shared/chicagoZips";
import { communityAreaAt } from "./incentiveFit";
import { normalizeCommunity } from "./iecamRefresh";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";

/**
 * Every daycare the State of Illinois licenses in Chicago, with its licensed daytime capacity.
 *
 * The State's provider lookup page has an Export button that returns its whole current list. The
 * list has addresses but no map points, so the Census Bureau's address service places them, and the
 * County's address points place the few it cannot.
 *
 * Family daycares are people's homes. This file is public, so for those it keeps only the area,
 * a rounded point and the slots: never a name, street address or phone number.
 */
const LOOKUP = "https://sunshine.dcfs.illinois.gov/Content/Licensing/Daycare/ProviderLookup.aspx";
const GEOCODER = "https://geocoding.geo.census.gov/geocoder/locations/addressbatch";
const COUNTY_POINTS = "https://datacatalog.cookcountyil.gov/resource/78yw-iddh.json";
const FILE = "childcare_providers.json";

interface Place { zip: string; area: string | null; lat: number | null; lon: number | null; slots: number }
export interface Center extends Place { name: string; address: string; ages: string; olderOnly: boolean }
export interface Providers { checked: string; centers: Center[]; homes: Place[] }

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = "", quoted = false;
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

/** The fields the page itself sends when its Export button is pressed. */
export function exportForm(html: string): URLSearchParams {
  const $ = load(html), form = new URLSearchParams();
  $("form input[name]").each((_, el) => { if (!/^(submit|button|image)$/i.test($(el).attr("type") ?? "")) form.set($(el).attr("name")!, $(el).attr("value") ?? ""); });
  const button = $("input[type=submit][value=Export]").attr("name");
  if (!button || !form.get("__VIEWSTATE")) throw new Error("the State's daycare lookup page has no Export button");
  form.set(button, "Export");
  return form;
}

export interface Licensed { id: string; name: string; street: string; city: string; zip: string; home: boolean; ages: string; slots: number }
/** Surrendered and revoked licenses are left out. Every other status is still allowed to operate. */
const NOT_OPERATING = /\((RL|SC|SI)\)/;
export function licensedInChicago(csv: string): Licensed[] {
  const [head, ...rows] = parseCsv(csv);
  const at = (name: string) => { const i = head.indexOf(name); if (i < 0) throw new Error(`the State's daycare list has no ${name} column`); return i; };
  const [id, name, street, city, zip, type, ages, slots, status] = ["ProviderID", "DoingBusinessAs", "Street", "City", "Zip", "FacilityType", "DayAgeRange", "DayCapacity", "Status"].map(at);
  const unknown = rows.find((r) => r.length > 1 && !/^(DCC|DCH|GDC)$/.test(r[type]));
  if (unknown) throw new Error(`the State's daycare list has a new facility type "${unknown[type]}"`);
  return rows.filter((r) => r.length > 1 && !NOT_OPERATING.test(r[status]) && (CHICAGO_ZIPS.includes(r[zip].slice(0, 5)) || /^CHICAGO$/i.test(r[city].trim())))
    .map((r) => ({ id: r[id], name: r[name].trim(), street: r[street].trim(), city: r[city].trim(), zip: r[zip].slice(0, 5), home: r[type] !== "DCC", ages: r[ages].trim(), slots: Number(r[slots]) || 0 }));
}

/** True when the youngest child the license allows is 5 or older. */
export const olderOnly = (ages: string) => { const m = ages.match(/^(\d+)Y /); return !!m && Number(m[1]) >= 5; };

interface Point { lat: number; lon: number; zip: string }
async function retry<T>(run: () => Promise<T>): Promise<T> {
  for (let left = 3; ; left--) try { return await run(); } catch (err) { if (!left) throw err; await new Promise((r) => setTimeout(r, 1500)); }
}
async function censusPoints(list: Licensed[]): Promise<Map<string, Point>> {
  const parts = Array.from({ length: Math.ceil(list.length / 250) }, (_, i) => list.slice(i * 250, i * 250 + 250));
  const found = new Map<string, Point>();
  const next = async () => {
    for (let part = parts.shift(); part; part = parts.shift()) {
      const body = part.map((p) => [p.id, p.street.replace(/[",]|#.*$/g, " ").trim(), p.city, "IL", p.zip].map((v) => `"${v}"`).join(",")).join("\n");
      const text = await retry(async () => {
        const form = new FormData();
        form.set("benchmark", "Public_AR_Current");
        form.set("addressFile", new Blob([body], { type: "text/csv" }), "addresses.csv");
        const res = await fetch(GEOCODER, { method: "POST", body: form, signal: AbortSignal.timeout(15_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status} from the Census address service`);
        return res.text();
      });
      for (const [id, , match, , address, point] of parseCsv(text)) {
        const [lon, lat] = (point ?? "").split(",").map(Number);
        if (match === "Match" && lat && lon) found.set(id, { lat, lon, zip: address.slice(-5) });
      }
    }
  };
  await Promise.all(Array.from({ length: 5 }, next));
  return found;
}
/** "3480 N LAKE SHORE DR" becomes 3480, N and LAKE SHORE, which is how the County files it. */
export function streetParts(street: string): { number: string; dir: string; name: string } | null {
  const m = street.toUpperCase().replace(/[.#].*$/, "").match(/^(\d+)(?:-\d+)?\s+(N|S|E|W)(?:ORTH|OUTH|AST|EST)?\s+(.+?)(?:\s+(?:AVE(?:NUE)?|ST(?:REET)?|BLVD|DR(?:IVE)?|RD|ROAD|PL(?:ACE)?|CT|PKWY|TER))?\s*$/);
  return m ? { number: m[1], dir: m[2], name: m[3] } : null;
}
async function countyPoint(p: Licensed): Promise<Point | null> {
  const s = streetParts(p.street);
  if (!s) return null;
  const like = s.name.replace(/'/g, "''").replace(/^SAINT /, "ST ");
  const where = `add_number='${s.number}' AND lst_predir='${s.dir}' AND (st_name='${s.name.replace(/'/g, "''")}' OR st_name='${like}' OR st_name like '%${like}')`;
  const rows = await retry(async () => {
    const res = await fetch(`${COUNTY_POINTS}?${new URLSearchParams({ $where: where, $select: "lat,long,post_code", $limit: "50" })}`, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} from the County address points`);
    return await res.json() as Array<{ lat: string; long: string; post_code: string }>;
  });
  const hit = rows.find((r) => r.post_code === p.zip);
  return hit ? { lat: Number(hit.lat), lon: Number(hit.long), zip: p.zip } : null;
}

export function sortProviders(list: Licensed[], points: Map<string, Point>, generatedAt: string): Record<string, ListFile> {
  const centers: Center[] = [], homes: Place[] = [];
  let unplaced = 0;
  for (const p of list) {
    const point = points.get(p.id);
    const area = point ? communityAreaAt(point.lat, point.lon) : null;
    // A few Chicago ZIPs reach past the city line. Those daycares count toward the ZIP, never a neighborhood.
    if (point && !area && !CHICAGO_ZIPS.includes(point.zip)) continue;
    if (!point) unplaced++;
    const round = (n: number) => Number(n.toFixed(p.home ? 3 : 6));
    const place: Place = {
      zip: point && CHICAGO_ZIPS.includes(point.zip) ? point.zip : p.zip, area: area ? normalizeCommunity(area.name) : null,
      lat: point ? round(point.lat) : null, lon: point ? round(point.lon) : null, slots: p.slots,
    };
    if (p.home) homes.push(place); else centers.push({ name: p.name, address: p.street, ages: p.ages, olderOnly: olderOnly(p.ages), ...place });
  }
  if (centers.length < 550 || homes.length < 900) throw new Error(`the State's daycare list is short: ${centers.length} centers, ${homes.length} homes`);
  if (unplaced > list.length * 0.01) throw new Error(`${unplaced} daycare addresses could not be placed`);
  return { [FILE]: { generatedAt, unplaced, centers, homes } };
}

export const CHILDCARE_PROVIDERS: KeptList = {
  key: "childcare-providers-v1", files: [FILE], days: 14,
  build: async () => {
    const page = await fetch(LOOKUP, { signal: AbortSignal.timeout(60_000) });
    if (!page.ok) throw new Error(`HTTP ${page.status} from the State's daycare lookup`);
    const cookie = page.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const res = await fetch(LOOKUP, { method: "POST", body: exportForm(await page.text()), headers: cookie ? { cookie } : {}, signal: AbortSignal.timeout(60_000) });
    if (!res.ok || !/attachment/.test(res.headers.get("content-disposition") ?? "")) throw new Error("the State's daycare list did not download");
    const list = licensedInChicago(await res.text());
    const points = await censusPoints(list);
    await Promise.all(list.filter((p) => !points.has(p.id)).map(async (p) => { const point = await countyPoint(p); if (point) points.set(p.id, point); }));
    return sortProviders(list, points, new Date().toISOString());
  },
};

let held: Providers | null = null;
onListChange(FILE, () => { held = null; });
export function childcareProviders(): Providers {
  if (held) return held;
  const { generatedAt, centers, homes } = JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8"));
  const checked = new Date(generatedAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Chicago" });
  return held = { checked, centers, homes };
}

const miles = (lat: number, lon: number, p: { lat: number; lon: number }) => {
  const rad = Math.PI / 180, a = Math.sin((p.lat - lat) * rad / 2) ** 2 + Math.cos(lat * rad) * Math.cos(p.lat * rad) * Math.sin((p.lon - lon) * rad / 2) ** 2;
  return 7917.5 * Math.asin(Math.sqrt(a));
};
/** Licensed centers around a point, nearest first, with every slot so the count matches the list. Homes are counted, never listed. */
export function nearbyChildcare(lat: number, lon: number, radiusMiles = 3) {
  const { checked, centers, homes } = childcareProviders();
  const near = <T extends Place>(list: T[]) => list.flatMap((p) => (p.lat == null || p.lon == null ? [] : [{ ...p, distanceMiles: miles(lat, lon, p as any) }]))
    .filter((p) => p.distanceMiles <= radiusMiles).sort((a, b) => a.distanceMiles - b.distanceMiles);
  const sites = near(centers), houses = near(homes);
  const within = (r: number) => {
    const c = sites.filter((p) => p.distanceMiles <= r), h = houses.filter((p) => p.distanceMiles <= r), sum = (l: Place[]) => l.reduce((n, p) => n + p.slots, 0);
    return { miles: r, centers: c.length, centerSlots: sum(c), homes: h.length, homeSlots: sum(h) };
  };
  const rings = [1, 2, 3].map(within);
  return { checked, totalFound: sites.length, rings, within1Mile: rings[0].centers, within2Miles: rings[1].centers, within3Miles: rings[2].centers,
    locations: sites.map(({ name, address, ages, slots, distanceMiles, lat, lon }) => ({ name, address, ages, slots, distanceMiles, latitude: lat, longitude: lon })) };
}
