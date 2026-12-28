import { or, isNotNull } from "drizzle-orm";
import { db } from "./db";
import { propertyTaxCache, type TaxYearEntry } from "../shared/schema";
import { isPastDue } from "../shared/taxSaleStatus";
import { countyRows } from "./countySales";

/**
 * Searched properties whose saved Treasurer record shows past-due or sold taxes. For the owner of the site only.
 * It reads what searches already saved and starts no lookup. It never says who searched or who the bill is mailed to.
 */
export interface SearchedTax {
  pin: string;
  address: string | null;
  pastDueYears: number[];
  pastDue: number;
  soldYears: number[];
  checkedAt: string | null;
  url: string;
}
interface Saved { pin: string; taxYearsJson: unknown; soldTaxYearsJson: number[] | null; treasurerScrapedAt: Date | null; treasurerBillUrl: string }

export function taxTrouble(row: Saved): Omit<SearchedTax, "address"> | null {
  const years = Array.isArray(row.taxYearsJson) ? row.taxYearsJson as TaxYearEntry[] : [];
  const late = years.filter((year) => isPastDue(year, years));
  const soldYears = row.soldTaxYearsJson ?? [];
  if (!late.length && !soldYears.length) return null;
  return {
    pin: row.pin, pastDueYears: late.map((year) => year.year).sort((a, b) => a - b),
    pastDue: Math.round(late.reduce((sum, year) => sum + year.amountDue * 100, 0)) / 100,
    soldYears: [...soldYears].sort((a, b) => a - b),
    checkedAt: row.treasurerScrapedAt?.toISOString() ?? null, url: row.treasurerBillUrl,
  };
}

export async function searchedTaxes(): Promise<{ checked: number; properties: SearchedTax[]; addressesMissing: boolean }> {
  const saved = await db.select({
    pin: propertyTaxCache.pin, taxYearsJson: propertyTaxCache.taxYearsJson, soldTaxYearsJson: propertyTaxCache.soldTaxYearsJson,
    treasurerScrapedAt: propertyTaxCache.treasurerScrapedAt, treasurerBillUrl: propertyTaxCache.treasurerBillUrl,
  }).from(propertyTaxCache).where(or(isNotNull(propertyTaxCache.treasurerScrapedAt), isNotNull(propertyTaxCache.soldTaxYearsJson)));
  const found = saved.map(taxTrouble).filter((row) => row !== null);
  const address = new Map<string, string>();
  let addressesMissing = false;
  for (let i = 0; i < found.length; i += 100) {
    try {
      const rows = await countyRows<{ pin: string; prop_address_full?: string }>("3723-97qp", {
        $select: "pin,prop_address_full", $where: `pin in (${found.slice(i, i + 100).map((row) => `'${row.pin}'`).join(",")})`, $order: "year DESC",
      });
      for (const row of rows) if (row.prop_address_full && !address.has(row.pin)) address.set(row.pin, row.prop_address_full);
    } catch (error: any) {
      addressesMissing = true;
      console.error("[SEARCHED-TAXES] County addresses failed:", error?.message || error);
    }
  }
  return {
    checked: saved.length, addressesMissing,
    properties: found.map((row) => ({ ...row, address: address.get(row.pin) ?? null })).sort((a, b) => b.pastDue - a.pastDue),
  };
}
