import assert from "node:assert/strict";
import test from "node:test";
import { countAdus, findBlock, lotKind } from "./blockFacts";

const piece = (lo: number, hi: number, from: string, to: string) =>
  ({ l_f_add: String(lo), l_t_add: String(hi), r_f_add: String(lo + 1), r_t_add: String(hi + 1), f_cross: from, t_cross: to });

test("an alley does not end a block; the next named street does", () => {
  const rows = [
    piece(100, 148, "1|W|FIRST|ST|", "2|W|SECOND|ST|"),
    piece(150, 170, "2|W|SECOND|ST|", "172|N|||"),
    piece(172, 198, "170|N|||", "3|W|THIRD|AVE|"),
  ];
  assert.deepEqual(findBlock(rows, 160), { from: 150, to: 198, crossStreets: ["W Second St", "W Third Ave"], other: [151, 199] });
  assert.equal(findBlock(rows, 181)!.from, 151);
  assert.equal(findBlock(rows, 500), null);
  assert.equal(findBlock([piece(100, 148, "1|W|FIRST|ST|", "150|N|||")], 120), null);
});

test("a lot is read from its class and its counted apartments", () => {
  assert.equal(lotKind(["2-05"], []), "oneHome");
  assert.equal(lotKind(["205", "202"], ["None"]), "oneHome");
  assert.equal(lotKind(["211"], ["Two"]), "twoHomes");
  assert.equal(lotKind(["211"], ["Three"]), "threePlus");
  assert.equal(lotKind(["211"], []), "severalHomes");
  assert.equal(lotKind(["299", "299", "299"], []), "threePlus");
  assert.equal(lotKind(["100"], []), "vacant");
  assert.equal(lotKind(["241"], []), "vacant");
  assert.equal(lotKind(["EX"], []), "unclear");
  assert.equal(lotKind(["212"], []), "unclear");
  assert.equal(lotKind(["592"], []), "unclear");
  assert.equal(lotKind(["517"], []), "noHomes");
  assert.equal(lotKind([], []), "unclear");
});

test("only homes approved this year on either side of the block count", () => {
  const row = (street_number: string, status: string, action_date = "2026-05-01T00:00:00", adu_applying_for = "1") => ({ street_number, status, action_date, adu_applying_for });
  const adu = countAdus([
    row("160", "Pre-Certified"), row("161", "Pre-Certified: admin adjust", undefined, "2"), row("300", "Pre-Certified"),
    row("170", "Submitted"), row("171", "Denied"), row("172", "Canceled"), row("173", "Pre-Certified", "2025-05-01T00:00:00"),
  ], [[150, 198], [151, 199]], 2026);
  assert.deepEqual(adu, { year: 2026, approved: 3, waiting: 1 });
});
