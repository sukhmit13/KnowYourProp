import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import type { AssessorBills } from "@shared/schema";
import { EXEMPTION_TYPES, type ExemptionField } from "@shared/exemptions";

/**
 * Full-year billed amounts, and the exemptions on those bills, from the Cook County Assessor's public tax database, for every
 * Chicago parcel. Built by scripts/build_tax_bill_history.py. It answers instantly and does
 * not depend on the Treasurer's website, but says nothing about whether a bill was paid.
 */
interface Index { source: string; version: string; published: string; url: string; years: number[]; blocks: Array<[string, number, number]> }

const DIR = ["server/data/tax_bills", "dist/data/tax_bills"].map(dir => path.join(process.cwd(), dir))
  .find(dir => fs.existsSync(path.join(dir, "index.json")));
let index: Index | null = null;

/** Letters written by the build script. */
const LETTERS: Record<string, ExemptionField> = { h: "homeowner", s: "senior", f: "seniorFreeze", l: "longtimeHomeowner",
  d: "disabledPersons", v: "disabledVeterans", r: "returningVeterans", w: "wwiiVeterans" };

async function readParcel(pin: string): Promise<{ index: Index; cells: string[] } | null> {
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
    return { index, cells: line.split(",").slice(1) };
  } catch (error) {
    console.error("[PROPERTY-TAX] Assessor bill history could not be read:", (error as Error).message);
    return null;
  }
}

export async function assessorBills(pin: string): Promise<AssessorBills | null> {
  const parcel = await readParcel(pin);
  if (!parcel) return null;
  const { index: { years, source, published, url }, cells } = parcel;
  return { years: years.flatMap((year, i) => cells[i] === "" ? [] : [{ year, billed: Number(cells[i]) / 100 }]), source, published, url };
}

/**
 * Exemptions on each year's bill in dollars: the exempted value times that year's tax rate, which
 * is how the county works out the bill. Zero means the bill carried none. Null when not on file.
 */
export async function billedExemptions(pin: string): Promise<Array<{ year: string; amounts: Partial<Record<ExemptionField, number>> }> | null> {
  const parcel = await readParcel(pin);
  if (!parcel) return null;
  const { index: { years }, cells } = parcel;
  return years.flatMap((year, i) => {
    if (cells[i] === "") return [];
    const [values, rate] = (cells[years.length + i] ?? "").split("@");
    // The database has no home improvement exemptions, so that one is left unknown.
    const amounts: Partial<Record<ExemptionField, number>> = Object.fromEntries(
      EXEMPTION_TYPES.filter(([field]) => field !== "homeImprovement").map(([field]) => [field, 0]));
    for (const [, letter, value] of Array.from(values.matchAll(/([a-z])(\d+)/g))) {
      amounts[LETTERS[letter]] = Math.round(Number(value) * Number(rate)) / 100;
    }
    return [{ year: String(year), amounts }];
  });
}
