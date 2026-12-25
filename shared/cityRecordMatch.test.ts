import assert from "node:assert/strict";
import test from "node:test";
import { cityRecordFor, docketNumbers } from "./cityRecordMatch";

const violations = [
  { id: "1", violationCode: "CN063014", violationDate: "2019-07-03T00:00:00.000", violationDescription: "CHIMNEY" },
  { id: "2", violationCode: "NC2071", violationDate: "2019-07-03T00:00:00.000", violationDescription: "WORK NOT ALLOWED" },
  { id: "3", violationCode: "CN063014", violationDate: "2015-02-01T00:00:00.000", violationDescription: "CHIMNEY" },
  { id: "4", violationCode: "CN104025", violationDate: "2019-07-03T00:00:00.000", violationDescription: "MAINTAIN WINDOW SASH" },
];
const hearings = [
  { id: "19BT08245A", cited: [{ code: "063014", date: "2019-07-03" }, { code: "002071", date: "2019-07-03" }] },
  { id: "21BT01442A", cited: [{ code: "104025", date: "2019-07-03" }] },
];
const records = { violations, hearings, scofflaw: { caseNumber: "19-M1-401234" } };
const filing = (details: any, extra: any = {}, recordedDate = "06/01/2021") => ({ documentNumber: "2115200001", recordedDate, documentType: "LIEN",
  extracted: { doc_type: "judgment_lien", extraction_confidence: "high", filing_details: { document_title: null, basis: null, creditor: "City of Chicago", debtor: null, court: null, case_number: null, ...details }, ...extra } });
const ids = (match: ReturnType<typeof cityRecordFor>) => match?.violations.map((v: any) => v.id);

test("a docket number leads to its own case and its own violations only", () => {
  for (const claim of [filing({ case_number: "19BT08245A" }), filing({ case_number: "19 BT 08245" }), filing({ case_number: "2020-M1-600001" }, { city_dockets: ["19BT08245A"] })]) {
    const match = cityRecordFor(claim, records);
    assert.equal(match?.basis, "case");
    assert.deepEqual([match?.hearings.map((h: any) => h.id), ids(match)], [["19BT08245A"], ["1", "2"]]);
  }
});
test("a filing that names no violation gets the last citation before it, marked as only that", () => {
  const lawsuit = filing({ basis: "violations of the Municipal Code of Chicago", case_number: "2019 M1 401234" }, { doc_type: "lis_pendens" });
  const match = cityRecordFor(lawsuit, records);
  assert.deepEqual([match?.basis, ids(match), match?.onScofflawList], ["date", ["1", "2", "4"], true]);
  assert.deepEqual(ids(cityRecordFor({ ...lawsuit, recordedDate: "06/01/2016" }, records)), ["3"]);
  assert.deepEqual(ids(cityRecordFor({ ...lawsuit, recordedDate: "06/01/2010" }, records)), []);
});
test("other filings, and documents that could not be read well, are never tied to a violation", () => {
  assert.equal(cityRecordFor(filing({ creditor: "Acme Bank", basis: "breach of contract", case_number: "2019 L 001234" }), records), null);
  assert.equal(cityRecordFor(filing({ basis: "unpaid water service" }), records), null);
  assert.equal(cityRecordFor(filing({ case_number: "19BT08245A" }, { extraction_confidence: "low" }), records), null);
  assert.equal(cityRecordFor(filing({ case_number: null }), { violations, hearings: [{ id: "" }], scofflaw: { caseNumber: "" } }), null);
});
test("docket numbers are read as printed", () => {
  assert.deepEqual(docketNumbers("Docket #: 19BT08245A, 19 BN 00246A; PIN 20-10-306-060 Doc 2115200001 19BT08245A"), ["19BT08245A", "19BN00246A"]);
});
