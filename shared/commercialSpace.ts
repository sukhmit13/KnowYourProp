import { classCode, classMeaning, isVacantClass } from "./assessorClasses";
import { countyUnits } from "./propertyUnits";

/** true: commercial space. false: homes only. null: the class does not say, as for vacant or tax-exempt land. */
export function classHasSpace(value: unknown): boolean | null {
  const cls = classCode(value), words = classMeaning(cls) ?? "";
  if (!cls || cls === "EX" || cls === "RR" || isVacantClass(cls)) return null;
  if (/^2/.test(cls)) return cls === "212" || cls === "236"; // 236: a home on a parcel used mainly for business
  if (/^[39]/.test(cls)) return /mixed[- ]use|commercial/i.test(words);
  if (/^4/.test(cls)) return /\bland\b/i.test(words) || !words ? null : !(/apartment|row houses|condominium/i.test(words) && !/commercial|industrial/i.test(words));
  return /^[5-8]|^OA5$/.test(cls) ? true : /^OA2$/.test(cls) ? false : null;
}

/**
 * Whether commercial listings belong in a report: the county records a store, office or other business space here, or
 * the reader chose a commercial use. A home on a commercially zoned street has none. Zoning decides only where the
 * county's class cannot, as on vacant land.
 */
export function hasCommercialSpace(p: { tax?: any; lookup?: any; companion?: { tax?: any; lookup?: any }; commercialUse?: boolean; residentialZoning?: boolean }): boolean {
  if (p.commercialUse) return true;
  let homesOnly = false;
  for (const { tax, lookup } of [p, p.companion ?? {}] as Array<{ tax?: any; lookup?: any }>) {
    const record = lookup?.commercialData, use = String(record?.propertyTypeUse ?? "");
    if (countyUnits(tax, lookup)?.commercial || Number(record?.commercialSf) > 0) return true;
    const classes = [tax?.propertyClass, lookup?.characteristicsData?.propertyClass, ...(tax?.buildings ?? []).map((b: any) => b.propertyClass)].map(classHasSpace);
    if (classes.includes(true)) return true;
    // The county's commercial file covers large apartment buildings too, so it counts only when it names another use.
    if (!classes.includes(false) && use && !/multi-?\s?family|apartment|residential|condo|vacant|land|exempt/i.test(use)) return true;
    // Only this property's own class can rule space out, not the lot next door.
    if (classes.includes(false) && tax === p.tax && lookup === p.lookup) homesOnly = true;
  }
  return !homesOnly && !p.residentialZoning;
}

/**
 * How to check whether the property itself is for sale on LoopNet, beside the search of home listing sites. Flats,
 * apartment buildings, mixed-use, commercial buildings and lots are often listed only there, so theirs is looked up.
 * Single houses rarely are: they use listings already saved for the ZIP, at no cost. LoopNet lists buildings, so a
 * condo unit is not checked: its building being for sale does not mean the unit is.
 */
export function loopNetSaleCheck(p: Parameters<typeof hasCommercialSpace>[0] & { isCondo?: boolean }): "look" | "saved" | "none" {
  const cls = classCode(p.tax?.propertyClass || p.lookup?.characteristicsData?.propertyClass);
  if (p.isCondo || cls === "299") return "none";
  if (hasCommercialSpace({ ...p, commercialUse: false })) return "look";
  const oneHome = !cls || /^2(0\d|10|34|40|78|88|9[05-9])$|^239$/.test(cls);
  return oneHome && !((countyUnits(p.tax, p.lookup)?.dwellings ?? 0) > 1) ? "saved" : "look";
}
