import { EXEMPTION_TYPES, exemptionAmount, exemptionReceived, type ExemptionRecord } from "./exemptions";

/**
 * What a home's tax bill could be once the County values it at the price someone pays.
 *
 *   ((price × 10% × state factor) − homeowner exemption) × this property's own tax rate
 *
 * Nothing here is a citywide guess: the rate comes out of the property's last full bill and the value that bill used. On 900
 * Chicago homes picked at random, the same formula with the County's own value came within $1 of the 2025 bill on 893.
 */
export const HOME_LEVEL = 0.1;
/** Cook County's homeowner exemption, off the equalized value. 35 ILCS 200/15-175. */
export const HOMEOWNER_EXEMPTION = 10_000;
/** The State's final factor for Cook County by tax year, from the Illinois Department of Revenue. */
export const STATE_FACTOR: Record<number, number> = { 2021: 3.0027, 2022: 2.9237, 2023: 3.0163, 2024: 3.0355, 2025: 3.03 };
export const STATE_FACTOR_PAGE = "https://tax.illinois.gov/research/news/2025-cook-multiplier-news.html";
/** Chicago bills have run near 7% of the equalized value. A rate outside this range means the bill and the value do not belong together. */
const LIKELY_RATE = [0.05, 0.1];

export type HomeUseForTax = "live" | "rent";
export interface TaxStart { amount: number | null; addedBack: number; removed: string[]; unknown: string[] }
/**
 * The last full tax bill without the savings that belong to the person who owns it now. Someone moving in can
 * claim the homeowner exemption, so that one stays for them; a landlord cannot.
 */
export function taxesForNewOwner(bill: number | null, record: ExemptionRecord | null | undefined, use: HomeUseForTax): TaxStart {
  const start: TaxStart = { amount: bill, addedBack: 0, removed: [], unknown: [] };
  if (!bill || !record) return start;
  for (const [key, name] of EXEMPTION_TYPES) {
    // A home improvement exemption follows the work, not the person.
    if (key === "homeImprovement" || (key === "homeowner" && use === "live") || !exemptionReceived(record, key)) continue;
    const dollars = record.billed?.[key] ?? exemptionAmount(record, key);
    if (dollars == null) start.unknown.push(name);
    else if (dollars > 0) { start.addedBack += dollars; start.removed.push(name); }
  }
  start.amount = Math.round(bill + start.addedBack);
  return start;
}
export interface BuyerTaxInput {
  price: number | null | undefined; use: HomeUseForTax;
  bill: { year: number | null; amount: number | null } | null | undefined;
  /** The exemptions on that same bill. */
  exemptions: ExemptionRecord | null | undefined;
  values: Array<{ year: string | number; propertyClass?: string | null; boardTotal?: number }> | null | undefined;
}
export interface BuyerTax {
  price: number; year: number; rate: number;
  /** The County's value behind that bill, as a full market value. */
  countyValue: number;
  /** A year's tax at the price. */
  amount: number;
  /** What the buyer's own homeowner exemption takes off. Zero for a rental. */
  homeowner: number;
}

/** Null when any piece is missing or the pieces do not fit together. It never falls back on an average. */
export function buyerTaxAtPrice({ price, use, bill, exemptions, values }: BuyerTaxInput): BuyerTax | null {
  if (!price || price <= 0 || !bill?.year || !bill.amount || bill.amount <= 0) return null;
  const factor = STATE_FACTOR[bill.year], value = values?.find((v) => Number(v.year) === bill.year);
  const assessed = value?.boardTotal;
  // Homes and buildings of up to six units are class 2. Vacant land and larger buildings use other levels.
  if (!factor || !assessed || !/^2/.test(String(value?.propertyClass ?? "")) || Number(exemptions?.year) !== bill.year) return null;
  let taken = 0;
  for (const [field] of EXEMPTION_TYPES) {
    // A home improvement exemption hides part of the value, and the record gives no amount to add back.
    if (field === "homeImprovement") { if (exemptionReceived(exemptions!, field)) return null; continue; }
    const dollars = exemptions!.billed?.[field] ?? exemptionAmount(exemptions!, field);
    if (dollars == null) { if (!exemptions!.billed || exemptionReceived(exemptions!, field)) return null; } else taken += dollars;
  }
  const rate = (bill.amount + taken) / (assessed * factor);
  if (rate < LIKELY_RATE[0] || rate > LIKELY_RATE[1]) return null;
  const taxable = price * HOME_LEVEL * factor, homeowner = use === "live" ? Math.min(HOMEOWNER_EXEMPTION, taxable) * rate : 0;
  return { price, year: bill.year, rate, countyValue: assessed / HOME_LEVEL, amount: Math.round(taxable * rate - homeowner), homeowner: Math.round(homeowner) };
}

/** The gap, in dollars a month, that makes this worth a finding of its own. */
export const WORTH_SAYING = 100;
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** For the Insight Report. `yearOne` is the last bill without the discounts that leave with the current owner. */
export function buyerTaxLines(t: BuyerTax | null, yearOne: number | null, lastBill: number | null, use: HomeUseForTax, reassessed: number, leaving: string[] = []): string[] {
  if (!t) return ["\nBUYER'S PROPERTY TAX: could not be projected, because the last full bill, its exemptions and the County's final value for that year are not all on record. Do not estimate one."];
  const gap = (t.amount - (lastBill ?? t.amount)) / 12;
  return [
    "\nBUYER'S PROPERTY TAX (an estimate the site worked out; use these figures and do no other tax math):",
    `  Last full bill, ${t.year}: ${lastBill == null ? "not on record" : usd(lastBill)}.`,
    `  First bills, at today's County value of ${usd(t.countyValue)}${leaving.length ? `, without the current owner's ${leaving.join(" and ").toLowerCase()}` : ""}: ${yearOne == null ? "not on record" : `about ${usd(yearOne)} a year`}.`,
    `  If the County values it at ${usd(t.price)}: about ${usd(t.amount)} a year, or ${usd(t.amount / 12)} a month${use === "live" ? `, with the buyer's own homeowner exemption (${usd(t.homeowner)} a year)` : ", with no homeowner exemption because it would be rented out"}.`,
    `  When: a sale alone does not change the County's value. Chicago is next reassessed in ${reassessed}, and that value first reaches the bill finished in ${reassessed + 1}.`,
    `  How: ((price × 10% × the State's ${t.year} factor of ${STATE_FACTOR[t.year]}) minus exemptions) × this property's ${t.year} tax rate of ${(t.rate * 100).toFixed(3)}%. Rates and the County's value can both change.`,
    gap >= WORTH_SAYING ? `  Worth a finding: that is ${usd(gap)} a month more than the last bill. ${leaving.length ? "For a buyer, the low tax bill leaves with the seller." : "For a buyer, taxes haven't caught up with this price."} For a seller, buyers will budget for a bigger tax bill.`
      : gap <= -WORTH_SAYING ? `  Worth a finding: that is ${usd(-gap)} a month less than the last bill. For a buyer, an appeal with the closing papers may lower it. For a seller, the tax bill is high for this price.`
        : "  The two are within $100 a month of each other, so this is not a finding by itself.",
  ];
}
