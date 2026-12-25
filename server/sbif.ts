import type { SbifEligibilityResult } from "@shared/schema";
import * as cheerio from "cheerio";
import { features, fetchJson, type Fetcher } from "./officialAreas";

/** The City's own list of TIF districts that take part in SBIF, behind its SBIF map. Names match its TIF map exactly. */
const SBIF_DISTRICTS = "https://services7.arcgis.com/A03QrhyHnDaUmK0W/arcgis/rest/services/SBIF_TIFS_public/FeatureServer/0";
export const SBIF_MAP = "https://chicago.maps.arcgis.com/apps/instant/lookup/index.html?appid=1ea43ce978184501895de887cc0c299a";
/** The City's program administrator posts the application months here, about a year ahead. */
const CALENDAR = "https://somercor.com/sbif/";
/** The City lists about 70. Far fewer means the reply was cut short. */
const FEWEST = 40;

const plain = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

export async function readSbifDistricts(get: Fetcher = fetchJson): Promise<string[]> {
  const data = await get(`${SBIF_DISTRICTS}/query?${new URLSearchParams({ where: "SBIF='Y'", outFields: "NAME", returnGeometry: "false", f: "json" })}`);
  const names = features(data).map((f) => String(f.attributes?.NAME ?? "").trim()).filter(Boolean);
  if (names.length < FEWEST || data.exceededTransferLimit) throw new Error(`Only ${names.length} SBIF districts returned`);
  return names;
}

export interface SbifWindow { opens: string; closes: string; districts: string[]; webinar?: string }

/** Calendar names that differ from the City's TIF names by more than punctuation. */
const CALENDAR_NAMES: Record<string, string> = {
  "43rd/Cottage Grove": "43rd Street/Cottage Grove Avenue",
  "67th/Wentworth": "67th and Wentworth",
  "71st/Stony Island": "71st & Stony Island",
  "95th/Western": "95th & Western",
  "111th/Kedzie": "111th Street/Kedzie Avenue Business District",
  "119th/Halsted": "119th and Halsted",
  "119th/I-57": "119th Street/I-57",
  "47th/King": "47th and King Drive",
  "Cortland/Chicago": "Cortland and Chicago River",
  "Galewood/Armitage": "Galewood/Armitage Industrial",
  "Greater Southwest (East)": "Greater Southwest Industrial (East)",
  "Kinzie Industrial Corridor": "Kinzie Industrial Conservation Area",
  "Lake Calumet": "Lake Calumet Area Industrial",
  "Little Village Industrial": "Little Village Industrial Corridor",
  "Madison/Austin": "Madison/Austin Corridor",
  "Pilsen Industrial Corridor": "Pilsen",
  "Roseland/Michigan": "Roseland/Michigan Avenue",
  "Stockyards Southeast Quadrant": "Stockyards Southeast Quadrant Industrial",
  "Stony Island/Burnside": "Stony Island Avenue Commercial and Burnside Industrial Corridors",
  "Western/Rock Island": "Western Avenue/Rock Island",
};

/** Reads each month's opening day, closing day and districts. Throws if the page no longer looks like a calendar. */
export function parseSbifCalendar(html: string): SbifWindow[] {
  const $ = cheerio.load(html);
  $("script,style").remove();
  $("br").replaceWith("\n");
  $("p,div,li,h1,h2,h3,h4,h5,h6").append("\n");
  const lines = $("body").text().split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const start = lines.indexOf("TIF Rollout Calendar"), end = lines.indexOf("SBIF Application Process", start);
  if (start < 0 || end < 0) throw new Error("SBIF calendar not found on the page");
  const iso = (text: string, year: number) => {
    const at = new Date(`${text} ${year} 12:00 UTC`);
    if (Number.isNaN(at.getTime())) throw new Error(`Unreadable SBIF date: ${text}`);
    return at.toISOString().slice(0, 10);
  };
  const windows: SbifWindow[] = [];
  let year = 0, opens = "", listing = false, webinar = false;
  for (const line of lines.slice(start, end)) {
    const month = line.match(/^(?:January|February|March|April|May|June|July|August|September|October|November|December) (20\d\d)$/);
    const date = line.match(/^(OPENS|CLOSES): ([A-Z][a-z]+ \d{1,2}) at/);
    const current = windows[windows.length - 1];
    if (month) { year = Number(month[1]); listing = webinar = false; }
    else if (date?.[1] === "OPENS") opens = iso(date[2], year);
    else if (date) {
      let closes = iso(date[2], year);
      if (closes < opens) closes = iso(date[2], year + 1);
      windows.push({ opens, closes, districts: [] });
      listing = true;
    } else if (/^Informational Webinar/.test(line)) { listing = false; webinar = true; }
    else if (webinar && current) { current.webinar = line.split("|")[0].trim(); webinar = false; }
    else if (listing && current) current.districts.push(CALENDAR_NAMES[line] ?? line);
  }
  if (windows.length < 3 || windows.some((w) => !w.opens || !w.districts.length || w.districts.length > 15)) throw new Error("SBIF calendar layout changed");
  return windows;
}

async function readCalendar(): Promise<SbifWindow[]> {
  const res = await fetch(CALENDAR, { headers: { "User-Agent": "KnowYourProp/1.0" }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`SBIF calendar HTTP ${res.status}`);
  return parseSbifCalendar(await res.text());
}

/** Both lists are read once a day for everyone. If one cannot be read, the last good copy stands in for up to 45 days. */
async function saved<T>(kind: string, read: () => Promise<T>): Promise<T> {
  const { remember, getShared } = await import("./sharedCache");
  try { return await remember(kind, "v1", 1, read); }
  catch (err) {
    const old = await getShared<T>(kind, "v1", 45);
    if (!old) throw err;
    console.error(`[SBIF] ${kind} not refreshed, using the copy from ${old.fetchedAt}:`, (err as Error).message);
    return old.body;
  }
}

const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

export async function evaluateSbifEligibility(
  tifName: string | null,
  districts: () => Promise<string[]> = () => saved("sbif-districts", () => readSbifDistricts()),
  calendar: () => Promise<SbifWindow[]> = () => saved("sbif-calendar", readCalendar),
  today = new Date(),
): Promise<SbifEligibilityResult> {
  const answer = (authorized: boolean, status: SbifEligibilityResult["sbif"]["status"], statusLabel: string, notes: string | null, name: string | null, window?: SbifWindow): SbifEligibilityResult => ({
    tif: { inTif: !!name, districtName: name },
    sbif: {
      authorized, status, statusLabel, verificationUrl: CALENDAR, notes,
      ...(window ? { window: { opens: window.opens, closes: window.closes, webinar: window.webinar } } : {}),
    },
    lastUpdated: status === "unknown" || !name ? null : today.toISOString(),
  });

  if (tifName === "Couldn't check") {
    return answer(false, "unknown", "Couldn't check the City's TIF map", "The City map did not respond, so SBIF eligibility is unknown. Try again shortly.", null);
  }
  if (!tifName || tifName === "Not in TIF District" || tifName === "Data not configured") {
    return answer(false, "not_scheduled", "Not eligible (not in a TIF district)", "SBIF is only available for properties inside certain TIF districts.", null);
  }
  const failed = (err: Error) => { console.error("[SBIF] Unavailable:", err.message); return null; };
  const [names, windows] = await Promise.all([districts().catch(failed), calendar().catch(failed)]);
  const is = (n: string) => plain(n) === plain(tifName);
  const now = today.toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  const scheduled = windows?.filter((w) => w.districts.some(is)) ?? [];
  // The City's map list leaves out a few districts that are on the calendar, so either one counts.
  if (!scheduled.length && !names?.some(is)) {
    if (!names || !windows) return answer(false, "unknown", "Couldn't check the SBIF district lists", "This property is in a TIF district, but a list of SBIF districts did not respond.", tifName);
    return answer(false, "not_scheduled", "Not eligible (this TIF district does not take part in SBIF)", "This TIF district is not on the City's SBIF map or on the SBIF application calendar.", tifName);
  }
  const label = "This TIF district takes part in SBIF";
  const next = scheduled.filter((w) => w.closes >= now).sort((a, b) => a.opens.localeCompare(b.opens))[0];
  if (next) {
    return next.opens <= now
      ? answer(true, "open", label, `Applications are open now and close ${day(next.closes)} at 5 p.m.`, tifName, next)
      : answer(true, "upcoming", label, `Applications open ${day(next.opens)} at 9 a.m. and close ${day(next.closes)} at 5 p.m.`, tifName, next);
  }
  if (!windows) return answer(true, "not_scheduled", label, "The application calendar did not respond, so this district's next month could not be checked.", tifName);
  const last = windows.reduce((max, w) => (w.closes > max ? w.closes : max), "");
  return answer(true, "not_scheduled", label, `No application month is posted for this district. The calendar runs through ${day(last)}. Each district opens for one month at a time.`, tifName);
}
