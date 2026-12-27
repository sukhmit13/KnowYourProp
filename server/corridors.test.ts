import assert from "node:assert/strict";
import test from "node:test";
import { getDevelopmentCorridor } from "./corridors";

test("a corridor needs both its street name and its place on the map", () => {
  assert.equal(getDevelopmentCorridor("7000 W Chicago Ave", 41.895, -87.8), null);
  assert.equal(getDevelopmentCorridor("100 W Chicago Ave", 41.896, -87.69)?.name, "Chicago Avenue");
  assert.equal(getDevelopmentCorridor("100 N Milwaukee Ave", 41.9155, -87.6885)?.key, "milwaukee_avenue");
  assert.equal(getDevelopmentCorridor("100 W Chicago Ave", null, null), null);
});
