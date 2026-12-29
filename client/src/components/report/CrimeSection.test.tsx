import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CrimeSection } from "./CrimeSection";
import type { NearbyCrime } from "@shared/crime";
(globalThis as any).React = React;

const tally = { total: 5, violent: 1, property: 3, other: 1, types: [{ type: "Theft", group: "property" as const, count: 3 }] };
const nearby: NearbyCrime = { from: "2025-12-21", to: "2026-12-20", quarterMile: tally, block: null, cta: {
  stations: [{ name: "Sample", lines: ["Blue Line"], miles: 0.34, total: 8, onTrains: 4, violent: 0, property: 3, riders: 1593056, perMillion: 5 }],
  city: { perMillion: 17.9, stations: 123 }, ridersTo: "2026-10", busStops: 1 } };
const html = (n: NearbyCrime) => renderToStaticMarkup(<CrimeSection nearby={n} loadingNearby={false} loadingArea={false} />).replace(/<[^>]+>/g, "");

test("station reports show beside riders and the city's rate, and say they aren't extra", () => {
  const text = html(nearby);
  assert.match(text, /8 reports \(0 violent, 3 property, 5 other; 4 on trains\) · 5 per million riders · all 123 stations 17\.9 · 1,593,056 riders/);
  assert.match(text, /At bus stops within a quarter mile: 1 report\./);
  assert.match(text, /already part of the counts above, not extra/);
  assert.match(text, /12 months to October 2026/);
});
test("a report saved before this was added says the stops weren't checked, never that there were none", () => {
  assert.match(html({ ...nearby, cta: undefined }), /Reports at CTA stops could not be checked/);
});

test("buses show beside bus stops, with the comparison and its limit", () => {
  const text = html({ ...nearby, cta: { ...nearby.cta!, bus: { atStops: { total: 1, violent: 0, property: 1 }, onBuses: { total: 0, violent: 0, property: 0 }, blocks: [{ block: "500 block of N Sample Ave", atStops: 1, onBuses: 0 }], compared: { stops: 10000, morePercent: 40, typical: 1 } } } });
  assert.match(text, /At bus stops: 1 report \(0 violent, 1 property, 0 other\) · On buses: 0 reports/);
  assert.match(text, /40% of Chicago’s 10,000 bus stops have more within a quarter mile, and half have 1 or fewer\./);
  assert.match(text, /Recorded on: 500 block of N Sample Ave \(1 at a stop\)/);
  assert.match(text, /counts, not rates/);
});
