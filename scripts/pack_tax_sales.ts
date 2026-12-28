/**
 * Packs the Cook County Clerk's "20-year delinquent file" into server/data/tax_sales.txt.gz.
 *   npx tsx scripts/pack_tax_sales.ts <path to 20YrDelinqFile_YYYY-MM-DD.txt>
 * Positions are from the Clerk's own "Delinquent File Field Descriptions". Certificate numbers are left out.
 */
import fs from "fs";
import readline from "readline";
import { gzipSync } from "zlib";

const source = process.argv[2];
const century = (yy: string) => (Number(yy) > 80 ? "19" : "20") + yy;

export function packLine(line: string): string | null {
  const at = (from: number, to: number) => line.slice(from - 1, to);
  const sales: string[] = [], owed: string[] = [];
  for (let i = 0; i < 7; i++) {
    const p = 15 + i * 36, kind = at(p, p);
    if (kind !== "A" && kind !== "S") continue;
    const from = at(p + 5, p + 8), to = at(p + 9, p + 12), d = at(p + 30, p + 35);
    sales.push(`${kind}${at(p + 1, p + 4)}${from !== "0000" ? `-${from}-${to}` : ""}.${at(p + 13, p + 13)}.${d === "000000" ? "" : century(d.slice(4)) + d.slice(0, 2)}`);
  }
  for (let i = 0; i < 20; i++) {
    const p = 267 + i * 40;
    if (!/[OF]/.test(at(p + 4, p + 4))) continue;
    const cents = Number(at(p + 5, p + 15)) + Number(at(p + 16, p + 26));
    if (cents > 0) owed.push(`${at(p, p + 3)}:${cents}`);
  }
  return sales.length || owed.length ? `${at(1, 14)}|${sales.join(" ")}|${owed.join(" ")}` : null;
}

async function main() {
  const rows: string[] = [], stamps = new Set<string>();
  for await (const line of readline.createInterface({ input: fs.createReadStream(source, "latin1") })) {
    if (line.length !== 1082) throw new Error(`a line is ${line.length} characters long, not 1082: the layout changed`);
    stamps.add(line.slice(1066, 1074));
    const row = packLine(line);
    if (row) rows.push(row);
  }
  if (rows.length < 100_000 || stamps.size !== 1) throw new Error("the file is incomplete");
  const [stamp] = Array.from(stamps);
  const annual = new Map<number, number>();
  for (const row of rows) for (const m of Array.from(row.matchAll(/A(\d{4})\./g))) annual.set(Number(m[1]), (annual.get(Number(m[1])) ?? 0) + 1);
  // Sales from before the file's window appear only where something is still unsettled.
  const full = Array.from(annual).filter(([, n]) => n > 4_000).map(([year]) => year);
  const head = JSON.stringify({ asOf: `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6)}`, covers: [Math.min(...full), Math.max(...full)] });
  const packed = gzipSync(`${head}\n${rows.join("\n")}\n`, { level: 9 });
  fs.writeFileSync("server/data/tax_sales.txt.gz", packed);
  console.log(head, rows.length, "properties", packed.length, "bytes");
}
if (source?.endsWith(".txt")) void main();
