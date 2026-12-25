/**
 * Inside Airbnb, Chicago. Inside Airbnb publishes a new file about every quarter; the newest one
 * listed on its download page is used. Every neighborhood is worked out once per file and saved
 * for everyone, so the files are not downloaded again after a restart.
 *
 * Nights and income are Inside Airbnb's own estimates, worked out from guest reviews
 * (https://insideairbnb.com/data-assumptions/). They are never derived from the calendar: an
 * unavailable night can be booked or simply blocked by the host.
 */
import { gunzipSync } from "zlib";
import { getShared, putShared, remember } from "./sharedCache";

const PAGE = "https://insideairbnb.com/get-the-data/";
const BASE = "https://data.insideairbnb.com/united-states/il/chicago";
/** A stay of 30 nights or more is a monthly rental, not a short-term one. */
const MONTHLY_NIGHTS = 30;
/** Too few reviewed listings to give a middle value. */
const MIN_REVIEWED = 5;
/** A file older than this is not shown. */
const MAX_FILE_AGE_DAYS = 365;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export interface AirbnbGroup { label: string; count: number; priced: number; medianListedPrice: number | null;
  /** Listings with a guest review in the past year. The two estimates are their middle values. */
  reviewed: number; medianNights: number | null; medianIncome: number | null }
export interface AirbnbNeighborhoodStats {
  neighbourhood: string;
  /** Listings that take stays under 30 nights. Everything below is about these. */
  totalListings: number;
  hostCount: number;
  monthlyOnly: number;
  entireHome: (AirbnbGroup & { bedroomBreakdown: AirbnbGroup[] }) | null;
  privateRoom: AirbnbGroup | null;
  sharedRoom: AirbnbGroup | null;
  hotelRoom: AirbnbGroup | null;
  /** Months with the most guest reviews in the year before the file date. */
  peakMonths: string[];
  slowMonths: string[];
  reviewsLastYear: number;
  dataDate: string;
  /** When the download page was last read for a newer file. */
  checkedAt?: string;
  sourceUrl: string;
}

/** Rows keyed by the file's own column names, so an added column cannot shift the others. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b), mid = s.length >> 1;
  return Math.round(s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2);
}

type Listing = Record<string, string>;
const price = (l: Listing) => Number((l.price ?? "").replace(/[$,]/g, "")) || 0;
function group(label: string, listings: Listing[]): AirbnbGroup | null {
  if (!listings.length) return null;
  const prices = listings.map(price).filter((p) => p > 0);
  const reviewed = listings.filter((l) => Number(l.number_of_reviews_ltm) > 0);
  const middle = (column: string) => {
    const values = reviewed.filter((l) => l[column]?.trim()).map((l) => Number(l[column])).filter((n) => Number.isFinite(n) && n > 0);
    return values.length >= MIN_REVIEWED ? median(values) : null;
  };
  return {
    label, count: listings.length, priced: prices.length, medianListedPrice: median(prices),
    reviewed: reviewed.length, medianNights: middle("estimated_occupancy_l365d"), medianIncome: middle("estimated_revenue_l365d"),
  };
}

const NEEDED = ["id", "host_id", "neighbourhood_cleansed", "room_type", "bedrooms", "price", "minimum_nights",
  "number_of_reviews_ltm", "estimated_occupancy_l365d", "estimated_revenue_l365d"];
export function buildStats(listings: Listing[], reviews: { listing_id: string; date: string }[], dataDate: string): Record<string, AirbnbNeighborhoodStats> {
  const missing = NEEDED.filter((column) => !listings.length || !(column in listings[0]));
  if (missing.length) throw new Error(`Inside Airbnb file is missing ${missing.join(", ")}`);
  const end = Date.parse(dataDate), start = end - 365 * 86_400_000;
  const byListing = new Map<string, number[]>();
  for (const { listing_id, date } of reviews) {
    const at = Date.parse(date);
    if (!(at > start && at <= end)) continue;
    const months = byListing.get(listing_id) ?? new Array(12).fill(0);
    months[Number(date.slice(5, 7)) - 1]++;
    byListing.set(listing_id, months);
  }
  const areas = new Map<string, Listing[]>();
  for (const l of listings) if (l.neighbourhood_cleansed) areas.set(l.neighbourhood_cleansed, [...(areas.get(l.neighbourhood_cleansed) ?? []), l]);

  const out: Record<string, AirbnbNeighborhoodStats> = {};
  for (const [name, all] of Array.from(areas)) {
    const short = all.filter((l) => Number(l.minimum_nights) > 0 && Number(l.minimum_nights) < MONTHLY_NIGHTS);
    const ofType = (type: string) => short.filter((l) => l.room_type === type);
    const homes = ofType("Entire home/apt");
    const beds = (l: Listing) => (l.bedrooms?.trim() ? Math.trunc(Number(l.bedrooms)) : NaN);
    const months = new Array(12).fill(0) as number[];
    for (const l of short) byListing.get(l.id)?.forEach((n, m) => { months[m] += n; });
    const total = months.reduce((a, b) => a + b, 0);
    const ranked = months.map((n, m) => ({ m, share: total ? n / (total / 12) : 1 })).sort((a, b) => b.share - a.share);
    // Too few reviews say nothing about the season.
    const enough = total >= 100;
    out[plain(name)] = {
      neighbourhood: name, totalListings: short.length, monthlyOnly: all.length - short.length,
      hostCount: new Set(short.map((l) => l.host_id)).size,
      entireHome: homes.length ? {
        ...group("Entire home", homes)!,
        bedroomBreakdown: [
          group("Studio", homes.filter((l) => beds(l) === 0)), group("1 bedroom", homes.filter((l) => beds(l) === 1)),
          group("2 bedrooms", homes.filter((l) => beds(l) === 2)), group("3 bedrooms", homes.filter((l) => beds(l) === 3)),
          group("4+ bedrooms", homes.filter((l) => beds(l) >= 4)), group("Bedrooms not stated", homes.filter((l) => Number.isNaN(beds(l)))),
        ].filter((g): g is AirbnbGroup => !!g),
      } : null,
      privateRoom: group("Private room", ofType("Private room")),
      sharedRoom: group("Shared room", ofType("Shared room")),
      hotelRoom: group("Hotel room", ofType("Hotel room")),
      peakMonths: enough ? ranked.filter((r) => r.share >= 1.25).slice(0, 3).map((r) => MONTHS[r.m]) : [],
      slowMonths: enough ? ranked.filter((r) => r.share <= 0.75).slice(-3).reverse().map((r) => MONTHS[r.m]) : [],
      reviewsLastYear: total, dataDate, sourceUrl: "https://insideairbnb.com/chicago/",
    };
  }
  return out;
}

async function get(url: string, ms = 60_000): Promise<Response> {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`Inside Airbnb answered ${res.status}`);
  return res;
}

export function newestDate(page: string): string | null {
  return Array.from(page.matchAll(/united-states\/il\/chicago\/(\d{4}-\d{2}-\d{2})\/data\/listings\.csv\.gz/g), (m) => m[1]).sort().pop() ?? null;
}

interface Latest { checkedAt: string; areas: Record<string, AirbnbNeighborhoodStats> }
async function load(): Promise<Latest> {
  const checkedAt = new Date().toISOString();
  const date = newestDate(await (await get(PAGE, 20_000)).text());
  if (!date) throw new Error("No Chicago file on Inside Airbnb's download page");
  const saved = await getShared<Record<string, AirbnbNeighborhoodStats>>("airbnb-file-v2", date, 3650);
  if (saved) return { checkedAt, areas: saved.body };
  const [listings, reviews] = await Promise.all([
    get(`${BASE}/${date}/data/listings.csv.gz`).then((r) => r.arrayBuffer()).then((b) => parseCsv(gunzipSync(Buffer.from(b)).toString("utf8"))),
    get(`${BASE}/${date}/visualisations/reviews.csv`).then((r) => r.text()).then((t) => t.split("\n").slice(1).map((line) => {
      const [listing_id, day] = line.trim().split(",");
      return { listing_id, date: day ?? "" };
    })),
  ]);
  const stats = buildStats(listings, reviews, date);
  await putShared("airbnb-file-v2", date, stats);
  return { checkedAt, areas: stats };
}

export const tooOld = (dataDate: string, now = Date.now()) => !(now - Date.parse(dataDate) <= MAX_FILE_AGE_DAYS * 86_400_000);

// Kept in memory too, so only the first report of the day waits for the file or its download page.
let current: Latest | null = null;
const latestFile = async () => {
  if (!current || Date.now() - Date.parse(current.checkedAt) >= 86_400_000) current = await remember("airbnb-latest-v2", "chicago", 1, load);
  return current;
};
/** Asked for as a report opens, well before its rental section needs it. */
export const getAirbnbAhead = latestFile;

export async function getAirbnbStats(communityArea: string): Promise<AirbnbNeighborhoodStats | null> {
  // Looks for a new file once a day; the files are downloaded only when there is one.
  const latest = await latestFile().catch(async (error) => {
    const last = await getShared<Latest>("airbnb-latest-v2", "chicago", 60);
    if (!last) throw error;
    console.warn("[AIRBNB] Could not look for a new file; using the last one:", (error as Error).message);
    return last.body;
  });
  const area = latest.areas[plain(communityArea)];
  return area && !tooOld(area.dataDate) ? { ...area, checkedAt: latest.checkedAt } : null;
}
