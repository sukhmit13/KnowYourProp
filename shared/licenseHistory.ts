import type { CurrentUse } from "./currentUse";

/** Every business the City has licensed at one property, built from the City's own license terms. */
export interface LicensedBusiness {
  name: string;
  /** Other names the same operator has used here. */
  otherNames: string[];
  /** Companies the licenses were issued to. A person's own name is never listed. */
  companies: string[];
  /** Stretches of time with a license in force, oldest first. */
  spans: { from: string; to: string }[];
  /** The first record is a renewal, so the business was licensed before the City's file begins. */
  sinceBeforeRecords: boolean;
  inForce: boolean;
  /** How the last license ended, or how the current one will. */
  ending: "expires" | "expired" | "cancelled" | "revoked" | "appealed";
  /** Years with a license in force, gaps left out. */
  years: number;
  licenses: string[];
  activities: string[];
  /** The address as the City wrote it on the licenses. */
  addresses: string[];
  movedHere: boolean;
}
export interface LicenseHistory {
  /** Businesses with a license for a place of business. */
  businesses: LicensedBusiness[];
  /** Home businesses, events, vehicles and other licenses that do not mean a storefront was open here. */
  other: LicensedBusiness[];
  /** Every address of the property that was searched. */
  searched: string[];
  /** What is operating here today, where the licenses in force agree on one use. */
  currentUse: CurrentUse | null;
  /** Addresses whose search failed. */
  missedAddresses: string[];
}

export const FILE_BEGINS = 2002;
export const lastDay = (b: LicensedBusiness) => b.spans[b.spans.length - 1].to;
export const firstDay = (b: LicensedBusiness) => b.spans[0].from;

/** The day the last license for a place of business ran out, or null when one is in force or none was found. */
export function lastLicensedDay(history: LicenseHistory): string | null {
  if (!history.businesses.length || history.businesses.some(b => b.inForce)) return null;
  return history.businesses.map(lastDay).sort().pop()!;
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
export const monthYear = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" });

export function sinceText(businesses: LicensedBusiness[]): string {
  const first = businesses.map(firstDay).sort()[0].slice(0, 4);
  return businesses.some(b => b.sinceBeforeRecords && firstDay(b).startsWith(first)) ? `${first} or earlier` : first;
}

export function licenseHistoryLine(history: LicenseHistory): string {
  const { businesses, other, missedAddresses } = history;
  if (!businesses.length && missedAddresses.length) return "Business licenses could not be fully checked.";
  if (!businesses.length) return other.length
    ? `No license for a place of business found since ${FILE_BEGINS}. ${plural(other.length, "home-based, event or other license holder", "home-based, event or other license holders")} on file.`
    : `No City business license found here since ${FILE_BEGINS}.`;
  const now = businesses.filter(b => b.inForce);
  const count = `${plural(businesses.length, "business", "businesses")} licensed here since ${sinceText(businesses)}`;
  if (!now.length) return `${count}. None now; the last license ended ${monthYear(lastLicensedDay(history)!)}.`;
  return now.length === 1 ? `${count}. ${now[0].name} is licensed through ${monthYear(lastDay(now[0]))}.` : `${count}. ${now.length} are licensed now.`;
}
