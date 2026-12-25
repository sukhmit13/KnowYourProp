import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import type { AssessorBills } from "@shared/schema";

/**
 * Full-year billed amounts from the Cook County Assessor's public tax database, for every
 * Chicago parcel. Built by scripts/build_tax_bill_history.py. It answers instantly and does
 * not depend on the Treasurer's website, but says nothing about whether a bill was paid.
 */
interface Index { source: string; version: string; published: string; url: string; years: number[]; blocks: Array<[string, number, number]> }

const DIR = ["server/data/tax_bills", "dist/data/tax_bills"].map(dir => path.join(process.cwd(), dir))
  .find(dir => fs.existsSync(path.join(dir, "index.json")));
let index: Index | null = null;

export async function assessorBills(pin: string): Promise<AssessorBills | null> {
  if (!DIR || !/^\d{14}$/.test(pin)) return null;
  try {
    index ??= JSON.parse(await fs.promises.readFile(path.join(DIR, "index.json"), "utf8")) as Index;
    // Blocks are in PIN order: the right one is the last that starts at or before this PIN.
    let low = 0, high = index.blocks.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (index.blocks[middle][0] <= pin) low = middle; else high = middle - 1;
    }
    const [, offset, length] = index.blocks[low];
    const packed = Buffer.alloc(length);
    const file = await fs.promises.open(path.join(DIR, "chicago.bin"));
    try { await file.read(packed, 0, length, offset); } finally { await file.close(); }
    const line = (await promisify(gunzip)(packed)).toString().split("\n").find(row => row.startsWith(`${pin},`));
    if (!line) return null;
    const cents = line.split(",").slice(1);
    const years = index.years.flatMap((year, i) => cents[i] === "" ? [] : [{ year, billed: Number(cents[i]) / 100 }]);
    return { years, source: index.source, published: index.published, url: index.url };
  } catch (error) {
    console.error("[PROPERTY-TAX] Assessor bill history could not be read:", (error as Error).message);
    return null;
  }
}
