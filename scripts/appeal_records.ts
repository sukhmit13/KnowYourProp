/**
 * Looks up everything a tax appeal needs for one property and says what came back. For the product owner, in Replit, with the site running.
 *
 *   npx tsx scripts/appeal_records.ts "1234 N Sample Ave, Chicago, IL"             only what an appeal needs
 *   npx tsx scripts/appeal_records.ts "1234 N Sample Ave, Chicago, IL" --report 12  reuse saved report 12
 *   also:  --price 250000   what the owner paid      --class 2-05   the right class, when the County's is wrong      --size   the sizes are in doubt
 *
 * It saves nothing to the report and files nothing. Names of owners are counted, never printed.
 */
import { APPEAL_FORMS, formDue, OFFICE_RULES, rulesDue } from "../shared/appealFiling";
import { boardPapers } from "../server/appealFiling";
import { getAppealRecords, type Lot, type Part } from "../server/appealRecords";
import { localApi } from "../server/reportInputs";

const args = process.argv.slice(2), flag = (name: string) => { const i = args.indexOf(`--${name}`); return i < 0 ? null : args[i + 1] ?? ""; };
const count = (p: Part<any>) => !("data" in p) ? `${p.status}: ${p.why}` : `${p.status}${Array.isArray(p.data) ? `, ${p.data.length.toLocaleString()} found` : ""}`;

async function main() {
  const address = args[0], reportId = Number(flag("report")) || null;
  if (!address || address.startsWith("--")) throw new Error('Give an address, like: npx tsx scripts/appeal_records.ts "1234 N Sample Ave, Chicago, IL"');
  const record = reportId ? await (await import("../server/reportRecord")).loadReportRecord(reportId) : null;
  const run = reportId ? await (await import("../server/storage")).storage.getRun(reportId) : undefined;
  if (reportId && !record?.entries.length) throw new Error(`Report ${reportId} has nothing saved`);
  const began = Date.now();
  const r = await getAppealRecords(address, { record, listing: run?.listingSnapshot, purchasePrice: Number(flag("price")?.replace(/\D/g, "")) || null, rightClass: flag("class"), sizeInDoubt: args.includes("--size") }, localApi);
  console.log(`\n${r.address}\nPIN ${r.pin}, ${r.place.township} township, class ${r.place.class}. ${((Date.now() - began) / 1000).toFixed(0)} seconds.\n`);
  console.log("REPORT SECTIONS AN APPEAL USES");
  for (const p of Object.values(r.sections)) console.log(`  ${p.source}: ${Array.isArray((p as any).data) ? count(p) : "why" in p ? `${p.status}: ${p.why}` : p.status}`);
  if (r.missingHistory.length) console.log(`  Not checked in the property's own history: ${r.missingHistory.join(", ")}`);
  console.log("\nONLY FOR AN APPEAL");
  const lots = (p: Part<Lot[]>) => "data" in p ? `${count(p)}, ${p.data.filter((l) => l.lowered.length).length} of them lowered, ${p.data.filter((l) => l.buildings[0]?.cards.some((c) => c.condition)).length} with a condition listed` : count(p);
  const own = "data" in r.subject ? r.subject.data : null;
  console.log(`  This property: ${own ? `${own.values.length} years of values, ${own.buildings[0]?.cards.length ?? 0} building(s), ${own.sales.length} sale(s)` : count(r.subject)}`);
  for (const v of own?.values.slice(0, 4) ?? []) console.log(`    ${v.year}: mailed ${v.mailed?.total ?? "none"}, after the Assessor ${v.certified?.total ?? "none"}, after the Board ${v.board?.total ?? "none"}`);
  console.log(`  Homes within half a mile: ${lots(r.nearbyHomes)}\n  Vacant lots within half a mile: ${lots(r.nearbyVacantLots)}\n  Sold, then lowered, in the township: ${count(r.soldThenLowered)}`);
  console.log(`  Past aerial photos: ${count(r.photos)}\n  Wrecking permits nearby: ${count(r.demolitions)}\n  Owner and mailing address on file: ${count(r.ownerOnFile)}`);
  console.log(`  Mailing address on the tax bill: ${!r.mailing.bill ? "not read" : r.mailing.same == null ? "read, nothing to compare it with" : r.mailing.same ? "read, same as the County's" : "read, DIFFERENT from the County's"}`);
  const b = r.boardOfReview;
  console.log(`\nFILING\n  Board of Review, tax year ${b.taxYear}: ${b.status}${b.opens ? `, ${b.opens} to ${b.closes}, evidence by ${b.evidence}` : ""} (read ${b.checked || "never"})`);
  console.log(`  Assessor's online filings open now: ${r.assessorOnline?.filings.length ?? "not read yet"}`);
  for (const f of APPEAL_FORMS) console.log(`  Form: ${f.name}: ${formDue(f, undefined, boardPapers()) ? `CHECK FOR A NEW ONE FIRST at ${f.page}` : `good until ${f.recheckBy}`}`);
  for (const o of OFFICE_RULES) console.log(`  ${o.office} rules, ${o.year}: ${rulesDue(o, undefined, boardPapers()) ? `CHECK FOR NEW ONES FIRST at ${o.source}` : `good until ${o.recheckBy}`}`);
}
main().then(() => process.exit(0), (err) => { console.error(err.message); process.exit(1); });
