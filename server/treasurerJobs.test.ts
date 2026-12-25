import assert from "node:assert/strict";
import test, { after } from "node:test";
import { eq, sql } from "drizzle-orm";
import { db, pool } from "./db";
import { propertyTaxCache } from "@shared/schema";
import { lookupState, startLookup } from "./treasurerJobs";
import { getPropertyTax, saveTreasurerBill } from "./propertyTax";

// Needs a real database, because the database is what several servers share.
const skip = !process.env.DATABASE_URL?.includes("127.0.0.1");
const pins = ["99000000000001", "99000000000002", "99000000000003", "99000000000004"];
const clean = async () => { for (const pin of pins) {
  await db.execute(sql`DELETE FROM treasurer_lookups WHERE pin = ${pin}`).catch(() => {});
  await db.delete(propertyTaxCache).where(eq(propertyTaxCache.pin, pin));
} };
after(async () => { if (!skip) await clean(); await pool.end(); });

test("one property is looked up once, however many ask at the same moment", { skip }, async () => {
  await clean();
  let runs = 0, release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const asks = await Promise.all(Array.from({ length: 8 }, () => startLookup(pins[0], async () => { runs++; await gate; })));
  assert.equal(asks.filter(ask => ask.started).length, 1);
  assert.equal(await lookupState(pins[0]), "running", "every server sees it running");
  release();
  await Promise.all(asks.map(ask => ask.finished));
  assert.equal(runs, 1);
  assert.equal(await lookupState(pins[0]), "idle");
});

test("a failure is shared, and a retry can start", { skip }, async () => {
  await (await startLookup(pins[1], async () => { throw new Error("county down"); })).finished;
  assert.equal(await lookupState(pins[1]), "failed");
  await (await startLookup(pins[1], async () => {})).finished;
  assert.equal(await lookupState(pins[1]), "idle");
});

test("a lookup whose server stopped is picked up again, but not forever", { skip }, async () => {
  const abandon = () => db.execute(sql`UPDATE treasurer_lookups SET heartbeat_at = now() - interval '2 minutes' WHERE pin = ${pins[2]}`);
  const never = () => new Promise<void>(() => {});
  assert.equal((await startLookup(pins[2], never)).started, true);
  await abandon();
  assert.equal(await lookupState(pins[2]), "idle", "the next request may restart it");
  assert.equal((await startLookup(pins[2], never)).started, true);
  await abandon();
  assert.equal(await lookupState(pins[2]), "idle");
  assert.equal((await startLookup(pins[2], never)).started, true);
  await abandon();
  assert.equal(await lookupState(pins[2]), "failed", "it stops instead of restarting without end");
});

test("a verified bill is saved for a new property and never replaced by an empty one", { skip }, async () => {
  const year = { year: 2025, billed: 100, installment1: 60, installment2: 40, amountDue: 0, status: "paid" as const };
  const bill = { totalAnnualTaxAmount: 100, paymentStatus: "current" as const, taxYears: [year], soldTaxYears: [], mailingOwnerName: null };
  await Promise.all([saveTreasurerBill(pins[3], bill), saveTreasurerBill(pins[3], bill)]);
  await saveTreasurerBill(pins[3], { ...bill, totalAnnualTaxAmount: null, paymentStatus: "unknown", taxYears: [] });
  const [row] = await db.select().from(propertyTaxCache).where(eq(propertyTaxCache.pin, pins[3]));
  assert.equal(Number(row.totalAnnualTaxAmount), 100);
  assert.equal(row.paymentStatus, "current");
});

test("a page keeps checking while another server retrieves the bill, then shows it", { skip }, async () => {
  const pin = pins[0];
  await clean();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const year = { year: new Date().getFullYear() - 1, billed: 100, installment1: 60, installment2: 40, amountDue: 0, status: "paid" as const };
  const other = await startLookup(pin, async () => {
    await gate;
    await saveTreasurerBill(pin, { totalAnnualTaxAmount: 100, paymentStatus: "current", taxYears: [year], soldTaxYears: [], mailingOwnerName: null });
  });
  const waiting = await getPropertyTax(pin);
  assert.equal(waiting.treasurerLookupStatus, "pending");
  assert.equal(waiting.paymentStatus, null);
  const pressed = Date.now();
  const refreshed = await getPropertyTax(pin);
  assert.equal((await getPropertyTax(pin, { forceRefresh: true })).treasurerLookupStatus, "pending");
  assert.equal(refreshed.treasurerLookupStatus, "pending");
  assert.ok(Date.now() - pressed < 20_000, "refresh answers inside the page's 25-second limit instead of waiting for the bill");
  const owners: any = await db.execute(sql`SELECT lost FROM treasurer_lookups WHERE pin = ${pin}`);
  assert.equal(owners.rows[0].lost, 0, "refresh joined the running lookup instead of starting another");
  release();
  await other.finished;
  const started = Date.now();
  const done = await getPropertyTax(pin);
  assert.equal(done.treasurerLookupStatus, "ready");
  assert.equal(done.paymentStatus, "current");
  assert.equal(done.totalAnnualTaxAmount, 100);
  assert.ok(done.treasurerScrapedAt);
  assert.ok(Date.now() - started < 1500, "later checks reuse the building facts");
  assert.equal(await lookupState(pin), "idle", "a fresh bill starts no new lookup");
});
