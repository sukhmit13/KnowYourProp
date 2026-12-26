import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { checkedMap, CITY_MAP_FILES, CITY_MAPS } from "./cityMaps";
import { CITY_LISTS } from "./cityLists";
import { DATA_DIR, listDate } from "./keptLists";

const map = { file: "x.geojson", dataset: "abcd-1234", name: "ward", days: 30, count: 2, exact: true };
const area = (ward?: string, type = "MultiPolygon") => ({ properties: { ward }, geometry: { type, coordinates: [[[[0, 0], [1, 0], [1, 1], [0, 0]]]] } });

test("a short, unnamed or shapeless map is refused", () => {
  assert.equal(checkedMap(map, { features: [area("1"), area("2")] }, "2026-12-26T00:00:00Z").generatedAt, "2026-12-26T00:00:00Z");
  for (const features of [[area("1")], [area("1"), area()], [area("1"), area("2", "Point")], undefined]) assert.throws(() => checkedMap(map, { features }, "now"));
});

test("every City map refreshes itself, before the lists that place things with it", () => {
  assert.deepEqual(CITY_LISTS.slice(0, CITY_MAPS.length), CITY_MAPS);
  for (const file of CITY_MAP_FILES) {
    assert.ok(listDate([file]), `${file} says when it was collected`);
    assert.ok(JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), "utf8")).features.length >= 50);
  }
});
