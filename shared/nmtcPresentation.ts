import type { NmtcEligibilityResult } from "./schema";

// Geography is independent of zoning and project selection. Only an explicit negative
// official tract result belongs in Not Applicable.
export function nmtcPresentation(data: NmtcEligibilityResult | null | undefined) {
  if (data?.status === "not_qualified") return { state: 3 as const, badge: "Not a Qualified Tract" };
  if (data?.status !== "qualified") return { state: 1 as const, badge: "Verify Tract Qualification" };
  return { state: 0 as const, badge: data.distressLabel || "Qualified Tract" };
}
