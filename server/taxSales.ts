import fs from "fs";
import path from "path";
import { gunzipSync } from "zlib";
import { DATA_DIR } from "./keptLists";
import { readTaxSaleLine, type TaxSaleHistory } from "../shared/taxSaleHistory";

/**
 * Past tax sales and older unpaid taxes, from the Cook County Clerk's 20-year delinquent file.
 * Packed by scripts/pack_tax_sales.ts. See .agents/memory/tax-sale-history.md for why it is not refreshed by itself.
 */
const FILE = path.join(DATA_DIR, "tax_sales.txt.gz");
let held: TaxSaleFile | null = null;
interface TaxSaleFile { asOf: string; covers: [number, number]; rows: Buffer }
export function openTaxSales(raw: Buffer): TaxSaleFile {
  const end = raw.indexOf("\n");
  return { ...JSON.parse(raw.subarray(0, end).toString()), rows: raw.subarray(end) };
}
const file = () => held ??= openTaxSales(gunzipSync(fs.readFileSync(FILE)));

/** Null when the file is missing or cannot be read, so a failed check is never shown as "none found". */
export function taxSaleHistory(pin: string, from: () => TaxSaleFile = file): TaxSaleHistory | null {
  if (!/^\d{14}$/.test(pin) || (from === file && !held && !fs.existsSync(FILE))) return null;
  try {
    const { asOf, covers, rows } = from();
    const at = rows.indexOf(`\n${pin}|`);
    const line = at < 0 ? "" : rows.subarray(at + 16, rows.indexOf("\n", at + 1)).toString();
    return { asOf, covers, ...readTaxSaleLine(line, asOf) };
  } catch (error: any) {
    console.error("[TAX-SALES] The Clerk's file could not be read:", error?.message || error);
    return null;
  }
}
