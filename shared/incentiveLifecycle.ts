/** Tombstones also hide entries in older browser/report payloads.
 * Justice40 ended in January 2025: https://www.gao.gov/products/gao-25-107516
 * OE3: applications closed April 2025; DCEO states no future funding is planned:
 * https://dceo.illinois.gov/oe3/small-business-capital-and-infrastructure-grant-program.html
 * INVEST South/West: the City dropped the name and took down its page.
 * A closed funding round is NOT the same as a discontinued program.
 */
const RETIRED_INCENTIVES = new Set(["cejst", "dceo_oe3", "invest-sw"]);

export function isVisibleIncentive(result: { key: string; implement?: string }) {
  return !RETIRED_INCENTIVES.has(result.key) && result.implement !== "discontinued";
}

export function visibleIncentives<T extends { key: string; implement?: string }>(
  results: readonly T[] | null | undefined,
): T[] {
  return (results ?? []).filter(isVisibleIncentive);
}

export interface ApplicationAvailability {
  state: "closed" | "funding_exhausted" | "renewals_only" | "upcoming";
  notice: string;
  verifiedOn: string;
  /** Last day the notice is true. After it, the notice is dropped. */
  until?: string;
}

export const MMRP_INTAKE_NOTICE = "NHS Chicago's MMRP Purchase Assistance Grant intake is closed. MMRP area designation is not proof that purchase-assistance funding is available; confirm any other current funding with the City or program administrator.";
