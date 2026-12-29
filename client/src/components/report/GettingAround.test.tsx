import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { GettingAround } from "@shared/gettingAround";
import { DivvyStations, RideTimes, StreetParking } from "./GettingAround";

(globalThis as any).React = React;
const data: GettingAround = {
  missed: [], divvy: { quarter: 1, quarterDocks: 15, half: 1, nearest: [{ name: "Sample St & First Ave", docks: 15, miles: 0.1, lat: 41.9, lon: -87.7 }] },
  parking: { here: [], across: [], eligible: [] },
  street: { street: "N Sample Ave", blockFt: 330, between: ["W First St", "W Second St"], travel: "north", divided: false, runFt: 2640, ends: ["W First St", "W Ninth St"] },
  rides: { serviceDay: "2027-01-06", collected: "2027-01-01", routes: [{ agency: "CTA", kind: "rail", route: "Sample Line", stop: "Sample", miles: 0.3, everyMidday: 6, everyRush: 5, weekdayTrips: 200, to: [{ place: "The Loop", at: "First", midday: 14, rush: 15 }] }] },
};
const html = (el: React.ReactElement) => renderToStaticMarkup(el);

test("garage, permit parking and direction are stated with what they leave out", () => {
  const out = html(<StreetParking asked={{ data, isLoading: false }} garage="2-car" listing={{ facts: ["Side drive"], onMarket: false, listed: "Aug 21, 2026" }} />);
  assert.match(out, /Parking in the listing.*Side drive.*From the last listing, listed Aug 21, 2026/);
  assert.match(out, /2-car/);
  assert.match(out, /No permit zone is listed on this block, so guests shouldn&#x27;t need a permit/);
  assert.match(out, /no list of meters/);
  assert.match(out, /One-way northbound/);
  assert.match(out, /runs 0\.5 miles without a break/);
});

test("rides say the walk, how often and the minutes, and Divvy links to the map", () => {
  assert.match(html(<RideTimes asked={{ data, isLoading: false }} />), /about a 6 minute walk\. About every 6 minutes midday, and about every 5 at rush hour\..*The Loop.*14 min/);
  assert.match(html(<DivvyStations asked={{ data, isLoading: false }} />), /google\.com\/maps[^>]*>Sample St &amp; First Ave/);
});

test("a source that did not answer is said to be unchecked, never empty", () => {
  const none = { data: { rides: null, divvy: null, street: null, parking: null, missed: ["the street map"] }, isLoading: false };
  for (const el of [<StreetParking asked={none} garage={null} />, <RideTimes asked={none} />, <DivvyStations asked={none} />]) assert.match(html(el), /could not be checked right now/);
});
