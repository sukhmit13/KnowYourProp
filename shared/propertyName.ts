import { ASSESSOR_CLASSES, classCode, isVacantClass } from "./assessorClasses";
import type { CountyBuilding } from "./propertyUnits";

const FLATS: Record<number, string> = { 2: "Two-Flat", 3: "Three-Flat", 4: "Four-Flat", 5: "Five-Flat", 6: "Six-Flat" };
/** Read against the Assessor's own words for the class, first match wins. */
const BY_WORDS: Array<[RegExp, string]> = [
  [/\bland\b/i, "Land"], [/minor improvement|home improvement/i, ""],
  [/condominium/i, "Condo Unit"], [/mixed[- ]use/i, "Mixed-Use Building"], [/golf course/i, "Golf Course"],
  [/motel/i, "Motel"], [/hotel/i, "Hotel"], [/gasoline/i, "Gas Station"], [/garage, service station/i, "Service Station"], [/garage/i, "Garage"],
  [/theatre/i, "Theater"], [/bank building/i, "Bank Building"], [/supermarket/i, "Supermarket"], [/shopping center/i, "Shopping Center"],
  [/bowling/i, "Bowling Alley"], [/greenhouse/i, "Greenhouse"], [/office building/i, "Office Building"], [/row houses/i, "Row Houses"],
  [/industrial/i, "Industrial Building"], [/apartment|seven or more units|corridor/i, "Apartment Building"], [/commercial|retail/i, "Commercial Building"],
];

/** One building, named from the County's class and its count of homes. */
function buildingName(cls: string, homes: number | null): string | null {
  if (cls === "EX") return "Tax-Exempt Property";
  if (cls === "RR") return "Railroad Property";
  if (isVacantClass(cls) && cls !== "190") return "Vacant Land";
  // The class itself means two to six homes, so that much holds when the count is missing.
  if (cls === "211") return (homes && FLATS[homes]) || "2–6 Unit Building";
  if (cls === "212") return "Mixed-Use Building";
  if (cls === "210" || cls === "295") return "Townhouse";
  if (cls === "213") return "Co-Op";
  if (cls === "218" || cls === "219") return "Bed & Breakfast";
  if (cls === "225") return "Rooming House";
  if (/^2(0[2-9]|34|36|78)$/.test(cls)) return "Single-Family Home";
  const words = ASSESSOR_CLASSES[cls];
  const named = words && BY_WORDS.find(([pattern]) => pattern.test(words))?.[1];
  if (named) return named;
  const group: Record<string, string> = { 3: "Apartment Property", 4: "Not-for-Profit Property", 5: "Commercial Property", 6: "Industrial Property", 7: "Commercial Property", 8: "Commercial Property", 9: "Apartment Property" };
  return group[cls[0]] ?? null;
}

const isHome = (b: CountyBuilding) => /^2/.test(b.propertyClass ?? "");
const bySize = (list: CountyBuilding[]) => [...list].sort((a, b) => (b.squareFeet ?? 0) - (a.squareFeet ?? 0));

/** The smaller of exactly two County home buildings: the only one that could be a coach house. */
export function possibleCoachHouse(buildings: CountyBuilding[] | null | undefined): CountyBuilding | null {
  if (buildings?.length !== 2 || !buildings.every(isHome)) return null;
  const [main, other] = bySize(buildings);
  return main.squareFeet && other.squareFeet && other.squareFeet < main.squareFeet ? other : null;
}

/**
 * What stands on the parcel, in title case for the report header. "Coach House" needs two records to agree:
 * the County lists a smaller second home, and the City's building map has one at the rear of the same address.
 */
export function propertyName(p: { propertyClass?: unknown; buildings?: CountyBuilding[] | null; isCondo?: boolean; rearBuilding?: boolean | null }): string | null {
  if (p.isCondo) return "Condo Unit";
  const buildings = bySize(p.buildings ?? []);
  if (!buildings.length) return buildingName(classCode(p.propertyClass), null);
  const main = buildingName(classCode(buildings[0].propertyClass), buildings[0].dwellings);
  if (!main || buildings.length === 1) return main;
  if (buildings.length > 2) return `${main} & ${buildings.length - 1} More Buildings`;
  return `${main} & ${p.rearBuilding && possibleCoachHouse(buildings) ? "Coach House" : "Second Building"}`;
}

/** The City's neighborhood name, then its community area. One name when they match. */
export function neighborhoodName(neighborhood?: string | null, communityArea?: string | null): string | null {
  const names = [neighborhood, communityArea].map(name => name?.trim()).filter((name): name is string => !!name);
  return names.filter((name, i) => names.findIndex(other => other.toLowerCase() === name.toLowerCase()) === i).join(", ") || null;
}
