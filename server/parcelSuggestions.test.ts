import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { asPin } from "../shared/parcelSuggestion";
import { ParcelNotice } from "../client/src/components/report/ParcelNotice";
import { isFinished } from "./reportRecord";
import { suggestParcels } from "./parcelSuggestions";

const POINT = { lat: 41.9, lon: -87.65 };
/** A 10 m square lot whose west side starts this many meters east of the address. */
const box = (east: number, properties: object) => {
  const x = POINT.lon + east / 82_800, y = POINT.lat - 5 / 111_000, w = 10 / 82_800, h = 10 / 111_000;
  return { type: "Feature", properties, geometry: { type: "Polygon", coordinates: [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]] } };
};
const lot = (east: number, pin10: string) => box(east, { PIN14: `${pin10}0000` });
const parcel = (pin10: string, address: string, cls = "211") => ({
  active: { pin: `${pin10}0000`, pin10, class: cls }, filed: { pin: `${pin10}0000`, pin10, prop_address_full: address } });

async function suggest(address: string, lots: object[], parcels: ReturnType<typeof parcel>[], more: { buildings?: object[]; permits?: object[]; former?: { pin: string; year: number }[] } = {}) {
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: any) => {
    const at = String(url);
    return new Response(JSON.stringify(at.includes("MapServer/1") ? { features: lots } : at.includes("syp8-uezg") ? { features: more.buildings ?? [] }
      : at.includes("ydr8-5enu") ? more.permits ?? [] : at.includes("pabr-t5kh") ? parcels.map(p => p.active) : parcels.map(p => p.filed)));
  }) as typeof fetch;
  try { return await suggestParcels(address, POINT, more.former); } finally { globalThis.fetch = original; }
}
const A = "1729105018", B = "1729106012", C = "1729107001";

test("a corner lot filed on its other street is suggested, and the notice says so", async () => {
  const found = await suggest("1532 W Howard St, Chicago, IL", [lot(16, B), lot(4, A)], [parcel(A, "7600 N BOSWORTH AVE"), parcel(B, "1531 W HOWARD ST")]);
  assert.deepEqual(found.suggestions.map(s => s.address), ["7600 N BOSWORTH AVE"], "a lot across the street is left out");
  assert.match(found.why[0], /filed on a different street: 7600 N BOSWORTH AVE/);
});

test("permits at the address outrank distance", async () => {
  const found = await suggest("1532 W Howard St, Chicago, IL", [lot(4, A), lot(30, C)], [parcel(A, "1530 W HOWARD ST"), parcel(C, "7605 N BOSWORTH AVE")],
    { permits: [{ pin_list: `${C} | 0000000000`, street_name: "HOWARD ST" }, { pin_list: A, street_name: "HOWARD PL" }] });
  assert.equal(found.suggestions[0].pin, `${C}0000`);
  assert.deepEqual([found.suggestions[0].basis, found.suggestions[0].permits], ["permit", 1]);
});

test("a building on 28th Street never answers for 28th Place", async () => {
  const building = (type: string) => box(30, { f_add1: "500", t_add1: "510", pre_dir1: "W", st_name1: "28TH", st_type1: type });
  const ask = (type: string) => suggest("506 W 28th Pl, Chicago, IL", [lot(4, A), lot(30, C)], [parcel(A, "536 W 28TH PL"), parcel(C, "504 W 28TH PL")], { buildings: [building(type)] });
  assert.equal((await ask("PL")).suggestions[0].basis, "building");
  assert.equal((await ask("ST")).suggestions[0].basis, "nearest");
});

test("retired PINs, retired lots and condos are explained, never offered as a PIN", async () => {
  const old = await suggest("100 N Main St, Chicago, IL", [], [], { former: [{ pin: `${A}0000`, year: 2019 }] });
  assert.match(old.why[0], /until 2019 under PIN 17-29-105-018-0000.*no longer in use/);
  const gone = await suggest("100 N Main St, Chicago, IL", [lot(4, A)], []);
  assert.deepEqual(gone.suggestions, []);
  assert.match(gone.why[0], /not on the county’s current parcel list/);
  const condo = await suggest("100 N Main St, Chicago, IL", [lot(4, A)], [parcel(A, "102 N MAIN ST 3", "299")]);
  assert.deepEqual([condo.suggestions[0].pin, condo.suggestions[0].condo], [null, true]);
  assert.match((await suggest("100 N Main St, Chicago, IL", [], [])).why[0], /do not show why/);
});

test("the notice asks to confirm, and a shared report only explains", () => {
  const noParcel = { suggestions: [{ pin: `${A}0000`, address: "7600 N BOSWORTH AVE", condo: false, basis: "nearest" as const, feet: 16 }], why: ["Reason."] };
  const mine = renderToStaticMarkup(React.createElement(ParcelNotice, { address: "1532 W Howard St, Chicago, IL", noParcel, onConfirm: () => {} }));
  assert.match(mine, /No parcel found at this address/);
  assert.match(mine, /Yes, this is it/);
  assert.match(mine, /input-property-pin/);
  const shared = renderToStaticMarkup(React.createElement(ParcelNotice, { address: "1532 W Howard St, Chicago, IL", noParcel }));
  assert.doesNotMatch(shared, /<button|<input/);
  assert.equal(renderToStaticMarkup(React.createElement(ParcelNotice, { address: "x", pin: `${A}0000`, noParcel })), "");
});

test("a PIN is recognized however it is written, and an address never is", () => {
  for (const typed of ["17-07-117-024-0000", "17071170240000", "PIN 17 07 117 024 0000", "pin: 17071170240000"]) assert.equal(asPin(typed), "17071170240000");
  for (const typed of ["522 N Claremont Ave", "1707117024", "60612", ""]) assert.equal(asPin(typed), null);
});

test("an older report's nearest-parcel guess is never read again", () => {
  assert.equal(isFinished({ pin: `${A}0000`, source: "address_neighbor" }), false);
  assert.equal(isFinished({ pin: `${A}0000`, source: "geo_fallback" }), false);
  assert.equal(isFinished({ pin: `${A}0000`, source: "assessor_api" }), true);
});
