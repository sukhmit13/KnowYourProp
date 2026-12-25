import assert from "node:assert/strict";
import test from "node:test";
import { askCounty } from "./askCounty";
import { watched } from "./sharedCache";

/** Each entry is one county request: how long it takes, and its HTTP status. */
async function run(plan: Array<[number, number]>) {
  let asked = 0;
  const original = globalThis.fetch;
  globalThis.fetch = (async () => {
    const [ms, status] = plan[asked++];
    await new Promise(resolve => setTimeout(resolve, ms));
    return new Response(JSON.stringify([asked]), { status });
  }) as typeof fetch;
  const started = Date.now();
  try {
    const { value } = await watched(() => askCounty("https://county.test", 100));
    return { ok: value.ok, asked, ms: Date.now() - started };
  } finally { globalThis.fetch = original; }
}

test("a quick answer is asked for once", async () => {
  const result = await run([[10, 200]]);
  assert.deepEqual([result.ok, result.asked], [true, 1]);
});
test("a stalled request is overtaken by a second one", async () => {
  const result = await run([[1500, 200], [10, 200]]);
  assert.deepEqual([result.ok, result.asked], [true, 2]);
  assert.ok(result.ms < 1000, `${result.ms} ms`);
});
test("an error is asked again at once, and two errors are a failure, not an empty answer", async () => {
  const again = await run([[1, 500], [1, 200]]);
  assert.deepEqual([again.ok, again.asked], [true, 2]);
  assert.equal((await run([[1, 500], [1, 500]])).ok, false);
});
test("when two requests stall, a third overtakes them", async () => {
  const result = await run([[1500, 200], [1500, 200], [10, 200]]);
  assert.deepEqual([result.ok, result.asked], [true, 3]);
  assert.ok(result.ms < 1000, `${result.ms} ms`);
});
