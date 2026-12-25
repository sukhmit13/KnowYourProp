import assert from "node:assert/strict";
import test from "node:test";
import { anyMatch, parseAddresses } from "./address";
import { applicantStatement, canonicalAttorney, readApplication, zoneCodes, readableName } from "./application";
import { dropBorrowedNumbers } from "../zoningHistory";
import { keepWhatWasRead } from "./refresh";
import { addBoardNames, boardOutcome, clerkOutcome, mergeRefiled, placeByAddress, signedOutcome, recordKey, type ZoningCase } from "./sources";
import { filers, isAt, pickSimilar, summarize, windowStart } from "./store";

const make = (c: Partial<ZoningCase>): ZoningCase => ({
  record: "1-25-S", kind: "zba", year: 2025, outcome: "granted", address: null, description: null, lat: null, lon: null, ward: 1,
  wardFiled: null, shape: null, attorney: null, firm: null, nameStatus: null, applicant: null, fromZone: null, toZone: null,
  filed: null, decided: null, url: null, docUrl: null, ...c,
} as ZoningCase);

test("city address ranges match only the same building", () => {
  assert.ok(anyMatch("2418-28 N MILWAUKEE AVE", "2422 N Milwaukee Ave, Chicago, IL 60647"));
  assert.ok(anyMatch("4201 W 31ST ST / 3101 S KEELER", "3101 S Keeler Ave"));
  assert.ok(anyMatch("4700 S KING DR", "4700 S Dr Martin Luther King Jr Dr"));
  for (const other of ["2421 N Milwaukee Ave", "2430 N Milwaukee Ave", "2418 S Milwaukee Ave", "2418 N Milwaukee Ct", "2418 N Kedzie Ave"]) {
    assert.equal(anyMatch("2418-28 N MILWAUKEE AVE", other), false, other);
  }
  assert.deepEqual(parseAddresses("no address"), []);
});

test("a lot inside the drawn area counts, one beside it does not", () => {
  const c = make({ address: "2938 W FULLERTON AVE", shape: [[[-87.70, 41.92], [-87.69, 41.92], [-87.69, 41.93], [-87.70, 41.93], [-87.70, 41.92]]] });
  assert.equal(isAt(c, { address: "2418 N Milwaukee Ave", lat: 41.925, lon: -87.695 }), "map");
  assert.equal(isAt(c, { address: "2418 N Milwaukee Ave", lat: 41.925, lon: -87.701 }), null);
  assert.equal(isAt(c, { address: "2938 W Fullerton Ave" }), "address");
});

test("Board outcomes and record numbers are read the same way however they are written", () => {
  for (const [text, outcome] of [["GRANTED", "granted"], ["Denied", "denied"], ["WITHDRAWN", "withdrawn"], [null, "not recorded"]] as const) {
    assert.equal(boardOutcome(text), outcome);
  }
  assert.equal(recordKey("SO2019-6873"), recordKey("O2019-6873"));
  assert.notEqual(recordKey("O2019-6873"), recordKey("O2019-6874"));
});

const form = (attorney: string, extra = "") => `If the applicant has obtained a lawyer as their representative for the
rezoning, please provide the following information:
ATTORNEY ${attorney}
ADDRESS 221 N LaSalle CITY Chicago
PHONE 312-000-0000 CONTACT PERSON ${extra}`;

test("one attorney counts once however the name is spelled, and only a confirmed name is accepted", () => {
  assert.equal(canonicalAttorney("Nick Ftikas"), canonicalAttorney("Nicholas J. Ftikas"));
  assert.equal(readApplication(form("Sara K. Barnes - Law Offices of Samuel V.P. Banks")).attorney, "Sara K. Barnes");
  assert.equal(readApplication(form("N/A")).nameStatus, "self");
  const unsure = readApplication(form("Zxq Wvbrt"));
  assert.deepEqual([unsure.attorney, unsure.nameStatus], [null, "unreadable"]);
  assert.equal(readApplication("no form here").nameStatus, "unreadable");
});

test("scanned zoning codes are repaired only into real districts", () => {
  assert.deepEqual(zoneCodes("Cl-5 to B1 -2 and C9-9"), ["C1-5", "B1-2"]);
});

test("the ward list counts each attorney's own results and says how many cases name no one", () => {
  const cases = [
    make({ record: "1-25-S", attorney: "A Lawyer; B Lawyer", nameStatus: "named", filed: "2025-01-01" }),
    make({ record: "2-25-Z", outcome: "denied", attorney: "A Lawyer", nameStatus: "named", filed: "2025-03-01" }),
    make({ record: "3-25-S", outcome: "withdrawn" }),
    make({ record: "4-25-A" }),
    make({ record: "O2025-1", kind: "rezoning", outcome: "passed", nameStatus: "alderman" }),
    make({ record: "O2025-2", kind: "rezoning", outcome: "passed" }),
  ];
  const ward = summarize(1, 2020, "x", cases);
  assert.deepEqual([ward.zba.total, ward.zba.granted, ward.zba.denied, ward.zba.withdrawn, ward.zba.named], [3, 1, 1, 1, 2], "appeals are not counted");
  assert.deepEqual(ward.zba.special, { total: 2, granted: 1 });
  assert.deepEqual([ward.rezonings.total, ward.rezonings.alderman, ward.rezonings.unread], [2, 1, 1]);
  const [first] = filers(cases);
  assert.deepEqual([first.name, first.cases, first.granted, first.denied, first.last], ["A Lawyer", 2, 1, 1, "2025-03-01"]);
  assert.equal(windowStart(new Date("2026-06-01T12:00:00Z")), 2021);
});

test("similar cases are the same use, nearest first, and never a conversion away from it", () => {
  const at = (record: string, description: string, lon: number) => make({ record, description, lat: 41.9, lon, address: record });
  const found = pickSimilar("Hotel / Motel", 41.9, -87.7, 2021, [
    at("1-25-S", "HOTEL", -87.60), at("2-25-S", "HOTEL", -87.69), at("3-25-S", "CONVERT HOTEL TO RESIDENTIAL", -87.70), at("4-25-Z", "HOTEL PARKING", -87.70),
  ])!;
  assert.deepEqual(found.nearest.map((c) => c.record), ["2-25-S", "1-25-S"]);
  assert.equal(pickSimilar("Office (Professional / Business)", 41.9, -87.7, 2021, []), null);
});

test("a list refresh keeps what the filing itself said", () => {
  const saved = make({ attorney: "A Lawyer", nameStatus: "named", fromZone: "B1-1", decided: "2025-02-01" });
  const next = keepWhatWasRead(make({ outcome: "passed" }), saved);
  assert.deepEqual([next.outcome, next.attorney, next.nameStatus, next.fromZone, next.decided], ["passed", "A Lawyer", "named", "B1-1", "2025-02-01"]);
});

test("a rezoning not on the city map is placed only by a sure address match", async () => {
  const cases = [make({ address: "2119-2129 W Grand Ave", ward: null }), make({ address: "100 State St", ward: null }), make({ address: "9 N Nowhere Ave", ward: null })];
  const asked: string[] = [];
  const placed = await placeByAddress(cases, async (address) => {
    asked.push(address);
    return address.startsWith("2119") ? { kind: "one", match: { street: address, zip: null, lat: 41.891, lon: -87.68 } } : { kind: "none" };
  });
  assert.equal(placed, 1);
  assert.deepEqual(asked.sort(), ["2119 W GRAND AVE", "9 N NOWHERE AVE"]);
  assert.ok(cases[0].ward);
  assert.deepEqual([cases[1].ward, cases[2].lat], [null, null]);
});

test("the Board's signed result replaces a docket left at continued, and the latest one wins", () => {
  assert.equal(signedOutcome("ACTION OF BOARD- VARIATION GRANTED THE VOTE"), "granted");
  assert.equal(signedOutcome("ACTION OF BOARD-- WITHDRAWN ON MOTION OF THE APPLICANT"), "withdrawn");
  assert.equal(signedOutcome("ACTION OF BOARD-CASE CONTINUED TO MAY 17"), null);
  assert.equal(signedOutcome("application granted by the zoning administrator"), null);
  const c = make({ record: "59-24-Z", address: "2428 W. Erie St.", outcome: "continued" });
  const signed = (decisionDate: string, rawCaseText: string) =>
    ({ caseId: "59-24-Z", propertyAddress: "2428 W. Erie Street", representativeRaw: "Thomas Moore", applicantName: null, decisionDate, pdfUrl: "x", rawCaseText });
  addBoardNames([c], [signed("2024-04-19", "ACTION OF BOARD-WITHDRAWN"), signed("2024-02-16", "ACTION OF BOARD-VARIATION DENIED")], canonicalAttorney);
  assert.deepEqual([c.outcome, c.attorney], ["withdrawn", "Thomas S. Moore"]);
  assert.equal(keepWhatWasRead(make({ outcome: "continued" }), c).outcome, "withdrawn");
});

test("the applicant's own words are kept, and garbled scans are left out", () => {
  const form = (reason: string) => `11. Current Use of the Property: Vacant lot with no buildings. 12. Reason for rezoning the property: ${reason} 13. Describe the proposed use of the property after the rezoning. Indicate the number of dwelling units; and height of the proposed building. (BE SPECIFIC) Two homes, 30 feet tall. 14. The Affordable Requirements Ordinance`;
  const said = applicantStatement(form("The Applicant wants to develop the lot at 520 North Claremont with a new home. The amendment will allow the zoning lot to be divided."))!;
  assert.equal(said.currentUse, "Vacant lot with no buildings.");
  assert.match(said.reason!, /^The Applicant wants .* divided\.$/);
  assert.equal(said.proposedUse, "Two homes, 30 feet tall.");
  assert.equal(said.dividesLotFor, "520 North Claremont");
  assert.equal(applicantStatement(form("The proposed hiiilriing win havp twpnty-nno units on site"))!.reason, undefined);
  assert.equal(applicantStatement(form("To develop the lot at 520 North Claremont with a new home."))!.dividesLotFor, undefined);
  assert.equal(applicantStatement("nothing here"), null);
});

test("a rezoning refiled under a new number is one case, and separate applications stay separate", () => {
  const filing = (record: string, outcome: "pending" | "passed", filed: string, description: string, extra = {}) =>
    make({ record, kind: "rezoning", outcome, filed, description, address: description.match(/at (\d.*?)( - App.*)?$/)![1], nameStatus: "unreadable", ...extra });
  const title = "Zoning Reclassification Map No. 14-G at 6206 S Racine Ave";
  const { kept, dropped } = mergeRefiled([
    filing("O2023-52", "pending", "2023-01-18", `${title} - App No. 22070`, { nameStatus: "named", attorney: "Thomas S. Moore" }),
    filing("SO2023-0001907", "passed", "2023-01-18", `${title} - App No. 22070`),
    filing("O2015-5395", "pending", "2015-07-29", "Zoning Reclassification Map No. 1-F at 150 N Jefferson St"),
    filing("O2015-5406", "pending", "2015-07-29", "Zoning Reclassification Map No. 1-F at 150 N Jefferson St"),
    filing("O2024-1", "pending", "2024-01-18", `${title} - App No. 23500`),
    filing("O2012-9", "pending", "2012-01-18", title),
  ]);
  assert.deepEqual(kept.map((c) => c.record), ["SO2023-0001907", "O2015-5406", "O2024-1", "O2012-9"]);
  assert.deepEqual(dropped.sort(), ["O2015-5395", "O2023-52"]);
  assert.equal(kept[0].attorney, "Thomas S. Moore");
  assert.equal(clerkOutcome("Repealed"), "repealed");
});

test("a garbled applicant name is dropped, not shown", () => {
  assert.equal(readableName('^of"^^" ^ Company, LLC, an Illinois limited liability company'), null);
  assert.equal(readableName("|empo Realty Investments LLC"), null);
  assert.equal(readableName("| TECHCO SAVVY INC."), "TECHCO SAVVY INC.");
  assert.equal(readableName("GW Logan Square LLC"), "GW Logan Square LLC");
  assert.equal(readableName("O'Hare & Sons, Inc."), "O'Hare & Sons, Inc.");
});

test("a case number that belongs to another property is not shown", () => {
  const item = (ordinanceId: string) => ({ type: "zba", date: "2017-07-21", title: `ZBA Case ${ordinanceId}`, description: "", source: "", ordinanceId }) as any;
  const signed = [item("72-17-Z"), item("371-17-Z"), item("999-17-Z")];
  dropBorrowedNumbers(signed, new Set(["72-17-Z", "371-17-Z"]), new Set(["371-17-Z"]));
  assert.deepEqual(signed.map((s) => s.ordinanceId), [undefined, "371-17-Z", "999-17-Z"]);
});
