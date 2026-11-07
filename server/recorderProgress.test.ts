import test from "node:test";
import assert from "node:assert/strict";
import { createRecorderProgressReader, normalizeRecorderCheckpoint, settleRecorderCheckpoint } from "./recorderProgress";
import { runRecorderDetailQueue } from "./recorderDetailQueue.mjs";

const documents = Array.from({ length: 51 }, (_, n) => ({
  documentNumber: String(1710757000 + n), documentType: "MORTGAGE", recordedDate: "4/17/2017",
  category: "mortgage", amount: 0, detailStatus: "pending",
}));
const index = { success: true, searchVerified: true, documents, scrapedAt: "2026-11-07T20:00:00Z" };

test("51 verified index rows survive a timeout and a truncated final JSON frame", () => {
  const saved: any[] = [];
  const reader = createRecorderProgressReader(result => saved.push(result));
  const first = JSON.stringify(index) + "\n";
  reader.push(first.slice(0, 93));
  assert.equal(saved.length, 0);
  reader.push(first.slice(93));
  const progress = { ...index, ownerName: "VERIFIED BORROWER", documents: documents.map((d, n) =>
    n === 0 ? { ...d, detailStatus: "complete", amount: 400000, grantor: "VERIFIED BORROWER" } : d) };
  reader.push(JSON.stringify(progress) + "\n");
  reader.push('{"success":true,"documents":[');
  reader.end();
  const settled = settleRecorderCheckpoint(saved.at(-1));
  assert.equal(settled.documents.length, 51);
  assert.equal(settled.documents[0].amount, 400000);
  assert.equal(settled.ownerName, "VERIFIED BORROWER");
  assert.equal(settled.documents.filter(d => d.detailStatus === "unavailable").length, 50);
  assert.equal(settled.documents[0].detailStatus, "complete");
});

test("failed, blocked and unverified output cannot replace previously verified history", () => {
  const saved: any[] = [];
  const reader = createRecorderProgressReader(result => saved.push(result));
  reader.push(JSON.stringify(index) + "\n");
  for (const value of [
    { error: "browser terminated" }, { documents: [] }, { success: true, searchVerified: true, documents: [] },
    { ...index, searchVerified: false }, { ...index, documents: [{ documentNumber: "", documentType: "" }] },
  ]) reader.push(JSON.stringify(value) + "\n");
  reader.end();
  assert.equal(saved.at(-1).documents.length, 51);
});

test("legacy single JSON and explicitly verified empty searches are supported", () => {
  const saved: any[] = [];
  const reader = createRecorderProgressReader(result => saved.push(result));
  reader.push(JSON.stringify({ success: true, searchVerified: true, noResults: true, documents: [] }));
  reader.end();
  assert.deepEqual(saved[0].documents, []);
});

test("repeated instruments are deduplicated and detail evidence is preserved", () => {
  const doc = { ...documents[0], amount: 400000, detailStatus: "complete", maturityDate: "APRIL 17 2037",
    releasesDocNumbers: ["1111111111"], viewLink: "https://crs.cookcountyclerkil.gov/Document/Detail" };
  const result = normalizeRecorderCheckpoint({ ...index, documents: [doc, doc] });
  assert.equal(result.documents.length, 1);
  assert.equal(result.documents[0].amount, 400000);
  assert.equal(result.documents[0].maturityDate, "APRIL 17 2037");
  assert.deepEqual(result.documents[0].releasesDocNumbers, ["1111111111"]);
});

test("51 detail tasks share three workers instead of 51 browser sessions", async () => {
  let active = 0, maximum = 0;
  const done = new Set();
  await runRecorderDetailQueue(documents, async (doc: any) => {
    active++; maximum = Math.max(maximum, active);
    await new Promise(resolve => setImmediate(resolve));
    done.add(doc.documentNumber); active--;
  });
  assert.equal(done.size, 51);
  assert.equal(maximum, 3);
});

test("no more work starts after the session's detail deadline", async () => {
  let time = 0, completed = 0;
  await runRecorderDetailQueue(documents, async () => { time += 10; completed++; },
    { concurrency: 1, deadline: 30, now: () => time });
  assert.equal(completed, 3);
});
