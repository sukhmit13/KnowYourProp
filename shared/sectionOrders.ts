import { classCode, classMeaning, isVacantClass } from "./assessorClasses";
import { classHasSpace } from "./commercialSpace";

export type PropertyGroup = "home" | "flats" | "apartments" | "commercial" | "industrial" | "vacant";

const HOME = ["ownership", "propertyTax", "countyRecord", "permits", "listing", "zoning", "schools", "crime", "transit", "proximity", "market",
  "professionals", "potential", "rentalMarket", "people", "incentives", "valuation", "development", "news", "corridor", "newBusinessLicenses", "businessLicenses", "analysis"];

/**
 * The order a report's sections start in, by what the property is. Every section stays in every order, and an order
 * that the reader dragged into place always wins. Who is reading does not change it yet.
 */
export const SECTION_ORDERS: Record<PropertyGroup, string[]> = {
  home: HOME,
  /** The house order, with rents fifth. */
  flats: [...HOME.slice(0, 4), "rentalMarket", ...HOME.slice(4).filter((id) => id !== "rentalMarket")],
  apartments: ["ownership", "propertyTax", "countyRecord", "zoning", "permits", "rentalMarket", "valuation", "listing", "people", "market", "potential",
    "incentives", "transit", "crime", "professionals", "development", "proximity", "schools", "corridor", "newBusinessLicenses", "news", "businessLicenses", "analysis"],
  /** Stores and offices, and buildings with a store under apartments. */
  commercial: ["ownership", "propertyTax", "zoning", "countyRecord", "permits", "businessLicenses", "rentalMarket", "valuation", "people", "analysis", "incentives",
    "listing", "potential", "newBusinessLicenses", "corridor", "transit", "development", "professionals", "market", "crime", "proximity", "news", "schools"],
  /** Zoning decides what a plant may do, and the large tax programs are for industry, so both come early. */
  industrial: ["ownership", "propertyTax", "zoning", "countyRecord", "permits", "incentives", "businessLicenses", "potential", "rentalMarket", "valuation", "listing",
    "analysis", "transit", "market", "professionals", "development", "newBusinessLicenses", "corridor", "crime", "people", "proximity", "news", "schools"],
  vacant: ["zoning", "potential", "ownership", "propertyTax", "countyRecord", "permits", "development", "incentives", "people", "listing", "valuation",
    "market", "rentalMarket", "transit", "crime", "schools", "proximity", "newBusinessLicenses", "corridor", "professionals", "news", "analysis", "businessLicenses"],
};

/** What the county's class and the home count say the property is. Null (tax-exempt, railroad, no class) keeps the standard order. */
export function propertyGroup(p: { propertyClass?: string | null; units?: number | null; isCondo?: boolean }): PropertyGroup | null {
  const cls = classCode(p.propertyClass);
  if (p.isCondo || cls === "299") return "home";
  // Land the county values as industrial has its own class, outside the vacant ones.
  if (isVacantClass(cls)) return "vacant";
  if (/^[4-8]/.test(cls) && /industrial/i.test(classMeaning(cls) ?? "") && !/commercial\/industrial/i.test(classMeaning(cls) ?? "")) return "industrial";
  const space = classHasSpace(cls);
  if (space) return "commercial";
  if (space === null) return null;
  if (!/^2/.test(cls) || cls === "225") return "apartments";
  if (p.units) return p.units > 3 ? "apartments" : p.units > 1 ? "flats" : "home";
  return cls === "211" ? "flats" : "home"; // 211 is an apartment building of 2 to 6 homes
}

export const startingOrder = (p: Parameters<typeof propertyGroup>[0]): string[] | null => {
  const group = propertyGroup(p);
  return group && SECTION_ORDERS[group];
};

/** Whether an order is one the site set, rather than one the reader dragged into place. */
export function isSiteOrder(order: readonly string[], standard: readonly string[]): boolean {
  return [standard, ...Object.values(SECTION_ORDERS)].some((set) => set.length === order.length && set.every((id, i) => id === order[i]));
}
