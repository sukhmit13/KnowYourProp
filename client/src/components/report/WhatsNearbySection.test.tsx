import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ParcelSurroundings, PlacesNearby, VacantBuildings } from "@shared/whatsNearby";
import { WhatsNearbySection } from "./WhatsNearbySection";

(globalThis as typeof globalThis & { React: typeof React }).React = React;

const done = <T,>(data: T) => ({ data, isLoading: false, isError: false }), failed = { isLoading: false, isError: true };
const places: PlacesNearby = { checkedAt: "2026-12-26T00:00:00.000Z", unread: ["library"], places: [{ kind: "park", name: "Smith Park", address: "2526 W Grand Ave", detail: "11 acres", miles: 0 }, { kind: "bikeRoute", name: "Protected Bike Lane", address: "Grand Ave", detail: null, miles: 0.04 }] };
const around: ParcelSurroundings = { dataYear: "2025", railroad: { name: "NIRC", distanceFt: 654, dataYear: "2021" }, stadium: null, highway: null, lakeMichigan: null, bikeTrail: null, vacantLand: null, foreclosures: { count: 6, per1000Pins: 1.2, dataYear: "2025" }, airportNoise: 53.2 };
const vacant: VacantBuildings = { checkedAt: "2026-12-26T00:00:00.000Z", from: "2025-12-26", to: "2026-12-26", current: [{ address: "457 N WESTERN AVE", miles: 0.07, reports: 1, lastReported: "2026-02-18", open: false, cited: null }], earlier: [], years: [{ year: 2019, addresses: 7 }, { year: 2026, addresses: 5 }], lenderFines: [] };
const render = (props: Partial<React.ComponentProps<typeof WhatsNearbySection>>) => renderToStaticMarkup(<WhatsNearbySection places={done(places)} surroundings={done(around)} vacant={done(vacant)} hasPin {...props} />);

test("each place names its kind and one that could not be read is said so", () => {
  const html = render({});
  assert.match(html, /Smith Park/);
  assert.match(html, /Grand Ave protected bike lane/);
  assert.match(html, /Could not be checked: public library/);
  assert.match(html, /Metra<\/td><td[^>]*>0\.12 mi<\/td><td[^>]*>2021/);
  assert.match(html, /request closed/);
  assert.doesNotMatch(html, /High noise|Moderate noise|Low noise/);
});

test("a failed lookup, an empty one and a missing PIN read differently", () => {
  const html = render({ vacant: failed, surroundings: failed });
  assert.match(html, /Vacant building reports could not be checked/);
  assert.match(html, /County&#x27;s record could not be checked/);
  assert.match(render({ surroundings: done(null) }), /no record of this parcel/);
  assert.match(render({ surroundings: { isLoading: false, isError: false }, hasPin: false }), /once the property&#x27;s PIN is confirmed/);
  assert.match(render({ vacant: done({ ...vacant, current: [] }) }), /None reported in the past 12 months/);
});
