import assert from "node:assert/strict";
import test from "node:test";
import { commercialZoningNear } from "./commercialZoningNearby";

const map = (...zones: string[]) => async () => ({ features: zones.map((ZONE_CLASS) => ({ attributes: { ZONE_CLASS } })) });

test("only business, commercial and downtown districts count", async () => {
  assert.deepEqual((await commercialZoningNear(41.9, -87.7, map("RS-3", "C1-2", "B3-2", "B3-2", "PD 1457", "RT-4", "DX-5"))).districts, ["B3-2", "C1-2", "DX-5"]);
  assert.deepEqual((await commercialZoningNear(41.9, -87.7, map("RS-3", "RT-4", "PMD 4", "POS-1"))).districts, []);
});

test("a failed or empty answer is an error, never a no", async () => {
  await assert.rejects(commercialZoningNear(41.9, -87.7, map()));
  await assert.rejects(commercialZoningNear(41.9, -87.7, async () => ({})));
});
