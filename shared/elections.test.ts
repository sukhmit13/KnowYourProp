import assert from "node:assert/strict";
import { test } from "node:test";
import { areaLean, type AreaPresidentialVote } from "./elections";

const races = (...margins: number[]) => margins.map((margin, i) => ({ year: 2024 - i * 4, margin }) as AreaPresidentialVote);

test("the voting label follows the average margin, for either party", () => {
  assert.deepEqual(areaLean(races(50, 40, 36)), { average: 42, label: "Strongly Democratic", change: "Margin moved 14.0 points toward Democrats, 2016 to 2024" });
  assert.equal(areaLean(races(-38, -35, -20))!.label, "Moderately Republican");
  assert.equal(areaLean(races(-38, -35, -20))!.change, "Margin moved 18.0 points toward Republicans, 2016 to 2024");
  assert.equal(areaLean(races(14, 10))!.label, "Swing Area");
  assert.equal(areaLean([]), null);
});
