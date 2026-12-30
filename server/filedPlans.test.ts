import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import { printedFeet, settlePlan, withFiled, type FiledPlan } from "../shared/filedPlan";
import { behindFeet, frontFeet, layoutLines, lotSize, mainSize, rearSize, sideFeet, spaceBehind, type MeasuredLot } from "../shared/lotLayout";
import { agreed, agreedSurveyor, closeUp, pageSheets, readFiling, readingOf, surveyorOf } from "./filedPlans";

// Made-up lot on a made-up street.
const map: MeasuredLot = { status: "measured", lotWidth: 25, lotDepth: 125, mapSqft: 3125, countySqft: 3125, building: { width: 22, depth: 50, footprint: 1000, height: 28 }, front: 14, behind: 61,
  sides: [{ side: "North", feet: 0 }, { side: "South", feet: 3 }], rear: [{ width: 21, depth: 23, footprint: 480, height: 14, gap: 36 }], past: 0, pastEnd: null, since: [] };
const survey: FiledPlan = { kind: "survey", record: "O2015-1", url: "u", file: "f", page: 23, filed: "2015-05-01", dated: "2015-03-24", lotWidth: 25.04, lotDepth: 125.1, lotArea: null, front: 15.18, behind: null, sides: [{ side: "South", feet: 2.6 }],
  buildings: [{ place: "main", status: "existing", stories: "2", width: 20.86, depth: 46.95 }, { place: "rear", status: "existing", stories: "1", width: 20, depth: 20.5 }] };
const all = (plans: FiledPlan[]) => ({ checked: true, filings: [], plans, drawings: [] });

test("printed lengths become feet, and anything else does not", () => {
  for (const [text, feet] of [["20.86'", 20.86], ["20'-10 1/2\"", 20.88], ["3' 0\"", 3], ["0\"", 0], ["128.75 FT.", 128.75], ["2,723 Sq. Ft.", 2723], ["36’-0”", 36], ["0.10 AC.", null], ["3'-?", null], ["20'-14\"", null], ["", null]] as const) assert.equal(printedFeet(text), feet, text);
});
test("a survey that matches the lot and the standing building comes before the map", () => {
  const got = withFiled(map, all([survey]), [], []);
  assert.deepEqual([lotSize(got), mainSize(got), rearSize(got, 0)], [{ width: 25.04, depth: 125.1 }, { width: 20.86, depth: 46.95 }, { width: 20, depth: 20.5 }]);
  assert.deepEqual([frontFeet(got), behindFeet(got), sideFeet(got)], ["15.18", "62.97", "South\u00a02.6\u00a0ft"]);
  assert.match(spaceBehind(got), /About 62\.97 feet .* on the 2015 survey, page 23 of the City filing, so about 47\.97 feet/);
  assert.match(layoutLines(got).join("\n"), /Lot \(filed\): 25\.04 ft wide/);
  assert.equal(got.building!.width, 22, "the map's own numbers stay for the photo");
  assert.equal(withFiled(map, all([]), [], []), map);
});
test("another lot's survey, and a building since replaced, are not used", () => {
  const other = settlePlan({ ...survey, lotWidth: 50 }, map, [], []);
  assert.equal(other.use, null); assert.match(other.note!, /doesn't match this lot/);
  const replaced = settlePlan(survey, { ...map, building: { ...map.building!, depth: 70 } }, [], []);
  assert.deepEqual([replaced.use!.lotWidth, replaced.use!.building, replaced.use!.front], [25.04, undefined, undefined]); assert.match(replaced.note!, /measured from the maps/);
});
test("a plan is not a building until the City marks the work complete", () => {
  const plan: FiledPlan = { ...survey, kind: "site plan", filed: "2023-02-01", dated: "2023", front: 10, buildings: [{ place: "main", status: "proposed", stories: "4", width: 21, depth: 80 }] };
  const permit = (status: string, issueDate = "2023-09-01") => [{ permitType: "PERMIT - NEW CONSTRUCTION", issueDate, status, milestone: status === "ACTIVE" ? "INSPECTIONS" : status }];
  const none = settlePlan(plan, map, [], []);
  assert.equal(none.use!.building, undefined); assert.match(none.note!, /planned 21 × 80 ft, 4-story building\. No permit to build it/);
  const issued = settlePlan(plan, map, permit("ACTIVE"), []);
  assert.equal(issued.use!.building, undefined); assert.match(issued.note!, /Permit issued, construction not confirmed/);
  assert.match(settlePlan(plan, map, permit("COMPLETE", "2020-01-01"), []).note!, /No permit to build it/, "a permit older than the plan is for something else");
  assert.match(settlePlan(plan, map, null, []).note!, /could not be checked/);
  const done = settlePlan(plan, map, permit("COMPLETE"), []);
  assert.deepEqual([done.use!.building, done.use!.built, done.note], [{ width: 21, depth: 80 }, true, null]);
});
const raw = (over = {}) => ({ covers: true, dated: "2015-03-24", lotWidth: "25.04", lotDepth: "125.10", front: "15.18", sides: [{ side: "South", feet: "2.60'" }], buildings: [{ place: "main", status: "existing", stories: "2½", width: "20.86", depth: ["40.80", "6.15"] }], ...over });
test("pieces of a wall are added here, and only what both readings copied alike is kept", () => {
  const a = readingOf(raw())!, b = readingOf(raw({ front: "16.18", dated: "2015-03-29" }))!;
  assert.deepEqual([a.buildings[0].depth, a.buildings[0].stories], [46.95, "2 1/2"]);
  const both = agreed(a, b);
  assert.deepEqual([both.lotWidth, both.front, both.dated, both.buildings[0].depth], [25.04, null, "2015", 46.95]);
  assert.equal(readingOf(raw({ covers: false })), null);
  assert.equal(readingOf(raw({ lotWidth: ["12.5", "?"] }))!.lotWidth, null);
});
test("pages are laid nine to a sheet, and the reader is asked once to find and twice to read", async () => {
  const doc = await PDFDocument.create(); for (let i = 0; i < 11; i++) doc.addPage([612, 792]).drawText(`page ${i + 1}`); const bytes = await doc.save();
  const laid = await pageSheets([bytes, bytes]);
  assert.deepEqual([laid.sheets.length, laid.pages.length, laid.pages[11]], [3, 22, { file: 1, page: 0 }]);
  const near = await PDFDocument.load(await closeUp(bytes, 0, 90));
  assert.equal(near.getPageCount(), 5); assert.ok(near.getPage(0).getWidth() > near.getPage(0).getHeight(), "a sideways page is turned");
  const asked: number[] = [], replies: any[] = [{ pages: [{ number: 13, kind: "survey", tops: "right" }, { number: 99, kind: "survey", tops: "up" }] }, raw(), raw({ front: "9.99" })];
  const client: any = { messages: { create: async (q: any) => { asked.push(q.messages[0].content.length); return { stop_reason: "end_turn", usage: {}, content: [{ type: "text", text: JSON.stringify(replies[asked.length - 1]) }] }; } } };
  const { plans, drawings } = await readFiling(client, { record: "O2015-1", url: "u", filed: "2015-05-01", files: [{ url: "one", bytes }, { url: "two", bytes }] }, "100 N Sample St");
  assert.deepEqual(asked, [4, 2, 2]);
  assert.deepEqual(drawings, [{ kind: "survey", record: "O2015-1", file: "two", page: 2, filed: "2015-05-01", dated: "2015-03-24" }]);
  assert.deepEqual([plans.length, plans[0].file, plans[0].page, plans[0].lotDepth, plans[0].front], [1, "two", 2, 125.1, null]);
});

test("the surveyor is kept only as both readings spelled it", () => {
  const made = (person: string | null, company: string | null, license: string | null) => surveyorOf({ surveyor: { person, company, license } });
  const both = agreedSurveyor(made("Sam Sample", "Sample Surveying Co., Inc.", "35-3758"), made("SAM SAMPLE", "Sample Surveying Co Inc", "035-003758"));
  assert.deepEqual(both, { person: "Sam Sample", company: "Sample Surveying Co., Inc.", license: "035-003758" });
  assert.deepEqual(agreedSurveyor(made("Sam Sample", "Sample Surveying", null), made("Sam Semple", "Sample Surveying", null)), { person: null, company: "Sample Surveying", license: null });
  assert.equal(agreedSurveyor(made("Sam Sample", null, null), made("Sam Sample", null, null)), undefined, "a lone name could be the client's");
  assert.equal(made("Sam Sample", null, "184-006518").license, null, "a company's number is not the surveyor's");
});

test("a vacant lot takes the filed lot size, and what was planned for it stays a plan", () => {
  const vacant: MeasuredLot = { ...map, building: null, front: null, behind: null, sides: [], rear: [] } as any;
  const plan: FiledPlan = { ...survey, kind: "site plan", filed: "2023-02-01", dated: "2023", buildings: [{ place: "main", status: "proposed", stories: "4", width: 21, depth: 80 }] };
  const got = withFiled(vacant, all([plan]), [], []);
  assert.deepEqual([lotSize(got), mainSize(got)], [{ width: 25.04, depth: 125.1 }, null]);
  assert.match(got.filedNotes![0], /planned 21 × 80 ft, 4-story building\. No permit to build it has been found since/);
  assert.match(withFiled(vacant, all([{ ...plan, buildings: [{ ...plan.buildings[0], width: null }] }]), [], []).filedNotes![0], /shows a planned 4-story building\./);
  assert.match(withFiled(vacant, all([survey]), [], []).filedNotes![0], /not on the County's 2022 map, so it has likely been torn down/);
  const built = withFiled(vacant, all([plan]), [{ permitType: "PERMIT - NEW CONSTRUCTION", issueDate: "2023-09-01", status: "COMPLETE", milestone: "COMPLETE" }], []);
  assert.equal(mainSize(built), null); assert.match(built.filedNotes![0], /complete, but the County's 2022 map shows no building yet/);
});
