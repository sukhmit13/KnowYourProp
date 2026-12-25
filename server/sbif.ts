import type { SbifEligibilityResult } from "@shared/schema";
import { features, fetchJson, type Fetcher } from "./officialAreas";

/** The City's own list of TIF districts that take part in SBIF, behind its SBIF map. Names match its TIF map exactly. */
const SBIF_DISTRICTS = "https://services7.arcgis.com/A03QrhyHnDaUmK0W/arcgis/rest/services/SBIF_TIFS_public/FeatureServer/0";
export const SBIF_MAP = "https://chicago.maps.arcgis.com/apps/instant/lookup/index.html?appid=1ea43ce978184501895de887cc0c299a";
const CALENDAR = "https://somercor.com/sbif/";
/** The City lists about 70. Far fewer means the reply was cut short. */
const FEWEST = 40;

/** Application months published for 2027 so far. A month that has passed is never shown. */
export const SBIF_WINDOWS: { opens: string; closes: string; districts: string[] }[] = [
  { opens: "2027-01-01", closes: "2027-01-30", districts: ["43rd Street/Cottage Grove Avenue", "63rd/Ashland", "Armitage/Pulaski", "Hollywood/Sheridan", "Roosevelt/Cicero"] },
  { opens: "2027-02-01", closes: "2027-03-02", districts: ["79th/Vincennes", "95th & Western", "Avondale", "Devon/Sheridan", "Galewood/Armitage Industrial"] },
  { opens: "2027-03-01", closes: "2027-03-30", districts: ["67th and Wentworth", "Addison South", "Kennedy/Kimball", "Ogden/Pulaski", "Western Avenue/Rock Island"] },
];

const plain = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

export async function readSbifDistricts(get: Fetcher = fetchJson): Promise<string[]> {
  const data = await get(`${SBIF_DISTRICTS}/query?${new URLSearchParams({ where: "SBIF='Y'", outFields: "NAME", returnGeometry: "false", f: "json" })}`);
  const names = features(data).map((f) => String(f.attributes?.NAME ?? "").trim()).filter(Boolean);
  if (names.length < FEWEST || data.exceededTransferLimit) throw new Error(`Only ${names.length} SBIF districts returned`);
  return names;
}

/** Read once a day for everyone. */
async function savedDistricts(): Promise<string[]> {
  const { remember } = await import("./sharedCache");
  return remember("sbif-districts", "v1", 1, () => readSbifDistricts());
}

const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

export async function evaluateSbifEligibility(
  tifName: string | null,
  districts: () => Promise<string[]> = savedDistricts,
  today = new Date(),
): Promise<SbifEligibilityResult> {
  const answer = (authorized: boolean, status: SbifEligibilityResult["sbif"]["status"], statusLabel: string, notes: string | null, name: string | null): SbifEligibilityResult => ({
    tif: { inTif: !!name, districtName: name },
    sbif: { authorized, status, statusLabel, verificationUrl: CALENDAR, notes },
    lastUpdated: status === "unknown" || !name ? null : today.toISOString(),
  });

  if (tifName === "Couldn't check") {
    return answer(false, "unknown", "Couldn't check the City's TIF map", "The City map did not respond, so SBIF eligibility is unknown. Try again shortly.", null);
  }
  if (!tifName || tifName === "Not in TIF District" || tifName === "Data not configured") {
    return answer(false, "not_scheduled", "Not eligible (not in a TIF district)", "SBIF is only available for properties inside certain TIF districts.", null);
  }
  let names: string[];
  try { names = await districts(); }
  catch (err) {
    console.error("[SBIF] District list unavailable:", (err as Error).message);
    return answer(false, "unknown", "Couldn't check the City's SBIF list", "This property is in a TIF district, but the City's list of SBIF districts did not respond.", tifName);
  }
  if (!names.some((n) => plain(n) === plain(tifName))) {
    return answer(false, "not_scheduled", "Not eligible (this TIF district does not take part in SBIF)", `The City runs SBIF in ${names.length} TIF districts, and this is not one of them.`, tifName);
  }
  const now = today.toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  const window = SBIF_WINDOWS.find((w) => w.closes >= now && w.districts.some((d) => plain(d) === plain(tifName)));
  if (!window) return answer(true, "not_scheduled", "This TIF district takes part in SBIF", "Each district takes applications in set months. See the calendar for this district's next one.", tifName);
  const open = window.opens <= now;
  return answer(true, open ? "open" : "upcoming", "This TIF district takes part in SBIF",
    open ? `Applications are open for this district through ${day(window.closes)}.` : `Applications for this district are taken from ${day(window.opens)} to ${day(window.closes)}.`, tifName);
}
