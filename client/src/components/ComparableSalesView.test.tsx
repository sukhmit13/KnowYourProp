import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ComparableSalesView } from "./ComparableSalesView";

(globalThis as typeof globalThis & { React: typeof React }).React = React;

const none = { medianSalePrice: null, medianPricePerSqft: null, medianPricePerUnit: null, priceRange: null, basedOnComps: 0, basis: "class" as const, notCounted: 0 };
const render = (over: object = {}) => renderToStaticMarkup(React.createElement(ComparableSalesView, { isLoading: false, compsData: {
  comparables: [], marketAnalysis: none, searchParams: { radiusMiles: 0.75, monthsBack: 18, propertyClass: "211" }, subject: { units: 3, buildings: 2, sqft: 2400 },
  totalCandidates: 0, source: "state", through: "2026-12-18", error: null, ...over } as any }));
const sale = (over: object = {}) => ({ pin: "99010000010000", address: "1 N Example St", salePrice: 600000, saleDate: "2026-05-01", sqft: 2000, beds: 4, fullBaths: 2, halfBaths: 0, units: 3, buildings: 2, distanceMiles: 0.3,
  pricePerSqft: 300, pricePerUnit: 200000, propertyClass: "211", alike: true, kind: null, advertised: true, work: null, other: null, permits: [], recordUrl: "https://data.illinois.gov/x", ...over });

test("no nearby sales is said plainly, with the distance and period searched", () => {
  assert.match(render(), /No market sales of the same property class \(211\) were recorded within 0\.75 miles in the last 18 months/);
});

test("a failed lookup never claims the area has no sales", () => {
  const html = render({ error: "Sales data could not be retrieved" });
  assert.match(html, /Sales data could not be retrieved/);
  assert.doesNotMatch(html, /No market sales/);
});

test("a range and what it rests on, never one estimated value or a confidence grade", () => {
  const html = render({ comparables: [sale()], totalCandidates: 1, marketAnalysis: { ...none, medianSalePrice: 899900, priceRange: { low: 655000, high: 1120000, middleHalf: true }, basedOnComps: 29, basis: "units", notCounted: 2 } });
  assert.match(html, /\$655K to \$1\.12M/);
  assert.match(html.replace(/<[^>]+>/g, ""), /From 29 sales of 3-unit properties, within 0\.75 miles in the last 18 months\. Another 2 sales by a bank, court, government or auction are left out of these figures\. Condition is not known\./);
  assert.doesNotMatch(html, /Indicated Value|confidence|estimate/i);
});

test("a sale shows its full price, with what else it covered and what the filing flagged", () => {
  const html = render({ comparables: [sale({ kind: "Bank-Owned Sale", advertised: false, other: { amount: 100000, items: "child care items" }, permits: [{ type: "Renovation", date: "2025-01-05", cost: 40000 }] })] });
  for (const text of [/\$600K/, /Price includes \$100K for child care items/, /Bank-Owned Sale, Not Counted/, /Not Advertised for Sale/, /Renovation permit, Jan 2025, before the sale, \$40K reported cost/]) assert.match(html, text);
  assert.match(render({ comparables: [sale({ permits: null })] }), /City permits could not be checked/);
  assert.match(render({ comparables: [sale()], source: "county" }), /does not mark bank-owned sales/);
});
