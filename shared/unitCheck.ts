import type { CountyUnits, FiledResidence, propertyUnits, UnitSource } from "./propertyUnits";
import { ZONING_LIMITS } from "./zoningLimits";

/** Municipal Code 3-33-045: certificate needed to sell one to five units; not for condos, co-ops or a new home's first buyer. */
export const ZONING_CERTIFICATE_URL = "https://www.chicago.gov/city/en/depts/dcd/supp_info/certificate_of_zoningcompliance.html";

/**
 * Every Chicago sale the State recorded in 2026 through December 24 as a two- to six-unit building, over $50,000, one parcel, newest sale
 * each, where the County's class 211 record also has a count: 1,635 matched, 187 filings said more units and 200 said fewer.
 */
export const MISMATCH = { differ: 387, sales: 2022, period: "2026" };

export interface UnitCheck { title: string; body: string; /** The listing takes part in the mismatch. */ listing: boolean; zoning: boolean }

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const word = (n: number) => WORDS[n] ?? n.toLocaleString("en-US");
const units = (n: number) => `${word(n)} unit${n === 1 ? "" : "s"}`;
const cap = (text: string) => text[0].toUpperCase() + text.slice(1);
const SAYS: Partial<Record<UnitSource, string>> = { county: "the County", sale: "the last sale filing", permit: "a finished City permit" };

/** How many units the lot's size allows today; null when the district has no plain limit or a special rule could change the answer. */
export function unitsByLotSize(zoning: string | null | undefined, lotSf: number | null | undefined): number | null {
  const district = String(zoning ?? "").toUpperCase().replace(/\s/g, "").replace(/^(RT-4)A$/, "$1");
  const perUnit = ZONING_LIMITS[district]?.lotAreaPerUnit;
  if (!perUnit || !lotSf || lotSf <= 0) return null;
  const allowed = Math.floor(lotSf / perUnit);
  // RS-3 can allow a two-flat on a smaller lot, depending on the block (17-2-0303-B). Development Potential works that out.
  return allowed < 1 || district === "RS-3" && allowed < 2 ? null : allowed;
}

/**
 * Whether the listing or the last sale counts more or fewer units than the public record. None of these sources shows
 * that a unit is legal, so the answer is always to see the City's certificate, never "illegal".
 */
export function unitCheck({ homes, county, condo, zoning, lotSf, yearBuilt, year = new Date().getFullYear() }: {
  homes: ReturnType<typeof propertyUnits>; county?: CountyUnits | null; condo?: boolean; zoning?: string | null; lotSf?: number | null; yearBuilt?: number | null; year?: number;
}): UnitCheck | null {
  // Someone who typed in their own number has already settled it.
  if (condo || county?.from === "condo" || homes.source === "chosen") return null;
  const claim = (source: UnitSource) => homes.claims.find((c) => c.source === source);
  const listing = claim("listing"), sale = claim("sale");
  const record = homes.source === "permit" ? claim("permit") : claim("county") ?? sale;
  if (!record) return null;
  const stores = county?.commercial ?? 0;
  // Listings often count a storefront as a unit, and so do sale filings.
  const same = (n: number) => n === record.count || stores > 0 && n === record.count + stores;
  const other = listing && !same(listing.count) ? listing : sale && sale !== record && !same(sale.count) ? sale : null;
  if (!other) return null;

  const byListing = other === listing, more = other.count > record.count, most = Math.max(other.count, record.count);
  const allowed = unitsByLotSize(zoning, lotSf);
  const newlyBuilt = !!yearBuilt && yearBuilt >= year - 2;
  const backing = byListing && sale && sale !== record && !same(sale.count) && sale.count === other.count ? ` The last sale filing also says ${word(sale.count)}.` : "";
  const ask = most <= 5
    ? `To be sure, ask the seller for the City's certificate of zoning compliance during attorney review. It states the legal number of units${newlyBuilt ? "" : ", and most sales this size need one to close anyway"}.`
    : "To be sure, ask the seller during attorney review for the permits behind every unit, or a City record stating the legal number.";
  const work = !more && byListing ? " Units are sometimes combined into one home, so ask whether that was done with a permit." : "";
  // The measured rate only fits what was measured: a sale filing against the County on a two- to six-unit building.
  const common = !byListing && record.source === "county" && record.count >= 2 && record.count <= 6
    ? ` That is not unusual: ${MISMATCH.differ} of the ${MISMATCH.sales.toLocaleString("en-US")} small Chicago apartment buildings we could compare closed in ${MISMATCH.period} with a count that didn't match the County's.`
    : " Records don't always match, and one may simply be out of date.";
  const zoned = !more || allowed == null ? "" : allowed >= other.count
    ? ` The lot is large enough for ${word(other.count)} under today's zoning, so an extra unit may be possible to approve.`
    : ` By lot size, today's zoning allows ${word(allowed)}.${other.count - record.count === 1 ? " The City can approve one unit above the original number, but only with proof it has been there for 20 years." : " Anything above that needs proof it was legal when it was added."}`;
  return {
    listing: byListing, zoning: !!zoned,
    title: "Double-Check the Number of Units",
    body: `${cap(byListing ? "the listing" : "the last sale filing")} counts ${units(other.count)}, and ${SAYS[record.source]} shows ${word(record.count)}.${backing}${common}${work} ${ask}${zoned}`,
  };
}

/** The same check as an Insight Report finding. Written by the site, never by the AI. */
export const unitFinding = (check: UnitCheck | null) => check && {
  status: "yellow" as const, title: check.title, body: check.body,
  sources: ["Parcel & Building", ...(check.listing ? ["Active Listing"] : []), ...(check.zoning ? ["Zoning"] : [])],
};

const day = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/** Said when every record with a count agrees. It never says the certificate matches, because the site can't see it. */
export function unitMatch(homes: ReturnType<typeof propertyUnits>): string | null {
  const told = homes.claims.filter((c) => c.source === "county" || c.source === "sale" || c.source === "listing" || c.source === "permit" && homes.permit?.complete);
  if (told.length < 2 || homes.disagree || homes.source === "chosen") return null;
  const names = told.map((c) => c.source === "listing" ? "the listing" : SAYS[c.source]!);
  return `${cap(names.length > 2 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names.join(" and "))} ${names.length > 2 ? "all" : "both"} show ${units(told[0].count)}.`;
}

/** The newest sale filing when it gives no unit count, so an older count is never read as the latest. */
export const residenceNote = (filed: FiledResidence | null | undefined) => filed
  ? `The latest sale filing (${day(filed.date)}) calls this a residence and gives no unit count. That box covers houses and duplexes, so it doesn't settle the number.${filed.earlier ? ` An earlier filing (${day(filed.earlier.date)}) said ${units(filed.earlier.count)}.` : ""}` : null;
