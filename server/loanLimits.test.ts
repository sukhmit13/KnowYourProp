import assert from "node:assert/strict";
import test from "node:test";
import { cookLimits, loanLimits } from "./loanLimits";

const row = (program: string, year = 2027) => `1698016984CHICAGO-NAPERVILLE-ELGIN, IL-IN                         ${program} S0480000${"0556010071190008605251069475"}IL031ILLINOIS                  COOK COUNTY   ${year}0101`;
test("reads Cook County's four limits", () => assert.deepEqual(cookLimits(`other\n${row("203B")}`, "203B", 2027), [556010, 711900, 860525, 1069475]));
test("refuses another program, another year or a broken row", () => {
  assert.throws(() => cookLimits(row("GSE "), "203B", 2027)); assert.throws(() => cookLimits(row("203B", 2026), "203B", 2027));
  assert.throws(() => cookLimits(row("203B").replace("0711900", "0011900"), "203B", 2027));
});
test("each year keeps its own limits and an unknown year has none", () => {
  assert.equal(loanLimits(2026)?.fha[0], 541287); assert.equal(loanLimits(2027)?.conventional[0], 855400); assert.equal(loanLimits(2031), null);
});
