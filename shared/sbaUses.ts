/**
 * Which industry codes in the SBA's loan files stand for each project use on the site.
 * Codes changed in 2022, so a use lists both versions. A code ending early covers everything under it.
 * A use missing here has no matching code (or, for cannabis, no SBA loans at all), and nothing is highlighted.
 */
export interface SbaUse { codes: string[]; one: string; many: string }
const use = (one: string, codes: string, many = `${one}s`): SbaUse => ({ codes: codes.split(" "), one, many });

const RESTAURANT = use("restaurant", "722511 722513");
const RETAIL = use("retail store", "442 443 448 449 451 452 453 455 458 459");
export const SBA_USES: Record<string, SbaUse> = {
  "Day Care Center": use("day care", "624410"),
  "Assisted Living (Elderly Custodial Care)": use("senior living", "6233", "senior living"),
  "Nursing Home / Skilled Nursing Care": use("nursing home", "623110 623311"),
  "Residential Care Home": use("residential care", "6232 6233 6239", "residential care"),
  "Cultural Exhibit / Library / Museum": use("museum", "7121"),
  "Religious Assembly (Church, Temple, Mosque)": use("religious group", "813110"),
  "School (Private K-12)": use("private school", "611110"),
  "Animal Hospital / Veterinary": use("veterinary", "541940", "veterinary"),
  "Animal Grooming / Pet Store": use("pet care or pet store", "812910 453910 459910", "pet care and pet stores"),
  "Kennel (Indoor Only)": use("pet care", "812910", "pet care"),
  "Body Art Services (Tattoo, Piercing)": use("personal care", "812199", "personal care"),
  "Hair Salon / Barbershop": use("hair salon or barbershop", "812111 812112", "hair salons and barbershops"),
  "Nail Salon": use("nail salon", "812113"),
  "Spa / Massage": use("personal care", "812199", "personal care"),
  "Building Maintenance Services": use("building services", "5617", "building services"),
  "Laundromat / Dry Cleaner (Drop-off)": use("laundry or dry cleaning", "812310 812320", "laundry and dry cleaning"),
  "Funeral Home": use("funeral home", "812210"),
  "Repair Services (Consumer Goods)": use("repair shop", "8112 8114"),
  "Business Support Services (Copy, Print, Mail)": use("business support", "5614", "business support"),
  "Restaurant (No Liquor)": RESTAURANT,
  "Restaurant (With Liquor)": RESTAURANT,
  "Drive-Through Facility": use("quick-service restaurant", "722513"),
  "Coffee Shop / Cafe": use("cafe or snack shop", "722515", "cafes and snack shops"),
  "Tavern / Bar": use("bar", "722410"),
  "Brewpub / Winery (Tasting Room)": use("brewery, winery or distillery", "31212 31213 31214", "breweries, wineries and distilleries"),
  "Brewery / Distillery / Winery (Production)": use("brewery, winery or distillery", "31212 31213 31214", "breweries, wineries and distilleries"),
  "Movie Theater": use("movie theater", "512131"),
  "Performing Arts Venue / Live Theater": use("performing arts", "7111", "performing arts"),
  "Grocery Store / Supermarket": use("grocery store", "445110"),
  "Convenience Store": use("convenience store", "445120 445131"),
  "Bakery (Retail)": use("bakery", "311811 445291", "bakeries"),
  "Liquor Store (Package Goods)": use("liquor store", "445310 445320"),
  "Retail Store (General)": RETAIL,
  "Pharmacy / Drug Store": use("pharmacy", "446110 456110", "pharmacies"),
  "Furniture Store": use("furniture store", "4421 449110"),
  "Electronics Store": use("electronics store", "443142 449210"),
  "Clothing / Apparel Store": use("clothing store", "4481 458110"),
  "Hardware Store": use("hardware store", "444130 444140"),
  "Building Materials Sales": use("building supply", "4441", "building supply"),
  "Hotel / Motel": use("hotel or motel", "721110", "hotels and motels"),
  "Bed and Breakfast": use("bed and breakfast", "721191"),
  "Medical / Dental Office": use("medical or dental office", "6211 6212 6213", "medical and dental offices"),
  "Urgent Care / Walk-In Clinic": use("urgent care", "621493", "urgent care"),
  "Office (Professional / Business)": use("professional office", "5411 5412 5413 5415 5416 5418 5242"),
  "Parking Lot (Non-Accessory)": use("parking", "812930", "parking"),
  "Parking Garage (Non-Accessory)": use("parking", "812930", "parking"),
  "Health Club / Gym": use("gym", "713940"),
  "Bowling Alley": use("bowling alley", "713950"),
  "Arcade / Game Room": use("arcade", "713120"),
  "Golf Course / Driving Range": use("golf", "713910", "golf"),
  "Gas Station": use("gas station", "4471 4571"),
  "Auto Repair (Minor)": use("auto repair", "81111 81119", "auto repair"),
  "Auto Repair (Major) / Body Shop": use("auto repair or body shop", "81111 81112", "auto repair and body shops"),
  "Car Wash": use("car wash", "811192", "car washes"),
  "Vehicle Sales / Rental (Indoor)": use("vehicle sales or rental", "4411 4412 5321", "vehicle sales and rental"),
  "Vehicle Sales / Rental (Outdoor)": use("vehicle sales or rental", "4411 4412 5321", "vehicle sales and rental"),
  "Truck Terminal": use("trucking", "484", "trucking"),
  "Manufacturing (Light)": use("manufacturing", "31 32 33", "manufacturing"),
  "Manufacturing (Heavy)": use("manufacturing", "31 32 33", "manufacturing"),
  "Food Production / Commercial Kitchen": use("food production or catering", "311 722320", "food production and catering"),
  "Warehouse / Distribution": use("warehouse", "4931"),
  "Self-Storage Facility": use("self-storage", "531130", "self-storage"),
  "Data Center": use("data center", "518210"),
  "Contractor / Trade Facility": use("contractor", "236 237 238"),
  "Recycling Facility (Class I)": use("recycling", "562920 423930", "recycling"),
  "Recycling Facility (Class II-III)": use("recycling", "562920 423930", "recycling"),
  "Scrap Metal / Salvage Yard": use("scrap and recycling", "423930", "scrap and recycling"),
};
/** Auto repair code 81119 also holds car washes, which are their own use. */
const NOT: Record<string, string[]> = { "Auto Repair (Minor)": ["811192"], "Auto Repair (Major) / Body Shop": ["811192"] };

export function sbaUse(name?: string | null): (SbaUse & { matches: (naics: string) => boolean }) | null {
  const found = name ? SBA_USES[name] : undefined;
  if (!found) return null;
  return { ...found, matches: (naics) => found.codes.some((code) => naics.startsWith(code)) && !(NOT[name!] ?? []).includes(naics) };
}

/** One lender in one kind of loan, with how many of its loans went to the report's kind of business. */
export interface LenderRow { name: string; count: number; typical: number; last: string; use?: { count: number; typical: number; last: string } }
export interface LenderGroup {
  loans: number; lenders: number; typical: number;
  /** Median starting rate and how many can change, over the newest 12 months. Null under five loans. */
  rate: { median: number; variable: number; of: number } | null;
  use: { loans: number; lenders: number; typical: number } | null;
  rows: LenderRow[];
}
export type LendingNeed = "bank504" | "cdc504" | "realEstate7a" | "other7a" | "new7a" | "change7a";
export interface BusinessTypeRow { type: string; count: number; typical: number; low: number; high: number; last: string; use: boolean }
/** A 7(a) loan of 20 years or more and $150,000 or more. The SBA allows 25 years only for real estate, and 10 for most else. */
export const likelyRealEstate = (months: number, amount: number) => months >= 240 && amount >= 150_000;

/** A recorded sale at the borrower's address that goes with a 7(a) loan: the buyer is the borrower, or the price and date fit the loan. */
export interface LoanPurchase { by: "name" | "price"; price: number; date: string; parcels: number; id: string; other?: number; items?: string | null }
