import assert from "node:assert/strict";
import test, { after } from "node:test";
import { eq, like, sql } from "drizzle-orm";
import { lienCache } from "@shared/schema";
import { LookupBusy, lookupState, startLookup } from "./countyLookups";

const skip = process.env.DATABASE_URL ? false : "needs a database";
const { db } = await import("./db");
const { getLienData } = await import("./lienSearch");
const pin = "99999999990001", id = `title:${pin}`, OWNER = "TEST OWNER";
const doc = (documentNumber: string, detailStatus: string) => ({ documentNumber, documentType: "MORTGAGE", recordedDate: "1/2/2024",
  grantor: OWNER, grantee: "BANK", amount: 1, category: "mortgage", viewLink: "x", detailStatus });
const clean = async () => {
  await db.execute(sql`DELETE FROM county_lookups WHERE pin LIKE ${`%${pin}%`}`).catch(() => {});
  await db.delete(lienCache).where(like(lienCache.pin, pin));
};
if (!skip) after(async () => { await clean(); });
const save = (detailStatus: string) => db.insert(lienCache).values({ pin, documentsJson: [doc("1", "complete"), doc("2", detailStatus)] as any,
  scrapedAt: new Date(), ownerName: OWNER, ownerLiensJson: [], ownerLienScrapedAt: new Date(), legalDescriptionPinsJson: [] });

test("every server sees a running title lookup and shows what it has found so far", { skip }, async () => {
  await clean();
  await save("pending");
  let release!: () => void;
  const other = await startLookup(id, () => new Promise<void>(resolve => { release = resolve; }));
  const during = await getLienData(pin);
  assert.equal(during.detailsPending, true);
  assert.equal(during.documents.length, 2);
  assert.equal(during.documents[1].detailStatus, "pending");
  release();
  await other.finished;
  await db.update(lienCache).set({ documentsJson: [doc("1", "complete"), doc("2", "complete")] as any }).where(eq(lienCache.pin, pin));
  const done = await getLienData(pin);
  assert.equal(done.detailsPending, false, "the debt timeline may start");
  assert.equal(done.isStale, false);
  assert.equal(await lookupState(id), "idle", "a fresh record starts nothing");
});

test("details left pending by a failed lookup are reported as not read, not awaited forever", { skip }, async () => {
  await clean();
  await save("pending");
  await (await startLookup(id, async () => { throw new Error("blocked"); })).finished;
  const result = await getLienData(pin);
  assert.equal(result.detailsPending, false);
  assert.equal(result.detailsUnavailable, true);
  assert.equal(result.documents[1].detailStatus, "unavailable");
});

test("a failing lookup gets two quick second chances, then rests; waiting for a place is not a failure", { skip }, async () => {
  await clean();
  const quick = { quickRetries: 2 };
  const minuteLater = () => db.execute(sql`UPDATE county_lookups SET failed_at = failed_at - interval '61 seconds' WHERE pin = ${id}`);
  const fail = async (error: Error) => { await (await startLookup(id, async () => { throw error; })).finished; };
  for (let i = 0; i < 5; i++) await fail(new LookupBusy("busy"));
  for (let i = 0; i < 2; i++) {
    await fail(new Error("blocked"));
    assert.equal(await lookupState(id, quick), "failed");
    await minuteLater();
    assert.equal(await lookupState(id, quick), "idle");
  }
  await fail(new Error("blocked"));
  await minuteLater();
  assert.equal(await lookupState(id, quick), "failed");
});

test("a shared report reads saved records without starting a lookup", { skip }, async () => {
  await clean();
  const result = await getLienData(pin, { cacheOnly: true });
  assert.equal(result.detailsPending, false);
  assert.equal(await lookupState(id), "idle");
});

test("documents are read during the title lookup, once, and the debt record waits for them", { skip }, async () => {
  const { prepareRecordedDocuments, recordedDocumentsReady } = await import("./debtSnapshot");
  await clean();
  let release!: () => void, reads = 0;
  const read = () => { reads++; return new Promise<void>(resolve => { release = resolve; }); };
  assert.equal(await prepareRecordedDocuments(pin, read), true);
  assert.equal(await prepareRecordedDocuments(pin, read), false, "repeated page checks start nothing");
  assert.equal(reads, 1);
  let ready = false;
  const waiting = recordedDocumentsReady(pin, { everyMs: 20 }).then(() => { ready = true; });
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(ready, false);
  release();
  await waiting;
  await recordedDocumentsReady("99999999990002"); // nothing running: no wait
});

test("a deed read before its detail page opened still gets the recorded amount", async () => {
  const { withIndexAmount } = await import("./recorderDocIngest");
  const deed = (amount: number | null) => ({ index_consideration_amount: amount }) as any;
  const row = (amount: number) => ({ documentNumber: "1", documentType: "DEED", recordedDate: "", category: "deed", amount }) as any;
  assert.equal(withIndexAmount(deed(null), row(0)).index_consideration_amount, null);
  assert.equal(withIndexAmount(deed(null), row(475000)).index_consideration_amount, 475000);
  assert.equal(withIndexAmount(deed(450000), row(475000)).index_consideration_amount, 450000);
});

test("a record with unread documents is looked up again the next day, a complete one is not", { skip }, async () => {
  const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000);
  for (const [detailStatus, isStale] of [["unavailable", true], ["complete", false]] as const) {
    await clean();
    await save(detailStatus);
    await db.update(lienCache).set({ scrapedAt: twoDaysAgo }).where(eq(lienCache.pin, pin));
    assert.equal((await getLienData(pin, { cacheOnly: true })).isStale, isStale);
  }
});

test("an owner search that just ended is not started again, and an appeal never starts one", { skip }, async () => {
  await clean();
  await save("complete");
  const owner = `owner:${pin}:${OWNER}`, started = async () => ((await db.execute(sql`SELECT 1 FROM county_lookups WHERE pin = ${owner}`)) as any).rows.length;
  await getLienData(pin);
  assert.equal(await started(), 0, "saved a moment ago");
  await db.update(lienCache).set({ ownerLienScrapedAt: null }).where(eq(lienCache.pin, pin));
  const result = await getLienData(pin, { ownerSearch: false });
  assert.equal(result.ownerLiensPending, false);
  assert.equal(await started(), 0, "overdue, but an appeal reads the property only");
});
