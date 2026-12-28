import { isHouseClass } from "./rentByType";

/** How long homes of one kind, for sale in a ZIP, have been listed. From RentCast's market statistics. */
export interface TimeForSale { type: string; medianDays: number; listings: number }
/** A middle value of fewer homes than this says little. */
const FEWEST = 5;

export function readTimesForSale(saleData: any): TimeForSale[] {
  return (Array.isArray(saleData?.dataByPropertyType) ? saleData.dataByPropertyType : []).flatMap((row: any) =>
    typeof row?.propertyType === "string" && row.medianDaysOnMarket > 0 && row.totalListings >= FEWEST
      ? [{ type: row.propertyType, medianDays: Math.round(row.medianDaysOnMarket), listings: row.totalListings }] : []);
}

/** RentCast's kinds: Single Family is detached, Multi-Family is two to four units. Anything else has no fair comparison. */
export function timeForSaleLike(rows: TimeForSale[] | null | undefined, home: { classCode?: string | null; condo?: boolean; units?: number | null }): (TimeForSale & { called: string }) | null {
  const code = String(home.classCode ?? "").replace(/\D/g, "").slice(0, 3);
  const [type, called] = home.condo || code === "299" ? ["Condo", "condos"]
    : home.units === 1 && code === "295" ? ["Townhouse", "townhouses"]
    : home.units === 1 && isHouseClass(code) ? ["Single Family", "single-family homes"]
    : home.units != null && home.units >= 2 && home.units <= 4 && /^2/.test(code) ? ["Multi-Family", "2 to 4 unit buildings"] : [null, ""];
  const row = type && rows?.find((r) => r.type === type);
  return row ? { ...row, called } : null;
}
