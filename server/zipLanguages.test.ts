import assert from "node:assert/strict";
import { test } from "node:test";
import { CHICAGO_ZIPS } from "../shared/chicagoZips";
import { sortZipLanguages } from "./zipLanguages";

const lines = Array.from({ length: 38 }, (_, i) => `C16001_${String(i + 1).padStart(3, "0")}E`);
const row = (zip: string, spanish: number, less: number) => {
  const n: Record<string, number> = { C16001_001E: 100, C16001_002E: 100 - spanish, C16001_003E: spanish, C16001_004E: spanish - less, C16001_005E: less };
  return [...lines.map((l) => String(n[l] ?? 0)), zip];
};
const head = [...lines, "zip code tabulation area"];

test("ZIP languages keep the Census counts, shares and rank", () => {
  const file = sortZipLanguages([head, ...CHICAGO_ZIPS.map((zip, i) => row(zip, i === 0 ? 40 : 10, i === 0 ? 12 : 2))], 2024, "2026-01-01T00:00:00Z");
  const first = file.zips[CHICAGO_ZIPS[0]];
  assert.deepEqual([first.nonEnglishPct, first.rank, first.outOf], [40, 1, CHICAGO_ZIPS.length]);
  assert.deepEqual(first.topLanguages.map((l) => [l.language, l.count]), [["English only", 60], ["Spanish", 40]]);
  assert.deepEqual(first.limitedEnglish, { count: 12, pct: 12 });
});

test("a table that does not add up, or misses ZIPs, is refused", () => {
  const bad = CHICAGO_ZIPS.map((zip) => row(zip, 10, 2));
  bad[0][0] = "150";
  assert.throws(() => sortZipLanguages([head, ...bad], 2024, ""), /do not add up/);
  assert.throws(() => sortZipLanguages([head, row("60622", 10, 2)], 2024, ""), /Only 1 Chicago ZIPs/);
});
