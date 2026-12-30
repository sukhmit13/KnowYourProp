import assert from "node:assert/strict";
import test from "node:test";
import { permitPeople, rollUp } from "../shared/professionalRollUp";
import { previewOf } from "../shared/professionalRecord";
import { normalizeProName } from "../shared/normalizeProName";
import { fetchPermitHistory } from "./permits";
test("successful empty histories are available, not partial", () => {
  const record = rollUp({
    permitData: { permits: [], olderPermits: [] },
    zoningHistoryData: { items: [], coverage: {
      cityCouncil: { complete: true },
      zba: { complete: false, checked: true, earliestIndexedDate: "1993-06-01" },
    } },
    taxAppealData: [], assessorAppeals: [],
    lienData: { documents: [], searchFailed: false },
  });
  assert.deepEqual(record.groups, []);
  assert.equal(record.totalNames, 0);
  assert.ok(Object.values(record.sourceCoverage).every(source => source.status === "available"));
});

test("real retrieval failures and omitted permit details retain their qualifications", () => {
  const failed = rollUp({
    permitData: { permits: [], apiError: true },
    zoningHistoryData: { items: [], coverage: { cityCouncil: { complete: false } } },
    lienData: { documents: [], searchFailed: true },
  });
  assert.equal(failed.sourceCoverage.permits.status, "unavailable");
  assert.equal(failed.sourceCoverage.zoning.status, "unavailable");
  assert.equal(failed.sourceCoverage.recorder.status, "unavailable");
  const incomplete = rollUp({
    permitData: { permits: [], olderPermits: [], olderPermitsSummary: { count: 3 } },
    zoningHistoryData: { items: [{ type: "ordinance", date: "2025-01-01" }], coverage: { cityCouncil: { complete: false } } },
  });
  assert.equal(incomplete.sourceCoverage.permits.status, "partial");
  assert.equal(incomplete.sourceCoverage.zoning.status, "partial");
});
test("suffix variants dedupe with latest display spelling and one count per permit", () => {
  const rec = rollUp({ permitData: { permits: [
    { id: "old", issueDate: "2020-01-01", contractors: [{ name: "NORCON INC", type: "General Contractor" }] },
    { id: "new", issueDate: "2026-01-01", contractors: [{ name: "NORCON, INC.", type: "General Contractor" }, { name: "NORCON", type: "General Contractor" }] },
  ] } });
  assert.equal(rec.totalNames, 1);
  assert.equal(rec.groups[0].entries[0].name, "NORCON, INC.");
  assert.equal(rec.groups[0].entries[0].recordCount, 2);
  assert.equal(rec.firstYear, 2020); assert.equal(rec.lastYear, 2026);
});
test("shared normalization does not remove Roman numerals inside people's names", () => {
  assert.equal(normalizeProName("Rivera, Esq."), "RIVERA");
  assert.equal(normalizeProName("Williams III"), "WILLIAMS");
  assert.equal(normalizeProName("Norcon, LLC"), "NORCON");
});
test("duplicate PIN-year matters do not inflate tax totals; unknown outcomes do not assert zero decreases", () => {
  const a = { attorneyLastName: "Tax Name", taxYear: "2024", result: "Decrease" };
  assert.equal(rollUp({ taxAppealData: [a, a] }).groups[0].entries[0].recordCount, 1);
  const rec = rollUp({ taxAppealData: [a, { ...a, taxYear: "2025", result: "" }] });
  assert.equal(rec.groups[0].entries[0].outcome, undefined);
});
test("released mortgages remain visible and Current requires a resolved title snapshot", () => {
  const documents = [
    { category: "mortgage", documentNumber: "one", grantee: "Released Bank", recordedDate: "2019-01-01", amount: 100000, isReleased: true },
    { category: "mortgage", documentNumber: "two", grantee: "Unresolved Bank", recordedDate: "2020-01-01", amount: 200000 },
    { category: "deed", documentNumber: "three", grantee: "Not a lender", recordedDate: "2026-01-01" },
  ];
  const rec = rollUp({ lienData: { documents } });
  const es = rec.groups[0].entries;
  assert.equal(es.length, 2); assert.equal(es[0].position, undefined); assert.equal(es[1].position, "Prior");
  assert.match(es[1].facts.join(" "), /original recorded principal.*release on record/);
  const resolved = rollUp({ lienData: { documents }, debtSnapshot: { schema_version: 4, active: [{ doc_number: "two", is_credit_line: true }] } });
  assert.equal(resolved.groups[0].entries[0].position, "Current");
  assert.match(resolved.groups[0].entries[0].facts[0], /maximum indebtedness/);
  assert.equal(rollUp({ lienData: { documents }, debtSnapshot: { schema_version: 3, active: [{ doc_number: "two" }] } }).groups[0].entries[0].position, undefined);
});
test("Discovery links require an unambiguous eligible index match and correct trade", () => {
  const source = { permitData: { permits: [{ contractors: [{ name: "Firm, Inc.", type: "General Contractor" }, { name: "Electric, LLC", type: "Electrical Contractor" }] }] } };
  assert.ok(rollUp(source).groups[0].entries.every(e => !e.discoveryUrl));
  const linked = rollUp({ ...source, directory: { contractors: ["Firm", "Electric"] } });
  assert.match(linked.groups[0].entries.find(e => e.key === "FIRM")!.discoveryUrl!, /view=gc-rankings&search=Firm/);
  assert.equal(linked.groups[0].entries.find(e => e.key === "ELECTRIC")!.discoveryUrl, undefined);
  assert.equal(rollUp({ ...source, directory: { contractors: ["Firm", "Firm Inc"] } }).groups[0].entries.find(e => e.key === "FIRM")!.discoveryUrl, undefined);
});
test("missing dates and missing sources remain unknown, not invented current records", () => {
  const rec = rollUp({ permitData: { permits: [{ contractors: [{ name: "Undated GC", type: "General Contractor" }] }] } });
  assert.equal(rec.firstYear, null); assert.equal(rec.groups[0].entries[0].lastSeen, "");
  assert.equal(rollUp({}).sourceCoverage.recorder.status, "unavailable");
  assert.deepEqual(rollUp({}).groups, []);
});

test("a lender's released filing does not hide another active or unresolved mortgage", () => {
  const documents = [
    { category: "mortgage", grantee: "Same Bank", documentNumber: "older", recordedDate: "2020-01-01" },
    { category: "mortgage", grantee: "Same Bank Inc", documentNumber: "latest", recordedDate: "2021-01-01", isReleased: true },
  ];
  assert.equal(rollUp({ lienData: { documents } }).groups[0].entries[0].position, undefined);
  const rec = rollUp({ lienData: { documents }, debtSnapshot: { schema_version: 4, active: [{ doc_number: "older" }] } });
  assert.equal(rec.totalNames, 1);
  assert.equal(rec.groups[0].entries[0].position, "Current");
});

test("lender amounts can use the resolved document's original principal, never effective balance or loan terms", () => {
  const rec = rollUp({
    lienData: { documents: [{ category: "mortgage", documentNumber: "loan", grantee: "Bank", recordedDate: "2026-01-01", amount: 0 }] },
    debtSnapshot: { schema_version: 4, active: [{ doc_number: "loan", original_amount: 100000, effective_amount: 90000, effective_interest_rate: 6.5 }] },
  });
  assert.match(rec.groups[0].entries[0].facts[0], /100,000 original recorded principal/);
  assert.doesNotMatch(JSON.stringify(rec), /90,000|90000|6\.5|effective_amount|interest_rate/);
});
const permit = (id: string, date: string, contacts: Array<[string, string, string?]>, extra = {}) =>
  ({ permitNumber: id, issueDate: date, workDescription: "REPLACE ROOF. NEW GUTTERS", contacts: contacts.map(([type, name, city]) => ({ type, name, city })), ...extra });
const group = (rec: ReturnType<typeof rollUp>, key: string) => rec.groups.find(g => g.key === key)?.entries ?? [];

test("the City's fifth to fifteenth names are read, and so are masons", async t => {
  const names = [["OWNER", "Owner Person"], ["ARCHITECT", "Arch"], ["CONTRACTOR-ELECTRICAL", "Spark"], ["EXPEDITOR", "Exp"], ["CONTRACTOR-PLUMBER/PLUMBING", "Pipe"],
    ["MASON - BRICK AND CONCRETE", "Brick"], ["CONTRACTOR-GENERAL CONTRACTOR", "OWNER PERSON"], ["STRUCTURAL ENGINEER", "Eng"]];
  t.mock.method(globalThis, "fetch", async () => Response.json([Object.assign({ permit_: "100000001", issue_date: "2026-01-01", street_number: "1", street_direction: "N", street_name: "FIFTEEN" },
    ...names.map(([type, name], i) => ({ [`contact_${i + 1}_type`]: type, [`contact_${i + 1}_name`]: name, [`contact_${i + 1}_city`]: "CHICAGO", [`contact_${i + 1}_state`]: "IL" })),
    { contact_15_type: "SIGN CONTRACTOR", contact_15_name: "Last" })]));
  const permitData = await fetchPermitHistory("1 N FIFTEEN ST");
  assert.equal(permitData.permits[0].ownerName, "Owner Person");
  const rec = rollUp({ permitData });
  assert.deepEqual(group(rec, "contractors").map(e => `${e.name}: ${e.role}`), ["Brick: Masonry Contractor", "Last: Sign Contractor", "Pipe: Plumbing Contractor", "Spark: Electrical Contractor", "OWNER PERSON: Owner as General Contractor"]);
  assert.deepEqual(group(rec, "design").map(e => e.role), ["Architect", "Structural Engineer"]);
  assert.equal(group(rec, "expediters")[0].name, "Exp");
  assert.equal(group(rec, "contractors")[0].city, "Chicago, IL");
});
test("a trade label nobody planned for is kept in the City's words, and people who only own, rent or pay are not listed", () => {
  const rec = rollUp({ permitData: { permits: [permit("1", "2024-01-01", [["SOLAR INSTALLER", "Sun Co"], ["TENANT", "Renter"], ["OWNER OCCUPIED", "Owner"], ["CN_PAYER", "Payer"], ["OWNER PERFORMING PLUMBING WORK", "Handy Owner"]])] } });
  assert.deepEqual(group(rec, "contractors").map(e => `${e.name}: ${e.role}`), ["Sun Co: Solar Installer", "Handy Owner: Owner Doing Plumbing Work"]);
});
test("an applicant is listed only when a permit names nobody else, and never when they own the building", () => {
  const only = (name: string) => permit("9", "2023-01-01", [["ONLY APPLICANT", name]]);
  assert.equal(group(rollUp({ permitData: { permits: [only("Fence Co")] } }), "contractors")[0].role, "Permit Applicant, trade not recorded");
  assert.deepEqual(rollUp({ permitData: { permits: [only("Jane Doe"), permit("8", "2020-01-01", [], { ownerName: "JANE DOE" })] } }).groups, []);
  // Another permit gives the trade.
  assert.equal(group(rollUp({ permitData: { permits: [only("Fence Co"), permit("8", "2020-01-01", [["GENERAL CONTRACTOR", "FENCE CO"]])] } }), "contractors")[0].role, "General Contractor");
});
test("each person keeps every record, newest first, with the work, number and any stopped permit", () => {
  const rec = rollUp({ permitData: { permits: [
    permit("100", "2015-05-01", [["GENERAL CONTRACTOR", "Acme Inc"]], { status: "EXPIRED" }),
    permit("200", "2021-05-01", [["MASONRY CONTRACTOR", "ACME"]], { status: "COMPLETE", filedAt: "3 N OTHER ST" }),
  ] } });
  const [acme] = group(rec, "contractors");
  assert.equal(acme.role, "Masonry Contractor · General Contractor");
  assert.deepEqual(acme.jobs.map(j => [j.date, j.what, j.ref, j.result]), [
    ["2021-05-01", "Replace roof. New gutters", "Permit 200 · filed at 3 N Other St", undefined], ["2015-05-01", "Replace roof. New gutters", "Permit 100", "Permit expired"]]);
});
test("the latest contractor in each trade comes before older names in the same trade", () => {
  const rec = rollUp({ permitData: { permits: [
    permit("3", "2023-01-01", [["CONTRACTOR-ELECTRICAL", "New Spark"]]), permit("2", "2022-01-01", [["ELECTRICAL CONTRACTOR", "Old Spark"]]), permit("1", "2010-01-01", [["CONTRACTOR-VENTILATION", "Air"]]),
  ] } });
  assert.deepEqual(group(rec, "contractors").map(e => e.name), ["New Spark", "Air", "Old Spark"]);
});
test("zoning filings found by map or other lot address count, with the deciding body's result, and one case heard twice counts once", () => {
  const items = [
    { type: "legistar", date: "2021-04-01", ordinanceId: "SO2021-1", fromZone: "RS-3", toZone: "RT-4", status: "Passed", recordUrl: "https://example.test/r", matchedAddress: "99 N ELSEWHERE", zoningAttorney: { name: "Pat Law", firm: "Law LLC" } },
    { type: "zba", date: "2020-01-01", ordinanceId: "1-20-Z", decision: "Continued", description: "Variation", zoningAttorney: { name: "PAT LAW" } },
    { type: "zba", date: "2020-02-01", ordinanceId: "1-20-Z", decision: "Approved", description: "Variation", zoningAttorney: { name: "PAT LAW" } },
  ];
  const [pat] = group(rollUp({ zoningHistoryData: { items }, verifiedAttorneys: ["PAT LAW"] }), "zoningAttorneys");
  assert.equal(pat.recordCount, 2); assert.equal(pat.firm, "Law LLC"); assert.equal(pat.tag, "ARDC verified");
  assert.deepEqual(pat.jobs.map(j => [j.what, j.result]), [["Rezoning from RS-3 to RT-4", "Passed by City Council"], ["Variation", "Approved by the Zoning Board"]]);
});
const assessorCase = (taxYear: number, decision: string, certifiedTotal: number, extra = {}) => ({ taxYear, caseNumber: `C${taxYear}`, appealType: "residential", caseStatus: "closed", decision,
  mailedLand: 0, mailedBuilding: 0, mailedTotal: 100, certifiedLand: 0, certifiedBuilding: 0, certifiedTotal, reasons: [], filedBy: "TIM TAX", ...extra });
test("a tax attorney's Board and Assessor appeals join under one name, counted apart, with no amounts or rates", () => {
  const rec = rollUp({
    taxAppealData: ["Decrease", "No Change", "Decrease"].map((result, i) => ({ attorneyFirstName: "TIM", attorneyLastName: "TAX", attorneyFirmName: "Tax Firm", taxYear: String(2020 + i), result, assessorTotalValue: 700000 })),
    assessorAppeals: [assessorCase(2023, "change", 80), assessorCase(2022, "no change", 100)],
  });
  const [tim, ...others] = group(rec, "taxAttorneys");
  assert.equal(others.length, 0);
  assert.equal(tim.outcome, "Board of Review: 2 of 3 decreased · Assessor: 1 of 2 reduced");
  assert.equal(tim.role, "Tax appeal attorney"); assert.equal(tim.firm, "Tax Firm"); assert.equal(tim.lastSeen, "2023"); assert.equal(tim.jobs.length, 5);
  assert.doesNotMatch(JSON.stringify(tim), /700000|\$|%|success|win/i);
});
test("an open Assessor appeal is never counted as a loss", () => {
  const [tim] = group(rollUp({ assessorAppeals: [assessorCase(2023, "change", 80), assessorCase(2026, "", 0, { caseStatus: "open" })] }), "taxAttorneys");
  assert.equal(tim.outcome, undefined); assert.equal(tim.jobs[0].result, "Open");
});
test("a contractor's lien names the claimant read from the document, only when it is on this parcel", () => {
  const lien = (doc_number: string) => ({ doc_type: "mechanics_lien", doc_number, recording_date: "2019-01-01", filing_details: { creditor: "Unpaid Roofing", basis: "labor and materials" } });
  const rec = rollUp({ lienData: { documents: [{ category: "lien", documentNumber: "1" }] }, debtSnapshot: { schema_version: 4, liens: [lien("1"), lien("2")] } });
  const [claimant] = group(rec, "contractors");
  assert.equal(claimant.role, "Contractor's Lien Claimant"); assert.equal(claimant.recordCount, 1);
});
test("a source still loading is pending, never empty or failed", () => {
  const rec = rollUp({ permitData: { permits: [] }, pending: ["zoning", "taxAppeals", "recorder"] });
  assert.deepEqual(Object.fromEntries(Object.entries(rec.sourceCoverage).map(([k, v]) => [k, v.status])),
    { permits: "available", zoning: "pending", zba: "pending", taxAppeals: "pending", assessorAppeals: "pending", recorder: "pending" });
});
test("the permit list and the record name the same people, including on older saved reports", () => {
  const permits = [
    { permitNumber: "1", issueDate: "2024-01-01", ownerName: "Jo Owner", contacts: [{ name: "FIRST ARCH", type: "ARCHITECT" }, { name: "SECOND ENG", type: "STRUCTURAL ENGINEER" }, { name: "A CO", type: "EXPEDITOR" }, { name: "B CO", type: "EXPEDITOR" }] },
    { permitNumber: "2", issueDate: "2010-01-01", contacts: [{ name: "JO OWNER", type: "ONLY APPLICANT" }] },
    { permitNumber: "3", issueDate: "2009-01-01", contractors: [{ name: "Old Mason Inc", type: "Masonry Contractor" }], architectName: "OLD ARCH", expediterName: "OLD EXP" },
  ];
  const listed = Array.from(new Set(permitPeople(permits).flat().map(p => p.name.toUpperCase()))).sort();
  assert.deepEqual(listed, ["A CO", "B CO", "FIRST ARCH", "OLD ARCH", "OLD EXP", "OLD MASON INC", "SECOND ENG"]);
  const record = rollUp({ permitData: { permits, olderPermits: [] } } as any);
  assert.deepEqual(record.groups.flatMap(g => g.entries.map(e => e.name.toUpperCase())).sort(), listed);
});

test("a surveyor on a filed survey is listed once, and a site plan adds nobody", () => {
  const surveyor = { person: "Sam Sample", company: "Sample Surveying, Inc.", license: "035-003758" }, drawing = { record: "O2015-1", file: "https://example.com/f.pdf", page: 23, filed: "2015-05-01", dated: "2015-03-24" };
  const rec = rollUp({ surveys: { status: "available", drawings: [{ ...drawing, kind: "survey", surveyor }, { ...drawing, kind: "site plan", page: 31, surveyor }, { ...drawing, kind: "survey", page: 40 }] } });
  const [group] = rec.groups, [entry] = group.entries;
  assert.deepEqual([rec.groups.length, group.label, group.entries.length], [1, "Land Surveyors", 1]);
  assert.deepEqual([entry.name, entry.firm, entry.role, entry.lastSeen, entry.recordCount], ["Sam Sample", "Sample Surveying, Inc.", "Land Surveyor", "2015-03-24", 1]);
  assert.equal(entry.jobs[0].url, "https://example.com/f.pdf#page=23"); assert.match(entry.jobs[0].note!, /035-003758/);
  assert.ok(!JSON.stringify(previewOf(rec)).includes("Sample"), "no name before the names are shown");
  const waiting = rollUp({ surveys: { status: "pending", drawings: [] } });
  assert.equal(waiting.sourceCoverage.surveys.status, "pending"); assert.equal(rollUp({}).sourceCoverage.surveys, undefined);
});
