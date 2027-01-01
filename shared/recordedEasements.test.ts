import assert from "node:assert/strict";
import test from "node:test";
import { isLandRecord, recordedLimits, withLandRecordsSorted } from "./recordedEasements";

const doc = (documentType: string, category: string, recordedDate = "01/02/2015", documentNumber = "1") =>
  ({ documentType, category, recordedDate, documentNumber, grantor: "A", grantee: "B", amount: 0 }) as any;

test("easements and covenants are land records; deeds and loans that mention one are not", () => {
  for (const type of ["EASEMENT", "GRANT OF EASEMENT", "EASEMENT AGREEMENT", "RELEASE OF EASEMENT", "RESTRICTIVE COVENANT", "COVENANTS", "PARTY WALL AGREEMENT", "ENCROACHMENT AGREEMENT"]) assert.equal(isLandRecord(type), true, type);
  for (const type of ["WARRANTY DEED", "DEED WITH EASEMENT", "MORTGAGE", "RELEASE", "GRANT", "ASSIGNMENT", "", null]) assert.equal(isLandRecord(type), false, String(type));
});

test("a grant of easement is no longer a deed, and a release of easement no longer a loan release", () => {
  const sorted = withLandRecordsSorted([doc("GRANT OF EASEMENT", "deed"), doc("RELEASE OF EASEMENT", "release"), doc("WARRANTY DEED", "deed"), doc("RELEASE", "release")]);
  assert.deepEqual(sorted.map((d) => d.category), ["other", "other", "deed", "release"]);
});

test("the list is newest first, marks a release and carries no names", () => {
  const list = recordedLimits([doc("GRANT OF EASEMENT", "deed", "01/02/2015", "1"), doc("MORTGAGE", "mortgage"), doc("RELEASE OF EASEMENT", "release", "03/04/2020", "2")]);
  assert.deepEqual(list, [
    { documentNumber: "2", type: "Release of Easement", recordedDate: "03/04/2020", ended: true },
    { documentNumber: "1", type: "Grant of Easement", recordedDate: "01/02/2015", ended: false },
  ]);
  assert.deepEqual(recordedLimits(null), []);
});
