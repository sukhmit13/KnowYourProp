/**
 * How long the newest report took to fill in, and what its paid requests cost. Reads only.
 * Run in Replit after opening one new report in the preview and nothing else:
 *   npx tsx scripts/report_cost_test.ts
 */
import { existsSync, readFileSync } from "fs";
import { sql } from "drizzle-orm";
import { METER_FILE, type MeterLine } from "../server/costMeter";
import { db } from "../server/db";
import { dollarsFor } from "../server/newsReport";
import { sectionTitle } from "../server/reportRecord";

const newest = ((await db.execute(sql`SELECT id, extract(epoch FROM created_at AT TIME ZONE 'UTC') AS made FROM runs ORDER BY created_at DESC LIMIT 1`)) as any).rows[0];
if (!newest) { console.log("No report yet."); process.exit(0); }
const made = Number(newest.made), hours = (Date.now() / 1000 - made) / 3600;
if (hours > 3) {
  console.log(`The newest report in this workspace is ${Math.round(hours)} hours old, so there is nothing to measure.\nPress Run at the top of Replit, open the preview it shows (not knowyourprop.com, which keeps its reports somewhere else), make one report there, open every section, then run this again.`);
  process.exit(0);
}
const records: any[] = ((await db.execute(sql`SELECT path, extract(epoch FROM fetched_at) AS at FROM report_records WHERE run_id = ${newest.id}`)) as any).rows;
const times = records.map((r) => ({ what: sectionTitle(r.path) ?? r.path, s: Math.round(Number(r.at) - made) })).sort((a, b) => a.s - b.s);
const fresh = times.filter((t) => t.s >= 0), after = (share: number) => fresh[Math.max(0, Math.ceil(fresh.length * share) - 1)]?.s ?? "?";
console.log(`Report started ${new Date(made * 1000).toISOString()}`);
console.log(`\nTIME: ${times.length} parts saved, ${times.length - fresh.length} of them reused from earlier lookups`);
console.log(`  Half were in after ${after(0.5)}s, nine in ten after ${after(0.9)}s, the last after ${after(1)}s.`);
console.log("  A part that waits for its section to be opened includes that wait. Last to finish:");
for (const t of fresh.slice(-10).reverse()) console.log(`    ${t.s}s  ${t.what}`);

const all: MeterLine[] = existsSync(METER_FILE) ? readFileSync(METER_FILE, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
const lines = all.filter((l) => l.at >= (made - 60) * 1000);
if (!lines.length) console.log("\nCOST: nothing was counted. Stop and start the preview, then make a new report.");
else {
  const groups = new Map<string, { n: number; failed: number; searches: number; dollars: number }>();
  for (const l of lines) {
    const key = `${l.service} ${l.model ?? l.what}`, g = groups.get(key) ?? { n: 0, failed: 0, searches: 0, dollars: 0 };
    g.n++; g.failed += l.ok ? 0 : 1; g.searches += l.searches ?? 0;
    if (l.model) g.dollars += dollarsFor(l.model.replace(/-\d{8}$/, ""), { searches: l.searches ?? 0, input: l.input ?? 0, output: l.output ?? 0, cachedWrite: l.cachedWrite ?? 0, cachedRead: l.cachedRead ?? 0, ms: 0 });
    groups.set(key, g);
  }
  console.log("\nCOST: paid requests since the report started");
  for (const [key, g] of Array.from(groups.entries()).sort((a, b) => b[1].dollars - a[1].dollars || b[1].n - a[1].n))
    console.log(`    ${g.n} x ${key}${g.failed ? ` (${g.failed} failed)` : ""}${g.dollars ? `, ${g.searches} web searches, about $${g.dollars.toFixed(3)}` : ""}`);
  console.log(`  AI total: about $${Array.from(groups.values()).reduce((sum, g) => sum + g.dollars, 0).toFixed(2)}. Other services bill by request and plan. The tax bill reader is not counted.`);
}
process.exit(0);
