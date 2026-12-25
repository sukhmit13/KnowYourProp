import test from "node:test";
import assert from "node:assert/strict";
import { applyShortened, overLengthFields } from "./insightReportRepair";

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
