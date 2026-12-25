import { ruleOut, type IncentiveContext } from "./incentiveRules";

export type IncentivePurpose = IncentiveContext;

const CONDO_UNIT_INAPPLICABLE_RESIDENTIAL = new Set(["adu", "adopt_landmark", "solar_for_all"]);
const RENTAL_DEVELOPMENT = new Set(["lihtc", "dda", "qct", "cook_class_9", "ahsap", "aro", "ihda_psh", "ihda_iahtc"]);
const BUSINESS_INVESTMENT = new Set([
  "ssa", "industrial_corridor", "cook_class_7c", "cook_class_8", "cook_class_c", "cook_class_l",
  "historic_fed", "historic_il", "nob", "r3", "idhs_smart_start", "idhs_esg",
  "idhs_homeless_youth", "iaca_gos", "iaca_cpg", "ifa_irb", "dceo_micro", "ifa_cpace",
  "dceo_oe3", "dceo_baps", "enterprise-zone", "class6b", "class7", "nmtc",
  "opportunity-zone", "hubzone", "sbif", "tif", "nof", "invest-sw", "cdg", "tod",
]);

/** Buyer purpose takes precedence over the containing building's zoning or unit count.
 * LIHTC/QCT/DDA source: https://www.huduser.gov/portal/datasets/qct.html
 * This is a transaction-scope screen, not a permanent finding about the parcel.
 */
export function incentivePurposeAdjustment(key: string, purpose: IncentivePurpose) {
  if (purpose.role === "owner_primary" &&
      (purpose.transactionType == null || purpose.transactionType === "purchasing")) {
    if (RENTAL_DEVELOPMENT.has(key)) {
      return {
        state: 3 as const, badge: "Not for This Purchase",
        note: "Not applicable to this primary-residence purchase. This program or designation concerns qualifying affordable rental-housing development, not an individual home or condo acquired for personal occupancy. Multifamily zoning or the building's total unit count does not change that distinction.",
      };
    }
    if (BUSINESS_INVESTMENT.has(key)) {
      return {
        state: 3 as const, badge: "Not for This Purchase",
        note: "Not applicable to an ordinary primary-residence acquisition. This program or area designation concerns business, investment, rehabilitation or development activity—not assistance for purchasing a home or condo to live in. Reassess if the project scope changes.",
      };
    }
    if (["adu", "adopt_landmark"].includes(key)) {
      return {
        state: 1 as const, badge: "Additional Work Required",
        note: "Not a home-purchase benefit. Separate repair, preservation or construction work may make this relevant; confirm the project scope, property eligibility and current program requirements before relying on it.",
      };
    }
  }
  if (purpose.isCondo) {
    if (RENTAL_DEVELOPMENT.has(key)) {
      return {
        state: 3 as const,
        badge: "Not for Condo Unit",
        note: "Not applicable to an individual residential condo unit. This program or designation applies to qualifying multifamily affordable-housing developments, not a single condo unit.",
      };
    }
    if (BUSINESS_INVESTMENT.has(key)) {
      return {
        state: 3 as const,
        badge: "Not for Condo Unit",
        note: "Not applicable to an individual residential condo unit. This program or designation applies to commercial, industrial, institutional, nonprofit-operating, or building-level development activity.",
      };
    }
    if (CONDO_UNIT_INAPPLICABLE_RESIDENTIAL.has(key)) {
      return {
        state: 3 as const,
        badge: "Not for Condo Unit",
        note: "Not applicable to an individual residential condo unit. This program requires building- or lot-level control (such as land, exterior, or roof ownership) rather than an individual condo unit.",
      };
    }
  }
  return ruleOut(key, purpose);
}
