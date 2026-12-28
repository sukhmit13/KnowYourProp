/** What's Nearby: the closest everyday places, and reports of vacant buildings. */
export type PlaceKind = "supermarket" | "park" | "library" | "hospital" | "college" | "bikeRoute";
export const PLACE_LABEL: Record<PlaceKind, string> = {
  supermarket: "Supermarket", park: "Park", library: "Public library", hospital: "Hospital with an emergency room", college: "College or university", bikeRoute: "Bike route",
};
export interface NearestPlace { kind: PlaceKind; name: string; address: string | null; detail: string | null; miles: number }
/** A kind whose list could not be read is in `unread`, so it is never shown as if there were none. */
export interface PlacesNearby { places: NearestPlace[]; unread: PlaceKind[]; checkedAt: string | null; /** Null when the list could not be read. */ tracks?: LTracks | null; rail?: RailTracks | null }
/** The closest "L" tracks above ground, and the closest subway when it is nearer. */
export interface LTracks { above: { lines: string; distanceFt: number } | null; subway: { lines: string; distanceFt: number } | null; dataYear: string }

/** The closest tracks with Metra (or South Shore) trains, and the closest other railroad tracks: freight, Amtrak or a yard. */
export interface RailTracks { commuter: { lines: string[]; distanceFt: number } | null; other: { owner: string | null; kind: string; distanceFt: number } | null; dataYear: string }

export interface VacantAddress {
  address: string; miles: number;
  /** Calls to 311 in the past 12 months. */
  reports: number; lastReported: string | null; open: boolean;
  /** The newest City violation telling the owner to register or secure a vacant building. */
  cited: { date: string; status: string } | null;
}
export interface VacantBuildings {
  checkedAt: string; from: string; to: string;
  /** Reported in the past 12 months, or cited in the past 24. */
  current: VacantAddress[];
  /** Cited before that, since 2019. */
  earlier: VacantAddress[];
  /** Different addresses reported to 311 each year since 2019, within ½ mile. */
  years: { year: number; addresses: number }[];
  /** Fines on vacant buildings owned by banks and other lenders, since 2011. */
  lenderFines: { address: string; miles: number; owner: string; violations: number; last: string | null; due: number }[];
}

interface Measured { name: string; distanceFt: number; dataYear: string }
/** The Assessor's yearly record of what is around a parcel. Its parts are updated in different years. */
export interface ParcelSurroundings {
  dataYear: string;
  railroad: Measured | null; stadium: Measured | null;
  highway: (Measured & { dailyTraffic: number }) | null;
  lakeMichigan: { distanceFt: number; dataYear: string } | null;
  bikeTrail: { names: string[]; distanceFt: number; dataYear: string } | null;
  vacantLand: { nearestPin: string; distanceFt: number; dataYear: string } | null;
  foreclosures: { count: number; per1000Pins: number | null; dataYear: string } | null;
  airportNoise: number | null;
}

export const milesText = (miles: number) => miles < 0.1 ? `${Math.round(miles * 5280).toLocaleString("en-US")} ft` : `${miles.toFixed(2)} mi`;

const title = (text: string) => text.toLowerCase().replace(/(?<!['’])\b[a-z]/g, (c) => c.toUpperCase()).replace(/\b(Of|And|The|At)\b(?!^)/g, (w, _g, at) => at ? w.toLowerCase() : w);

/** The County names ramps by their traffic direction: "western to i290 wb", "stevenson expwy", "nb i9094 to wb i290". */
export function expresswayName(raw: string): string {
  const routes = Array.from(new Set(Array.from(raw.matchAll(/\bi[\s-]?(\d{2,4})(?!\d)/gi), (m) => m[1] === "9094" ? "I-90/94" : `I-${m[1]}`)));
  if (routes.length) return `${routes.join(" to ")}${/\bto\b/i.test(raw) ? " ramp" : ""}`;
  return title(raw.replace(/\bexpwy\b/gi, "expressway").replace(/\btollwy\b/gi, "tollway"));
}
const RAILROADS: Record<string, string> = { NIRC: "Metra", CTA: "CTA", CPRS: "Canadian Pacific", "BURLINGTON NORTHERN SANTA FE": "BNSF", "CSX TRANSPORTATION, INC": "CSX", "B AND O CT RR": "Baltimore & Ohio Chicago Terminal", AMTRAK: "Amtrak" };
/** Whose tracks they are, from the County's code. Null when the County does not say. */
export const railroadName = (raw: string): string | null => /^(UNKNOWN|OTHER|)$/.test(raw) ? null : RAILROADS[raw] ?? title(raw).replace(/\bRr\b\.?/g, "Railroad").replace(/\bCsxt\b/g, "CSX").replace(/\s+Co\.?$/, "");
/** The County's list still has these two under their old names. */
export const stadiumName = (raw: string) => ({ "Guaranteed Rate Field": "Rate Field", "UIC Pavilion": "Credit Union 1 Arena" })[raw] ?? raw;
/** The County often gives a trail only its color on the forest preserve map. */
export const trailName = (...names: (string | undefined)[]) => { const name = names.find((n) => n && /trail|path|riverwalk|channel/i.test(n)); return name ? title(name) : null; };
