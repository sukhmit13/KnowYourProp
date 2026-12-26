import { classCode, isVacantClass } from "./assessorClasses";
import { classHasSpace } from "./commercialSpace";

/**
 * The order a report's sections start in, by who is reading and what the property is. Every section stays in every
 * order. An order that the reader dragged into place always wins.
 */
export const SECTION_ORDERS = {
  home: ["ownership", "propertyTax", "countyRecord", "permits", "listing", "schools", "crime", "transit", "proximity", "market",
    "rentalMarket", "zoning", "zoningHistory", "potential", "incentives", "historic", "valuation", "professionals", "development", "people",
    "entCulture", "news", "corridor", "newBusinessLicenses", "businessLicenses", "analysis"],
  investor: ["ownership", "propertyTax", "countyRecord", "permits", "rentalMarket", "valuation", "zoning", "potential", "listing", "incentives",
    "zoningHistory", "historic", "professionals", "market", "crime", "transit", "development", "people", "proximity", "schools",
    "corridor", "newBusinessLicenses", "businessLicenses", "entCulture", "news", "analysis"],
  renter: ["rentalMarket", "permits", "crime", "transit", "proximity", "schools", "entCulture", "ownership", "people", "development",
    "listing", "countyRecord", "news", "corridor", "newBusinessLicenses", "propertyTax", "historic", "zoning", "zoningHistory", "potential",
    "incentives", "professionals", "market", "valuation", "businessLicenses", "analysis"],
  business: ["zoning", "analysis", "permits", "businessLicenses", "countyRecord", "incentives", "ownership", "propertyTax", "transit", "newBusinessLicenses",
    "rentalMarket", "listing", "corridor", "people", "valuation", "market", "zoningHistory", "historic", "potential", "development",
    "crime", "proximity", "professionals", "news", "entCulture", "schools"],
  commercial: ["ownership", "propertyTax", "countyRecord", "permits", "zoning", "rentalMarket", "valuation", "businessLicenses", "incentives", "potential",
    "listing", "zoningHistory", "historic", "analysis", "newBusinessLicenses", "corridor", "development", "transit", "professionals", "market",
    "crime", "people", "proximity", "news", "entCulture", "schools"],
} satisfies Record<string, string[]>;

/** A home owner who will rent units out: rents move up to fifth. */
const HOME_WITH_RENTERS = [...SECTION_ORDERS.home.slice(0, 4), "rentalMarket", ...SECTION_ORDERS.home.slice(4).filter((id) => id !== "rentalMarket")];

/** The new orders are a draft: every report keeps today's order until the owner of the site signs off on them. */
export const SECTION_ORDERS_APPROVED: boolean = false;

/** What the county's class and the home count say the property is, or null when they do not settle it. */
export function propertyGroup(p: { propertyClass?: string | null; units?: number | null; isCondo?: boolean }): "home" | "apartments" | "commercial" | null {
  const cls = classCode(p.propertyClass);
  if (p.isCondo || cls === "299") return "home";
  const space = classHasSpace(cls);
  if (space) return "commercial";
  if (space === null || isVacantClass(cls)) return null;
  if (!/^2/.test(cls) || cls === "225") return "apartments";
  if (p.units) return p.units > 3 ? "apartments" : "home";
  return cls === "211" ? null : "home"; // 211 covers 2 to 6 units
}

/** The starting order, and whether the reader's answers or only the property decided it. Null: nothing to go on. */
export function startingOrder(p: { role?: string | null; transactionType?: string | null; propertyClass?: string | null; units?: number | null; isCondo?: boolean }):
  { order: string[]; from: "answers" | "property" } | null {
  const { role, transactionType: deal } = p;
  if (role === "renter" || deal === "leasing_residential") return { order: SECTION_ORDERS.renter, from: "answers" };
  if (role === "owner_operator" || deal === "leasing_commercial") return { order: SECTION_ORDERS.business, from: "answers" };
  if (role === "owner_primary") return { order: deal === "leasing_landlord" ? HOME_WITH_RENTERS : SECTION_ORDERS.home, from: "answers" };
  const group = propertyGroup(p);
  if (!group) return null;
  const order = group === "commercial" ? SECTION_ORDERS.commercial
    : group === "apartments" || role === "investor" || deal === "leasing_landlord" ? SECTION_ORDERS.investor : SECTION_ORDERS.home;
  return { order, from: "property" };
}

/** Whether an order is one the site set, rather than one the reader dragged into place. */
export function isSiteOrder(order: readonly string[], standard: readonly string[]): boolean {
  return [standard, HOME_WITH_RENTERS, ...Object.values(SECTION_ORDERS)].some((set) => set.length === order.length && set.every((id, i) => id === order[i]));
}
