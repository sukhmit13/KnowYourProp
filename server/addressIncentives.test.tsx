import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as turf from "@turf/turf";
import { screenAddressIncentives, checkAddressIncentives, type AddressLayers, CCSA_BOUNDARIES, CHICAGO_BOUNDARY } from "./addressIncentives";
import { addressIncentiveCatalog } from "./addressIncentiveCatalog";
import { IncentiveCheckerCards, checkerAvail, checkerTypeGroup } from "../client/src/components/IncentivesCheckerSection";
import type { IncentivesCheckInput } from "./incentivesChecker";

Object.assign(globalThis, { React });
const square = (min: number, max: number, properties = {}) =>
  turf.polygon([[[min, min], [max, min], [max, max], [min, max], [min, min]]], properties);
const layers: AddressLayers = {
  ssa: turf.featureCollection([
    square(0, 10, { ref_no: "SSA#29", status: "Active" }),
    square(30, 35, { ref_no: "SSA#27" }),
    square(40, 45, { ref_no: "SSA#8-2014" }),
    square(46, 49, { ref_no: "SSA#17-2014" }),
  ]),
  ccsa: turf.featureCollection([square(20, 25, { Corridors: "Verified test corridor" })]),
  chicago: turf.featureCollection([square(0, 60, { NAME: "CHICAGO" })]),
};
const base: IncentivesCheckInput = {
  lat: 5, lon: 5, role: "investor", transactionType: "purchasing",
  projectCategory: "Commercial", projectType: "Retail Store", unitCount: 4,
};
const screen = (change: Partial<IncentivesCheckInput> = {}, data = layers) =>
  screenAddressIncentives({ ...base, ...change }, data);

test("only an official SSA match emits the five West Town programs", () => {
  const west = screen().filter(r => r.key.startsWith("west_town_"));
  assert.equal(west.length, 5);
  assert.equal(west.find(r => r.key === "west_town_facade")!.status, "potentially_eligible");
  assert.equal(west.find(r => r.key === "west_town_public_art")!.status, "manual_check");
  assert.ok(!screen().some(r => r.key.startsWith("lakeview_") || r.key === "ccsa_storefront"));
  assert.ok(!screen({ lat: 15, lon: 15 }).some(r => r.key.startsWith("west_town_")));
  assert.ok(!screen({ lat: 0, lon: 5 }).some(r => r.key.startsWith("west_town_")), "a boundary line is not a verified interior parcel match");
  const inactive = { ...layers, ssa: turf.featureCollection([square(0, 10, { ref_no: "SSA#29", status: "Inactive" })]) };
  assert.ok(!screen({}, inactive).some(r => r.key.startsWith("west_town_")));
});

test("the other SSA programs match their own districts and accept year-suffixed identifiers", () => {
  for (const [point, expected] of [[32, ["lakeview_27_facade", "lakeview_27_security"]], [42, ["lakeview_8_facade"]], [47, ["lakeview_17_facade"]]] as const) {
    const local = screen({ lat: point, lon: point }).filter(r => r.key.startsWith("lakeview_"));
    assert.deepEqual(local.map(r => r.key), expected);
    assert.ok(local.every(r => r.additionalLinks?.length));
  }
});

test("failed, empty, malformed or unidentified layers never imply a local grant match", () => {
  for (const ssa of [null, turf.featureCollection([]), turf.featureCollection([square(0, 10, { ref_no: "unknown" })]), { type: "FeatureCollection", features: [{ type: "Feature", geometry: null }] }] as AddressLayers["ssa"][]) {
    const results = screen({}, { ...layers, ssa, ccsa: null, chicago: null });
    assert.ok(!results.some(r => r.status === "potentially_eligible" || r.status === "in_area"));
    assert.ok(!results.some(r => r.key.startsWith("west_town_")));
    assert.equal(results.find(r => r.key === "local_grants_lookup")?.status, "data_pending");
  }
});

test("CCSA requires a corridor match and qualifying project use, not commercial zoning alone", () => {
  const inCorridor = { lat: 22, lon: 22 };
  const result = screen(inCorridor).find(r => r.key === "ccsa_storefront")!;
  assert.equal(result.status, "potentially_eligible");
  assert.match(result.statement, /Verified test corridor/);
  assert.match(result.applicationDates!, /Rolling submissions/);
  assert.equal(checkerAvail(result), 0);
  for (const projectType of ["Hotel", "Gas Station", "Place of Worship", "Pawn Shop", "K-12 School"]) {
    assert.equal(screen({ ...inCorridor, projectType }).find(r => r.key === "ccsa_storefront")!.status, "not_applicable");
  }
  assert.equal(screen({ ...inCorridor, projectType: "Bar / Tavern" }).find(r => r.key === "ccsa_storefront")!.status, "manual_check");
  assert.equal(screen({ ...inCorridor, projectCategory: null, projectType: null, zoningCode: "B3-2" }).find(r => r.key === "ccsa_storefront")!.status, "manual_check");
  assert.equal(screen({ ...inCorridor, projectCategory: "Residential", projectType: "Single Family Home" }).find(r => r.key === "ccsa_storefront")!.status, "not_applicable");
  assert.equal(screen({ ...inCorridor, projectCategory: "Residential", projectType: "Mixed-Use Building" }).find(r => r.key === "ccsa_storefront")!.status, "potentially_eligible");
  assert.ok(!screen({ lat: 15, lon: 15 }).some(r => r.key === "ccsa_storefront"));
});

test("multifamily assistance requires Chicago, building-scale evidence and utility confirmation", () => {
  const energy = (change: Partial<IncentivesCheckInput>) => screen(change).find(r => r.key === "multifamily_energy");
  assert.equal(energy({ unitCount: 2 })!.status, "not_applicable");
  assert.equal(energy({ unitCount: null })!.status, "not_applicable", "a store with no apartments on record");
  for (const unitCount of [3, 12, null, NaN]) {
    assert.equal(energy({ unitCount, projectCategory: "Residential", projectType: "Multi-Unit Residential" })!.status, "manual_check");
  }
  assert.match(energy({ unitCount: 3 })!.statement, /utility service.*confirmation/);
  assert.match(energy({ unitCount: 1, isCondo: true, projectCategory: "Residential", projectType: "Multi-Unit Residential" })!.statement, /whole building/);
  assert.equal(energy({ unitCount: 1, isCondo: true, projectCategory: "Residential", projectType: "Multi-Unit Residential" })!.status, "manual_check");
  assert.equal(energy({ lat: 70, lon: 70 }), undefined);
  assert.equal(checkerTypeGroup("Clean Energy / Rebate"), 5);
});

test("home purchase purpose is not mistaken for improvement funding, but residents are not blanket-excluded", () => {
  const purchase = screen({ role: "owner_primary" });
  assert.ok(purchase.every(r => r.status === "manual_check"));
  assert.ok(purchase.every(r => /Not assistance for buying a primary residence/.test(r.statement)));
  const improvements = screen({ role: "owner_primary", transactionType: "renovating" });
  assert.equal(improvements.find(r => r.key === "west_town_security")!.status, "potentially_eligible");
});

test("all new programs render amounts, application links and evidence qualifications through the existing hierarchy", () => {
  const all = [screen(), screen({ lat: 22, lon: 22 }), screen({ lat: 32, lon: 32 }), screen({ lat: 42, lon: 42 }), screen({ lat: 47, lon: 47 })];
  const rows = Array.from(new Map(all.flat().map(r => [r.key, r])).values());
  assert.equal(addressIncentiveCatalog.length, 11);
  assert.equal(new Set(addressIncentiveCatalog.map(p => p.key)).size, 11);
  assert.ok(addressIncentiveCatalog.every(p => rows.some(r => r.key === p.key)));
  const html = renderToStaticMarkup(<IncentiveCheckerCards results={rows} isLoading={false} naOpen={true} />);
  for (const text of ["$15,000", "$10,000", "$3,000", "$500", "$7,500", "$2,500", "three or more"]) {
    assert.ok(html.includes(text), text);
  }
  assert.match(html, /Current funding and approval must be confirmed/);
  assert.match(html, /cognitoforms.com/);
  assert.match(html, /submittable.com/);
  assert.match(html, /multifamilyportal.com/);
  assert.match(html, /Not an unrestricted cash grant/);
});

test("invalid coordinates emit no address-specific eligibility", () => {
  assert.deepEqual(screen({ lat: NaN }), []);
  assert.deepEqual(screen({ lon: 181 }), []);
});

test("boundary retrieval is shared across concurrent addresses and validates completeness", async () => {
  const original = globalThis.fetch;
  const counts = new Map<string, number>();
  globalThis.fetch = async input => {
    const url = String(input);
    counts.set(url, (counts.get(url) ?? 0) + 1);
    if (url === CCSA_BOUNDARIES) return Response.json(turf.featureCollection(Array.from({ length: 12 }, (_, i) => square(20, 25, { Corridors: `corridor ${i}` }))));
    if (url === CHICAGO_BOUNDARY) return Response.json(layers.chicago);
    throw new Error("Unexpected source");
  };
  try {
    await Promise.all(Array.from({ length: 8 }, () => checkAddressIncentives(base, async () => layers.ssa!)));
    assert.equal(counts.get(CCSA_BOUNDARIES), 1);
    assert.equal(counts.get(CHICAGO_BOUNDARY), 1);
  } finally {
    globalThis.fetch = original;
  }
});
