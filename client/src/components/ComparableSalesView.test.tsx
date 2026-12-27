import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ComparableSalesView } from "./ComparableSalesView";

(globalThis as typeof globalThis & { React: typeof React }).React = React;

function render(compsData: {
  comparables: [];
  marketAnalysis: {
    estimatedValue: number | null;
    medianSalePrice: number | null;
    medianPricePerSqft: number | null;
    priceRange: { low: number; high: number } | null;
    basedOnComps: number;
    confidence: "High" | "Medium" | "Low" | "None";
  };
  searchParams: { radiusMiles: number; monthsBack: number; propertyClass: string };
  totalCandidates: number;
  error: string | null;
}) {
  return renderToStaticMarkup(React.createElement(ComparableSalesView, { compsData, isLoading: false }));
}

function result(overrides: Partial<ReturnType<typeof baseResult>> = {}) {
  return { ...baseResult(), ...overrides };
}

function baseResult() {
  return {
    comparables: [] as [],
    marketAnalysis: {
      estimatedValue: null,
      medianSalePrice: null,
      medianPricePerSqft: null,
      priceRange: null,
      basedOnComps: 0,
      confidence: "None" as const,
    },
    searchParams: { radiusMiles: 0.75, monthsBack: 18, propertyClass: "203" },
    totalCandidates: 0,
    error: null,
  };
}

test("no nearby sales is said plainly, with the distance and period searched", () => {
  assert.match(render(result()), /No market sales of the same property class \(203\) were recorded within 0\.75 miles in the last 18 months/);
});

test("query errors render explicitly and do not claim the area has no sales", () => {
  const html = render(result({ error: "Sales data could not be retrieved: Socrata HTTP 503" }));
  assert.match(html, /Sales data could not be retrieved: Socrata HTTP 503/);
  assert.doesNotMatch(html, /No market sales/);
});

test("Low confidence suppresses only Indicated Value while retaining sale medians", () => {
  const html = render(result({
    marketAnalysis: {
      estimatedValue: 375000,
      medianSalePrice: 400000,
      medianPricePerSqft: 250,
      priceRange: { low: 200000, high: 600000 },
      basedOnComps: 2,
      confidence: "Low",
    },
  }));

  assert.doesNotMatch(html, /text-comps-indicated-value/);
  assert.match(html, /No value estimate — too few similar recent sales to support one\./);
  assert.match(html, /Median Sale Price/);
  assert.match(html, /Median \$\/Sqft/);
  assert.match(html, /\$400K/);
  assert.match(html, /\$250/);
});

test("radius over 1.5 miles suppresses Indicated Value even with Medium confidence", () => {
  const html = render(result({
    marketAnalysis: {
      estimatedValue: 375000,
      medianSalePrice: 400000,
      medianPricePerSqft: 250,
      priceRange: { low: 200000, high: 600000 },
      basedOnComps: 3,
      confidence: "Medium",
    },
    searchParams: { radiusMiles: 1.75, monthsBack: 18, propertyClass: "203" },
  }));

  assert.doesNotMatch(html, /text-comps-indicated-value/);
  assert.match(html, /No value estimate — comps are 1\.75 mi out, too far to support one\./);
  assert.match(html, /Median Sale Price/);
  assert.match(html, /Median \$\/Sqft/);
});