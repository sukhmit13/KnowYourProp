import { validateInsightEditorialPolicy } from "./insightReportPolicy";
import test from "node:test";
import assert from "node:assert/strict";
import { applyShortened, dropUnflaggedTitleFindings, overLengthFields } from "./insightReportRepair";

test("finds only over-length text and replaces only those fields", () => {
  const content = {
    our_take: { headline: "h".repeat(103), body: "fine" },
    findings: [{ status: "red", title: "t", body: "b".repeat(302) }],
    sources: "ok",
  };
  const fields = overLengthFields(content);
  assert.deepEqual(fields.map(f => f.path), ["our_take.headline", "findings.0.body"]);
  applyShortened(content, fields, { "our_take.headline": "Short", "findings.0.body": "Brief", "findings.0.status": "green" });
  assert.equal(content.our_take.headline, "Short");
  assert.equal(content.findings[0].body, "Brief");
  assert.equal(content.findings[0].status, "red");
});

test("unflagged title cards are removed, flagged ones stay", () => {
  const make = (flagged: boolean) => ({ metadata: { title_status: { flagged } }, findings: ["No liens found", "a", "b", "c", "d"].map(title => ({ title })) });
  assert.equal(dropUnflaggedTitleFindings(make(false)).findings.length, 4);
  assert.equal(dropUnflaggedTitleFindings(make(true)).findings.length, 5);
});

test("punctuated professional names and 'current ... ZIP' wording are accepted", () => {
  const content: any = { metadata: { title_status: { flagged: false } }, our_take: { headline: "h", body: "The current use of this ZIP 60618 parcel." }, steps: [],
    findings: [{ title: "Appeals", body: "Jennifer L. Kanik filed appeals." }] };
  validateInsightEditorialPolicy(content, { taxAttorneyNames: ["JENNIFER L KANIK"] });
});
