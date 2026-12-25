import assert from "node:assert/strict";
import test from "node:test";
import { getZoningInfo } from "./zoningData";
import { checkZoningCompatibility } from "./businessUses";

test("each district uses its own FAR and lot area per unit", () => {
  const expected: [string, number | null, number | null][] = [
    ["C1-3", 3, 400], ["C1-5", 5, 200], ["C2-1", 1.2, 2500], ["B3-5", 5, 200], ["B3-3", 3, 400],
    ["RM-5", 2, 400], ["M1-3", 3, null], ["DX-16", 16, 100], ["DR-3", 3, 400], ["PD", null, null], ["PD 1609", null, null],
  ];
  for (const [code, far, lotArea] of expected) {
    const info = getZoningInfo(code);
    assert.ok(info, code);
    assert.deepEqual([info.maxFAR, info.minLotAreaPerUnit], [far, lotArea], code);
  }
});

test("limits are never borrowed from a neighboring district", () => {
  const info = getZoningInfo("C1-3");
  assert.equal(info?.maxHeight, null);
  assert.equal(info?.parkingMin, "");
  assert.doesNotMatch(getZoningInfo("PMD 11")?.description ?? "", /Goose Island/);
});

test("use answers follow the ordinance tables", () => {
  const expected: [string, string, string][] = [
    ["Multi-Unit Residential", "RS-1", "not_allowed"], ["Multi-Unit Residential", "RT-4", "permitted"],
    ["Multi-Unit Residential", "DR-5", "permitted"], ["Multi-Unit Residential", "DX-5", "conditional"],
    ["Multi-Unit Residential", "DS-3", "not_allowed"], ["Drive-Through Facility", "B3-2", "special_use"],
    ["Restaurant (With Liquor)", "DX-5", "permitted"], ["Restaurant (With Liquor)", "DR-5", "not_allowed"],
    ["Religious Assembly (Church, Temple, Mosque)", "DC-12", "special_use"], ["Pawn Shop", "DX-5", "special_use"],
    ["Restaurant (No Liquor)", "T", "conditional"], ["Restaurant (No Liquor)", "RS-3", "not_allowed"],
  ];
  for (const [use, code, permission] of expected) {
    assert.equal(checkZoningCompatibility(use, code).permission, permission, `${use} in ${code}`);
  }
});
