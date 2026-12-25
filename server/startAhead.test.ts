import test from "node:test";
import assert from "node:assert/strict";
import { isComplete, recent, watched } from "./sharedCache";

test("one lookup serves everyone, and a failure is told to all who joined and asked again", async () => {
  let calls = 0;
  const ok = () => recent("ok", async () => ++calls);
  assert.deepEqual(await Promise.all([ok(), ok(), ok()]), [1, 1, 1]);

  let fails = 0;
  const failing = () => watched(() => recent("bad", async () => { fails++; throw new Error("down"); }).catch(() => []));
  const [first, joined] = await Promise.all([failing(), failing()]);
  assert.deepEqual([first.allAnswered, joined.allAnswered, fails], [false, false, 1]);
  await failing();
  assert.equal(fails, 2);

  // A source that swallows its own error still counts as failed for whoever joins.
  const quiet = () => watched(() => recent("quiet", () => recent("inner", async () => { throw new Error("down"); }).catch(() => [])));
  assert.deepEqual((await Promise.all([quiet(), quiet()])).map(a => a.allAnswered), [false, false]);
});

test("building records with a piece missing are not saved for others", () => {
  const whole = { addresses: [], permits: { missedAddresses: [] }, violations: { missedAddresses: [] }, hearings: { cases: [], missed: [] }, scofflaw: { lists: [] } };
  const kept = (body: any) => isComplete("/api/permits-violations-combined", body);
  assert.equal(kept(whole), true);
  assert.equal(kept({ ...whole, hearings: null }), false);
  assert.equal(kept({ ...whole, scofflaw: null }), false);
  assert.equal(kept({ ...whole, permits: { missedAddresses: ["this parcel number"] } }), false);
});
