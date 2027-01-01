import test from "node:test";
import assert from "node:assert/strict";
import { deedCopy, deedOnList, savedDeedCopy } from "./deedCopies";
import { isOwnershipDeed } from "@shared/deedDocument";

const docs = [{ documentNumber: "9900000001", documentType: "SPECIAL WARRANTY DEED" }, { documentNumber: "9900000002", documentType: "MORTGAGE" }, { documentNumber: "9900000003", documentType: "TRUST DEED" }];
const pdf = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(900, 32)]);

test("only ownership deeds on the property's own list are served", () => {
  assert.equal(deedOnList(docs, "009900000001")?.documentNumber, "9900000001");
  for (const no of ["9900000002", "9900000003", "9900000009", "", "abc"]) assert.equal(deedOnList(docs, no), null, no);
  assert.deepEqual(["Quit Claim Deed", "Trustee's Deed", "DEED IN TRUST", "Deed in Lieu", "DEED OF TRUST", "Release Deed"].map(isOwnershipDeed), [true, true, true, true, false, false]);
});

test("a deed is downloaded once, shared by everyone waiting, then read from the saved copy", async () => {
  let downloads = 0;
  const get = async (_pin: string, numbers: Set<string>) => { downloads++; await new Promise((r) => setTimeout(r, 20)); return new Map(Array.from(numbers).map((n) => [n, pdf] as [string, Buffer])); };
  const number = String(Date.now()), list = [{ documentNumber: number, documentType: "WARRANTY DEED" }];
  const [a, b] = await Promise.all([deedCopy("1", list, number, get), deedCopy("1", list, number, get)]);
  assert.ok(a!.equals(pdf) && b!.equals(pdf));
  assert.ok((await deedCopy("1", list, "00" + number, get))!.equals(pdf));
  assert.equal(downloads, 1);
  const other = String(Date.now() + 7);
  assert.equal(await deedCopy("1", [{ documentNumber: other, documentType: "DEED" }], other, async () => new Map([[other, Buffer.from("<html>not a pdf</html>".repeat(40))]])), null);
  assert.equal(await savedDeedCopy(other), null, "a page that is not a PDF is never kept");
});
