import assert from "node:assert/strict";
import { test } from "node:test";
import { countyUnitCandidates, selectCondoUnit, resolveCondoUnitIdentity } from "./condoUnitIdentity";

const rows = [
  { pin: "17063230431004", year: "2026", prop_address_full: "2024 W IOWA ST 2B" },
  { pin: "17063230431004", year: "2020", prop_address_full: "2024 W IOWA ST 2W" },
  { pin: "17063230431005", year: "2026", prop_address_full: "2024 W IOWA ST 3A" },
  { pin: "17063230431006", year: "2026", prop_address_full: "2024 W IOWA ST UNIT 3B" },
  { pin: "17063230431003", year: "2026", prop_address_full: "2026 W IOWA ST 2A" },
];
test("the screenshot's comma-less city address resolves Unit 2 and does not poison the canonical address cache", async () => {
  const original = globalThis.fetch;
  let addressRequests = 0;
  try {
    globalThis.fetch = (async (input: any) => {
      const url = new URL(String(input));
      if (url.pathname.includes("3723-97qp")) {
        addressRequests++;
        assert.equal(url.searchParams.get("$where"), "upper(prop_address_full) like '856 N WINCHESTER%' AND prop_address_city_name='CHICAGO'");
        return new Response(JSON.stringify([1, 2, 3].map(unit => ({
          pin: `1706433045100${unit}`, year: "2026", prop_address_full: `856 N WINCHESTER AVE ${unit}`,
        }))));
      }
      return new Response(JSON.stringify([1, 2, 3].map(unit => ({ pin: `1706433045100${unit}` }))));
    }) as typeof fetch;
    const malformed = await resolveCondoUnitIdentity("856 N Winchester Ave Chicago Unit 2, IL 60622");
    assert.equal(malformed.pin, "17064330451002");
    assert.equal(malformed.matchedUnit, "2");
    assert.deepEqual(malformed.unitCandidates?.map(row => row.unit), ["1", "2", "3"]);
    const canonical = await resolveCondoUnitIdentity("856 N Winchester Ave Unit 2, Chicago, IL 60622");
    assert.deepEqual(canonical, malformed);
    assert.equal(addressRequests, 1);
  } finally { globalThis.fetch = original; }
});
test("county candidates use current property addresses, not historical labels or neighboring buildings", () => {
  const candidates = countyUnitCandidates(rows, "2024 W Iowa St, Chicago, IL 60622");
  assert.deepEqual(candidates.map(row => row.unit), ["2B", "3A", "3B"]);
  assert.equal(selectCondoUnit(candidates, "2B").pin, "17063230431004");
  for (const unit of ["2W", "2", "B", null]) {
    const result = selectCondoUnit(candidates, unit);
    assert.equal(result.pin, undefined);
    assert.ok(result.error);
  }
  assert.equal(selectCondoUnit([...candidates, { ...candidates[0], pin: "17063230431009" }], "2B").pin, undefined);
});
test("numeric, alphabetic, hyphenated and leading-zero county units all require exact unique matches", () => {
  const units = ["1", "12", "02", "2W", "12C", "A", "PH", "G", "A-1", "PH-2"];
  for (const suffix of ["ST", "AVE", "BLVD", "RD", "DR", "CT", "PL", "LN", "TER", "PKWY", "CIR", "HWY", "WAY"]) {
    const countyRows = units.map((unit, index) => ({
      pin: `1706433045${String(index + 1).padStart(4, "0")}`, year: "2026",
      prop_address_full: `851 N TEST ${suffix} ${unit}`,
    }));
    const candidates = countyUnitCandidates(countyRows, `851 North Test ${suffix} Chicago, IL`);
    assert.equal(candidates.length, units.length);
    for (const [index, unit] of units.entries()) {
      assert.equal(selectCondoUnit(candidates, unit).pin, countyRows[index].pin, `${suffix} ${unit}`);
      const fragment = unit.slice(0, -1) || "unknown";
      if (!units.includes(fragment)) assert.equal(selectCondoUnit(candidates, fragment).pin, undefined);
    }
    assert.equal(selectCondoUnit(candidates, "2").pin, undefined);
    assert.equal(selectCondoUnit(candidates, "PH2").pin, undefined);
  }
});
test("full directions, repeated whitespace and suffix aliases normalize before a county query", async () => {
  const original = globalThis.fetch;
  let queries = 0;
  try {
    globalThis.fetch = (async (input: any) => {
      const url = new URL(String(input));
      if (url.pathname.includes("3723-97qp")) {
        queries++;
        assert.equal(url.searchParams.get("$where"), "upper(prop_address_full) like '851 N TEST%' AND prop_address_city_name='CHICAGO'");
        return new Response(JSON.stringify([{pin:"17064330459001",year:"2026",prop_address_full:"851 N TEST CIR PH"}]));
      }
      return new Response(JSON.stringify([{pin:"17064330459001"}]));
    }) as typeof fetch;
    for (const input of ["851   North Test Circle Chicago Unit PH, IL", "851 N. Test Cir. Apt #PH, Chicago, IL", "851 N Test Cir PH, Chicago, IL"]) {
      assert.equal((await resolveCondoUnitIdentity(input)).pin, "17064330459001");
    }
    assert.equal(queries, 1);
    const conflict = await resolveCondoUnitIdentity("851 N Test Cir Unit PH Unit A, Chicago, IL");
    assert.equal(conflict.pin, undefined);
    assert.match(conflict.error!, /conflicting/);
    assert.equal(queries, 1);
  } finally { globalThis.fetch = original; }
});
test("unit identity fails closed on mismatch, and only classified condo units are suggested", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = (async (url: any) => new Response(JSON.stringify(String(url).includes("3723-97qp") ? rows : [
      { pin: "17063230431004" }, { pin: "17063230431005" }, { pin: "17063230431006" },
    ]))) as typeof fetch;
    const mismatch = await resolveCondoUnitIdentity("2024 W Iowa St Unit 2W, Chicago, IL");
    assert.equal(mismatch.applies, true);
    assert.equal(mismatch.pin, undefined);
    assert.match(mismatch.error!, /No parcel was selected/);
    assert.equal((await resolveCondoUnitIdentity("2024 W Iowa St Unit 2B, Chicago, IL")).pin, "17063230431004");
    assert.equal((await resolveCondoUnitIdentity("2024 W Iowa St, Chicago, IL")).pin, undefined);
    globalThis.fetch = (async () => { throw new Error("test outage"); }) as typeof fetch;
    const outage = await resolveCondoUnitIdentity("999 W Test St Unit 2W, Chicago, IL");
    assert.equal(outage.applies, true);
    assert.equal(outage.pin, undefined);
  } finally { globalThis.fetch = original; }
});
test("ordinary verified single-PIN multifamily buildings do not become condo unit selectors", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = (async (url: any) => new Response(JSON.stringify(String(url).includes("3723-97qp")
      ? [{ pin: "17063230430000", year: "2026", prop_address_full: "800 W TEST ST" }]
      : [{ class: "211" }]))) as typeof fetch;
    assert.deepEqual(await resolveCondoUnitIdentity("800 W Test St Apt 2, Chicago, IL"), { applies: false });
  } finally { globalThis.fetch = original; }
});

test("a house and its vacant side lot are both offered, a retired PIN is not, and HSE names the house", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: any) => new Response(JSON.stringify(
    String(url).includes("3723-97qp") ? [
      { pin: "16123160010000", prop_address_full: "2825 W WALNUT ST", year: "2026" },
      { pin: "16123160020000", prop_address_full: "2825 W WALNUT ST HSE", year: "2026" },
      { pin: "16123160990000", prop_address_full: "2825 W WALNUT ST", year: "2012" }]
    : String(url).includes("pabr-t5kh") ? [{ pin: "16123160010000", class: "100" }, { pin: "16123160020000", class: "211" }] : []))) as typeof fetch;
  try {
    assert.deepEqual(await resolveCondoUnitIdentity("2825 W Walnut St, Chicago, IL"), { applies: false, parcels: [
      { pin: "16123160020000", unit: "HSE", vacant: false }, { pin: "16123160010000", unit: null, vacant: true }] });
    assert.equal((await resolveCondoUnitIdentity("2825 W Walnut St HSE, Chicago, IL")).pin, "16123160020000");
  } finally { globalThis.fetch = original; }
});
