import assert from "node:assert/strict";
import test from "node:test";
import { r3File } from "./r3Areas";

const rows = Array.from({ length: 320 }, (_, i) => ({ GEOID: `17031${String(i).padStart(6, "0")}`, R3: i < 310 ? "Yes" : "No", HighNeedArea: i < 5 ? "Yes" : "No" }));

test("only R3 tracts are kept, and high need is kept apart", () => {
  const file: any = r3File(rows, "2026-12-27T00:00:00Z");
  assert.equal(file.targeted_geoids.length, 310);
  assert.equal(file.high_need_geoids.length, 5);
});
test("a short or unreadable answer never replaces the list", () => {
  assert.throws(() => r3File(rows.slice(0, 50), "now"));
  assert.throws(() => r3File([...rows, { GEOID: "17031", R3: "Yes", HighNeedArea: "No" }], "now"));
  assert.throws(() => r3File([...rows, { GEOID: "17031999999", R3: "Yes", HighNeedArea: null }], "now"));
});
