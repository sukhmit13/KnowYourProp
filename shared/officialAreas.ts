export interface AreaCheck {
  /** "unknown" means the official source could not be reached. Never show it as "no". */
  status: "yes" | "no" | "unknown";
  name?: string;
  detail?: string;
  expires?: string;
  source: string;
  sourceUrl: string;
  checkedAt: string;
}
export interface TransitServed extends AreaCheck { cta: boolean; metra: boolean; bus: string[]; downtown: boolean }
/** National Register of Historic Places. `place` says how the point relates to the listing. */
export interface RegisterCheck extends AreaCheck { place?: "building" | "district" | "nearby" }
/** Rules drawn on the city's zoning map for this lot. Read only when status is "yes". */
export interface LotRules extends AreaCheck {
  district?: string;
  pedestrianStreet: boolean;
  specialDistricts: { name: string; link?: string }[];
  rezoned?: { date: string; record: string; url?: string };
}
export interface OfficialAreas {
  oz1: AreaCheck; oz2: AreaCheck; qct: AreaCheck; dda: AreaCheck; tif: AreaCheck; register: RegisterCheck; transit: TransitServed;
  /** Missing on reports saved before this was added. */
  lot?: LotRules;
}

/** Yes if either round of zones covers the parcel; null when a map could not be checked. */
export function inOpportunityZone(a: OfficialAreas): boolean | null {
  if (a.oz1.status === "yes" || a.oz2.status === "yes") return true;
  return a.oz1.status === "unknown" || a.oz2.status === "unknown" ? null : false;
}

export function tifLabel(a: OfficialAreas): string {
  return a.tif.status === "yes" ? a.tif.name ?? "TIF district" : a.tif.status === "no" ? "Not in TIF District" : "Couldn't check";
}

/** Parking relief from ordinance O2025-0015577, in force since September 25, 2025. */
export function parkingRelief(t: TransitServed): string | null {
  if (t.status !== "yes") return null;
  return (t.cta || t.bus.length > 0) && !t.downtown
    ? "No parking minimum"
    : "Up to 50% less parking automatically. A larger cut needs an administrative adjustment.";
}

/** Parking tile for one lot, from § 17-10-0102-B as amended by SO2025-0015577. Null for a Planned Development. */
export function parkingTileFor(zoning: string | null | undefined, t?: TransitServed | null): { n: string; s: string } | null {
  if (!zoning || /^PD/i.test(zoning)) return null;
  if (!t || t.status === "unknown") return { n: "Not available", s: "the city map could not be checked" };
  if (t.status === "no") return { n: "See § 17-10", s: "not a transit-served lot" };
  return (t.cta || t.bus.length > 0) && !/^D[CXRS]/i.test(zoning)
    ? { n: "Down to 0", s: "transit-served location, § 17-10-0102-B" }
    : { n: "Up to 50% less", s: "more needs an administrative adjustment, § 17-10-0102-B" };
}
