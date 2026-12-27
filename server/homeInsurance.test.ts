import assert from "node:assert/strict";
import test from "node:test";
import { condoPremium, homeInsurance, insuranceIndex } from "./homeInsurance";

test("a ZIP's recorded premium is raised by the price index, and other ZIPs get none", () => {
  const found = homeInsurance("60622")!;
  assert.deepEqual([found.building!.recorded, found.building!.year], [2869, 2022]);
  assert.ok(found.building!.now > 3_400 && found.building!.now < 5_500, String(found.building!.now));
  assert.ok(found.condo!.now > 500 && found.condo!.now < 2_000);
  assert.equal(homeInsurance("60601")!.building, null);
  assert.equal(homeInsurance(null), null); assert.equal(homeInsurance("606"), null);
});
test("the index skips months with no value and refuses a file without data", () => {
  const months = Array.from({ length: 240 }, (_, i) => `${2005 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, "0")}-01,${i < 204 ? 150 : 200}`);
  const index = insuranceIndex(["observation_date,X", ...months, "2025-01-01,."].join("\n"));
  assert.deepEqual([index.latest, index.month, index.byYear["2022"]], [200, "2024-12", 200]);
  assert.throws(() => insuranceIndex("observation_date,X\n"));
});
test("only Chicago condo owners who pay a premium count, by weight", () => {
  const row = (area: string, ten: number, bld: string, dues: number, premium: number, weight: number) => [area, ten, bld, dues, premium, weight].join(",");
  const csv = ["PUMA,TEN,BLD,CONP,INSP,WGTP", ...Array(200).fill(row("03154", 1, "09", 300, 600, 10)), ...Array(150).fill(row("03160", 2, "05", 200, 900, 20)),
    ...Array(400).fill(row("03101", 1, "09", 300, 100, 50)), ...Array(400).fill(row("03154", 3, "09", 300, 100, 50)), ...Array(400).fill(row("03154", 1, "02", 0, 100, 50)), ...Array(400).fill(row("03154", 1, "09", 300, 0, 50))].join("\n");
  assert.deepEqual(condoPremium(csv), { typical: 900, answers: 350 });
  assert.throws(() => condoPremium("PUMA,TEN\n"));
});
