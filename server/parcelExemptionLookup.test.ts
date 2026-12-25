import assert from "node:assert/strict";
import test from "node:test";
import { createParcelExemptionLookup } from "./parcelExemptionLookup";
import { buildZeroTaxReview, needsExemptRegister, needsZeroTaxReview, type ParcelExemptionLookup } from "../shared/zeroTaxReview";

const pin = "13224290020000";
const now = Date.parse("2026-11-27T18:00:00Z");
const rows = [2025, 2024].map(year => ({ pin, year: String(year), owner_name: "NATL COL OF NAPRAPATHY", class: "EX" }));
const tax = { pin, propertyClass: "592", taxYearMostRecent: 2026, totalAnnualTaxAmount: null,
  taxYears: [2025, 2024].map(year => ({ year, billed: 0 })) };

function setup(response: unknown = rows, status = 200) {
  const cache = new Map<string, ParcelExemptionLookup>();
  let calls = 0;
  let time = now;
  const lookup = createParcelExemptionLookup({
    now: () => time,
    read: async key => cache.get(key) ?? null,
    write: async (key, value) => { cache.set(key, value); },
    fetcher: (async url => {
      calls++;
      assert.equal(new URL(String(url)).searchParams.get("pin"), pin);
      return new Response(JSON.stringify(response), { status });
    }) as typeof fetch,
  });
  return { lookup, cache, calls: () => calls, advance: (ms: number) => { time += ms; } };
}

test("zero-tax check matches the exact parcel and tax years without carrying exemption into 2026", async () => {
  const { lookup } = setup();
  const found = await lookup(pin);
  assert.equal(found.status, "matched");
  const review = buildZeroTaxReview(tax, found);
  assert.deepEqual(review.matchedZeroAmountYears, [2025, 2024]);
  assert.equal(review.assessmentClass, "592");
  assert.equal(review.assessmentYear, 2026);
  assert.ok(!review.records.some(record => record.year === 2026));
});

test("zero billed or explicit zero total triggers checking, not a paid positive bill with zero due", () => {
  assert.equal(needsZeroTaxReview(tax), true);
  assert.equal(needsZeroTaxReview({ ...tax, taxYears: [], totalAnnualTaxAmount: 0 }), true);
  assert.equal(needsZeroTaxReview({ ...tax, taxYears: [{ year: 2025, billed: 1000 }], totalAnnualTaxAmount: 1000 }), false);
  assert.equal(needsZeroTaxReview({ ...tax, taxYears: [], propertyClass: "EX" }), true);
});

test("concurrent and repeat reports share source retrieval until the 14-day expiry", async () => {
  const env = setup();
  const [a, b] = await Promise.all([env.lookup(pin), env.lookup(pin)]);
  assert.deepEqual(a, b);
  await env.lookup(pin);
  assert.equal(env.calls(), 1);
  env.advance(14 * 24 * 60 * 60 * 1000 - 1);
  await env.lookup(pin);
  assert.equal(env.calls(), 1);
  env.advance(1);
  await env.lookup(pin);
  assert.equal(env.calls(), 2);
});

test("a new lookup instance reuses persisted results older than one day", async () => {
  const env = setup();
  const found = await env.lookup(pin);
  let calls = 0;
  const lookup = createParcelExemptionLookup({
    now: () => now + 7 * 24 * 60 * 60 * 1000,
    read: async key => env.cache.get(key) ?? null,
    write: async () => {},
    fetcher: (async () => { calls++; throw new Error("Must reuse persisted cache"); }) as typeof fetch,
  });
  assert.deepEqual(await lookup(pin), found);
  assert.equal(calls, 0);
});

test("empty register results differ from unavailable sources, and both are bounded", async () => {
  const empty = setup([]);
  assert.equal((await empty.lookup(pin)).status, "not_found");
  empty.advance(14 * 24 * 60 * 60 * 1000 - 1);
  assert.equal((await empty.lookup(pin)).status, "not_found");
  assert.equal(empty.calls(), 1);
  empty.advance(1);
  await empty.lookup(pin);
  assert.equal(empty.calls(), 2);
  const failed = setup({ error: "Unavailable" }, 503);
  assert.equal((await failed.lookup(pin)).status, "unavailable");
  await failed.lookup(pin);
  assert.equal(failed.calls(), 1);
  failed.advance(60_001);
  await failed.lookup(pin);
  assert.equal(failed.calls(), 2);
});

test("unexpected parcel, year or class never becomes exemption evidence", async () => {
  for (const bad of [{ ...rows[0], pin: "99999999999999" }, { ...rows[0], year: "bad" }, { ...rows[0], class: "" }]) {
    assert.equal((await setup([bad]).lookup(pin)).status, "unavailable");
  }
  await assert.rejects(setup().lookup("invalid"), /14-digit PIN/);
});

test("a parcel listed with another class is shown with that class, never as fully exempt", async () => {
  const listed = await setup([{ ...rows[0], class: "212" }]).lookup(pin);
  assert.deepEqual([listed.status, listed.records[0].classCode], ["matched", "212"]);
  assert.deepEqual(buildZeroTaxReview(tax, listed).matchedZeroAmountYears, []);
});

test("the Assessor's $0 bill is checked even when the Treasurer has not answered", () => {
  const assessorOnly = { ...tax, taxYears: [], assessorBills: { years: [{ year: 2025, billed: 0 }, { year: 2024, billed: 0 }] } };
  assert.equal(needsZeroTaxReview(assessorOnly), true);
  // A gap in the Treasurer's page is not a $0 bill when the Assessor has the amount.
  assert.equal(needsZeroTaxReview({ ...tax, assessorBills: { years: [{ year: 2025, billed: 900 }, { year: 2024, billed: 800 }] } }), false);
  const exemptions = [{ year: "2025", amounts: { homeowner: 700.5, senior: 300, wwiiVeterans: 0 } }, { year: "2024", amounts: { homeowner: 0 } }];
  const review = buildZeroTaxReview(assessorOnly, { status: "not_found", checkedAt: "", records: [] }, exemptions);
  assert.deepEqual(review.coveredYears, [{ year: 2025, types: ["Homeowner", "Senior"], amount: 1000.5 }]);
  assert.equal(needsExemptRegister(assessorOnly, exemptions), true, "2024 is still unexplained");
  assert.equal(needsExemptRegister({ ...assessorOnly, assessorBills: { years: [{ year: 2025, billed: 0 }] } }, exemptions), false);
});
