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
export interface OfficialAreas {
  oz1: AreaCheck; oz2: AreaCheck; qct: AreaCheck; dda: AreaCheck; tif: AreaCheck; register: RegisterCheck; transit: TransitServed;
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
