import { propertyGroup } from "./sectionOrders";
import type { CommercialZoningNearby } from "./zoningFilings";

/** On a commercial corridor: a main street address with commercial zoning close by. A side street behind one is not. */
export const onCorridor = (near: CommercialZoningNearby): boolean => near.districts.length > 0 && !!near.mainStreet;

/**
 * A home on a residential lot with no business space on record and not on a commercial corridor. Its use is already
 * known, so the report does not ask for one. Anything unsettled answers false, and the report asks as usual.
 */
export function isSettledHome(p: { zoning?: string | null; propertyClass?: string | null; units?: number | null; isCondo?: boolean; hasBusinessSpace: boolean; nearby?: CommercialZoningNearby | null }): boolean {
  return /^R[SMT]/i.test(p.zoning ?? "") && !p.hasBusinessSpace && !!p.nearby && !onCorridor(p.nearby)
    && ["home", "flats", "apartments"].includes(propertyGroup(p) ?? "");
}

/** The uses worth offering there: every home use, and any other use the district does not rule out. */
export function usesForHome<T extends { name: string; category: string }>(uses: T[], ruledOut: (use: string) => boolean): T[] {
  return uses.filter((use) => use.category === "Residential" || !ruledOut(use.name));
}

/**
 * Small Business Lending: SBA loans pay for businesses and the buildings they work from, never for a home or a building
 * to rent out. Shown for stores, offices, mixed use and industry, and wherever a business use is chosen.
 */
export function lendingFits(p: { businessUse: boolean; known: boolean; propertyClass?: string | null; units?: number | null; isCondo?: boolean; hasBusinessSpace: boolean }): boolean {
  if (p.businessUse) return true;
  return p.known && (p.hasBusinessSpace || !["home", "flats", "apartments", "vacant"].includes(propertyGroup(p) ?? ""));
}
