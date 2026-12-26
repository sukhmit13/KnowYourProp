import assert from "node:assert/strict";
import { test } from "node:test";
import { centersNeeded, classifyChildcare, ratioText } from "./childcareDesert";

test("only more than three children per slot is a desert", () => {
  assert.equal(classifyChildcare(300, 100).status, "not_desert");
  assert.equal(classifyChildcare(301, 100).status, "desert");
  assert.deepEqual(classifyChildcare(539, 0), { childrenPerSlot: null, status: "desert", statusLabel: "Childcare desert (no licensed slots)" });
});
test("a handful of children is not a desert, and a desert never reads as 3.0", () => {
  assert.equal(classifyChildcare(50, 0).status, "unknown");
  assert.equal(classifyChildcare(0, 140).status, "unknown");
  assert.equal(ratioText(3.01), "3.01");
  assert.equal(ratioText(2.98), "3.0");
  assert.equal(ratioText(4.21), "4.2");
});
test("centers needed rounds up to whole centers", () => {
  assert.deepEqual(centersNeeded(300, 100, 1.5, 78), { targetSlots: 200, slotGap: 100, centers: 2 });
  assert.equal(centersNeeded(100, 200, 1, 78).centers, 0);
});
