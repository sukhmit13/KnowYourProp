/**
 * Builds server/data/zoning_cases.json.gz, the copy of the zoning record that ships with the site.
 *
 *   python3 -I scripts/collect_zoning_records.py <folder>   downloads the Clerk's records and reads the applications
 *   npx tsx scripts/build_zoning_cases.ts <folder>          adds the city zoning map and Board docket, and writes the snapshot
 *
 * Between builds the site keeps itself current (server/zoningCases/refresh.ts).
 */
import fs from "fs";
import path from "path";
import { gzipSync } from "zlib";
import { canonicalAttorney, readApplication } from "../server/zoningCases/application";
import { addBoardNames, addMapChanges, applyApplication, clerkCase, docketCases, fetchLayer, mergeRefiled, placeByAddress } from "../server/zoningCases/sources";

const folder = process.argv[2];
if (!folder) throw new Error("Give the folder that collect_zoning_records.py filled.");
const read = (name: string) => JSON.parse(fs.readFileSync(path.join(folder, name), "utf8"));

/** The city's map layers, downloaded once into the folder. */
async function layer(name: string, id: number, where: string, fields: string): Promise<any[]> {
  const file = path.join(folder, name);
  if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify(await fetchLayer(id, where, fields)));
  return read(name);
}

async function main() {
  const [zones, docket] = await Promise.all([
    layer("zones.json", 1, "ORDINANCE_DATE IS NOT NULL OR CLERK_DOCNO IS NOT NULL", "ZONE_CLASS,ORDINANCE_NUM,ORDINANCE_DATE,CLERK_DOCNO,CLERK_URL"),
    layer("docket.json", 16, "1=1", "ORDINANCE,ORD_YEAR,ADDRESS,JUDGMENT,DESC_,PIN10"),
  ]);
  const unread: string[] = [];
  const newestFirst = (Object.values(read("idx.json")) as any[]).sort((a, b) => b.fileYear - a.fileYear);
  const council = newestFirst.flatMap((m) => {
    const c = clerkCase(m);
    if (!c) return [];
    const file = path.join(folder, "txt", `${m.matterId}.json`);
    const details = path.join(folder, "det", `${m.matterId}.json`);
    if (!fs.existsSync(details)) return [c];
    const sponsor = JSON.parse(fs.readFileSync(details, "utf8")).filingSponsor;
    const doc = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
    let facts = doc?.pages ? readApplication(doc.pages.join("\n")) : null;
    if (facts?.nameStatus === "unreadable" && doc.scan) {
      // The page images can be clearer than the text layer. Anything the first reading did find is kept.
      const again = readApplication(doc.scan.join("\n"));
      facts = { ...again, wardFiled: facts.wardFiled ?? again.wardFiled, fromZone: facts.fromZone ?? again.fromZone, toZone: facts.toZone ?? again.toZone, statement: facts.statement ?? again.statement, applicant: facts.applicant ?? again.applicant };
    }
    applyApplication(c, sponsor, facts, doc?.path ?? null, doc?.kind === "none");
    if (c.nameStatus === "unreadable" && doc?.how === "text" && !doc.scan) unread.push(m.matterId);
    return [c];
  });
  fs.writeFileSync(path.join(folder, "unread.json"), JSON.stringify(unread));
  const { kept, dropped } = mergeRefiled(council);
  console.log(`${dropped.length} unresolved copies of refiled rezonings left out`);
  const rezonings = addMapChanges(kept, zones);
  console.log(`${await placeByAddress(rezonings)} rezonings placed by the city's address finder`);
  const board = docketCases(docket);
  addBoardNames(board, JSON.parse(fs.readFileSync("server/data/zba_snapshot.json", "utf8")).cases, canonicalAttorney);

  const cases = [...rezonings, ...board];
  const builtAt = new Date().toISOString();
  const out = gzipSync(JSON.stringify({ builtAt, cases }), { level: 9 });
  fs.writeFileSync("server/data/zoning_cases.json.gz", out);
  console.log(`${rezonings.length} rezonings, ${board.length} Zoning Board cases, ${(out.length / 1e6).toFixed(1)} MB, ${unread.length} filings to reread`);
}
main().catch((e) => { console.error(e); process.exit(1); });
