/** Which Community Development Grant sizes a project can ask for. The badge, the card and printing all read this. */
const CULTURAL = ["Cultural Exhibit / Library / Museum", "Movie Theater", "Performing Arts Venue / Live Theater"];
const HEALTHCARE = ["Hospital", "Assisted Living (Elderly Custodial Care)", "Nursing Home / Skilled Nursing Care", "Residential Care Home"];
const SOCIAL_SERVICE = ["Day Care Center", "Emergency Shelter", "Domestic Violence Residence / Shelter", "Community Center / Recreation Building", "Interim Housing", "Residential Support Services"];

export type CdgUse = "social service" | "cultural" | "healthcare" | "industrial" | "commercial or mixed-use";
export interface CdgFit { small: boolean; mediumLarge: boolean; use: CdgUse }

export function cdgFit(zoning: string | null | undefined, category: string | null | undefined, type: string | null | undefined): CdgFit {
  const z = (zoning ?? "").toUpperCase(), uses = type ?? "", cat = category ?? "";
  const commercialZone = /^[BCD]/.test(z), lightIndustrialZone = /^(M1|PMD)/.test(z), heavyIndustrialZone = /^M[23]/.test(z);
  const use: CdgUse = SOCIAL_SERVICE.includes(uses) ? "social service" : CULTURAL.includes(uses) ? "cultural"
    : cat === "Commercial - Medical" || HEALTHCARE.includes(uses) ? "healthcare" : cat === "Industrial" ? "industrial" : "commercial or mixed-use";
  const notHousing = !!cat && cat !== "Residential";
  let small = false, mediumLarge = false;
  if (commercialZone || lightIndustrialZone) small = mediumLarge = true;
  else if (heavyIndustrialZone) mediumLarge = true;
  else if (!z.startsWith("R") || notHousing) { small = cat.startsWith("Commercial") || cat === "Vehicular"; mediumLarge = notHousing; }
  if (["social service", "cultural", "healthcare"].includes(use)) { small = false; mediumLarge = true; }
  if (use === "industrial" && !lightIndustrialZone && !commercialZone) { small = false; mediumLarge = true; }
  if (cat === "Residential" && !commercialZone && !lightIndustrialZone && !heavyIndustrialZone) small = mediumLarge = false;
  return { small, mediumLarge, use };
}
