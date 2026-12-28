import assert from "node:assert/strict";
import test from "node:test";
import { districtsListing, groupUses, settleByBlock, zoningAnswer } from "./specialDistricts";
import type { RuleRow } from "./lotRules";

const lot = (name: string) => ({ status: "yes" as const, specialDistricts: [{ name }] });
const milwaukee = lot("Milwaukee Avenue Special Character Overlay District");

test("a special district's ban beats the base district", () => {
  assert.equal(zoningAnswer("Car Wash", "C1-5").permission === "not_allowed", false);
  const answer = zoningAnswer("Car Wash", "C1-5", milwaukee);
  assert.equal(answer.permission, "not_allowed");
  assert.match(answer.prohibitedBy!, /Milwaukee Avenue/);
  assert.equal(zoningAnswer("Tavern / Bar", "C1-5", milwaukee).permission, zoningAnswer("Tavern / Bar", "C1-5").permission);
});

test("a special district whose use rules were not read is named, and height or sign districts are not", () => {
  assert.equal(zoningAnswer("Tavern / Bar", "C1-5", lot("Some New Overlay District")).unchecked, "Some New Overlay District");
  assert.equal(zoningAnswer("Tavern / Bar", "C1-5", lot("Special Sign District")).unchecked, undefined);
});

test("every listed use carries the same answer the ruling gives", () => {
  for (const code of ["RS-3", "B3-2", "C1-5", "DX-7", "M1-2"]) {
    const groups = groupUses(code, milwaukee)!;
    for (const [list, permission] of [[groups.byRight, "permitted"], [groups.specialUse, "special_use"], [groups.conditional, "conditional"]] as const) {
      for (const use of list) assert.equal(zoningAnswer(use, code, milwaukee).permission, permission, `${use} in ${code}`);
    }
  }
});

test("districts with their own ordinance get no list", () => {
  for (const code of ["PD 958", "PMD-4", "POS-1", "T", null]) assert.equal(groupUses(code), null, String(code));
});

test("districts that list a use come from the use table", () => {
  assert.deepEqual(districtsListing("Manufacturing (Heavy)"), { families: ["M3"], by: "By right" });
});

test("a house already standing can stay, and only a new one turns on the block", () => {
  const area = lot("Predominance of the Block (606) District"), base = zoningAnswer("Detached House", "RS-3", area);
  const row = (answer: string): RuleRow[] => [{ key: "new-house", rule: "", answer, why: "", source: { label: "", url: "" } }];
  const settle = (name: string | null, homes: number | null, answer: string) => settleByBlock("Detached House", base, { name, homes }, row(answer));
  assert.equal(base.permission, "conditional");
  for (const answer of ["Allowed", "Not allowed", "Too close to call", "Checking…"]) {
    const here = settle("Single-Family Home", 1, answer);
    assert.deepEqual([here.permission, here.standing], ["permitted", true]);
    assert.ok(here.message.endsWith(`The block count says: ${answer[0].toLowerCase()}${answer.slice(1)}.`));
  }
  assert.equal(settle("Vacant Land", 0, "Allowed").permission, "permitted");
  assert.equal(settle("Vacant Land", 0, "Not allowed").permission, "not_allowed");
  assert.equal(settle("Two-Flat", 2, "Too close to call").permission, "conditional");
  assert.equal(settle(null, null, "Could not be counted").permission, "conditional");
  const outside = zoningAnswer("Detached House", "RS-3");
  assert.equal(settleByBlock("Detached House", outside, { name: "Single-Family Home", homes: 1 }, []), outside);
  // The list of allowed uses says the same.
  assert.ok(groupUses("RS-3", area, { use: "Detached House", answer: settle("Single-Family Home", 1, "Allowed") })!.byRight.includes("Detached House"));
});
