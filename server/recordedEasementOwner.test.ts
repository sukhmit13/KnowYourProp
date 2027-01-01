import assert from "node:assert/strict";
import test from "node:test";
process.env.DATABASE_URL ||= "postgres://postgres@127.0.0.1:5544/t_after";

test("a newer grant of easement saved as a deed never replaces the owner's deed", async () => {
  const { deriveResult } = await import("./lienSearch");
  const doc = (documentNumber: string, documentType: string, category: string, recordedDate: string) =>
    ({ documentNumber, documentType, category, recordedDate, grantor: "X", grantee: "Y", amount: 0 }) as any;
  const result = deriveResult("00000000000000", [doc("2", "GRANT OF EASEMENT", "deed", "05/01/2020"), doc("1", "WARRANTY DEED", "deed", "01/01/2010")], "2027-01-01", false);
  assert.deepEqual(result.deeds.map((d) => d.documentNumber), ["1"]);
  assert.deepEqual(result.other.map((d) => d.documentNumber), ["2"]);
});
