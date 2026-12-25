import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildScanSections } from "./scanBuilder";
import { compareCorridorLicenses } from "@shared/corridorLicenseComparison";

(globalThis as typeof globalThis & { React: typeof React }).React = React;

test("Corridor Intelligence uses a concise default summary", () => {
  const section = buildScanSections({}).find(({ id }) => id === "corridor");
  assert.equal(section?.summary, "Nearby major corridors and recent activity.");
});

test("Corridor badge uses recorded activity, not neighborhood-news momentum", () => {
  const section = buildScanSections({
    corridor: { kpis: { permits: 3, licenses: 5, zoningAppeals: 2, articles: null } },
    nnTakeaway: { takeaway: { title: "An unrelated neighborhood headline" }, kpis: { momentumLabel: "High" } },
  }).find(({ id }) => id === "corridor");
  assert.deepEqual(section?.verdict, { tone: "context", label: "3 permits · 5 new licenses" });
  assert.equal(section?.takeaway, undefined);
  assert.equal(section?.summary, "Nearby major corridors and recent activity.");
});

test("Corridor badge preserves source-specific unknowns and singular counts", () => {
  const section = buildScanSections({
    corridor: { kpis: { permits: null, licenses: 1, zoningAppeals: 2 } },
  }).find(({ id }) => id === "corridor");
  assert.equal(section?.verdict?.label, "1 new license · 2 zoning appeals");
  for (const corridor of [
    { kpis: { permits: 0, licenses: null } },
    { kpis: { permits: 3 }, sourceCoverage: { permits: { status: "unavailable" } } },
    { is_near_corridor: false, kpis: { permits: 3 } },
    { kpis: { permits: -1, licenses: NaN } },
  ]) {
    assert.equal(buildScanSections({ corridor }).find(({ id }) => id === "corridor")?.verdict, undefined);
  }
});

test("Corridor badge shows verified zeros without implying no activity across unknown sources", () => {
  const section = buildScanSections({
    corridor: { kpis: { permits: 0, licenses: null }, sourceCoverage: { permits: { status: "available" } } },
  }).find(({ id }) => id === "corridor");
  assert.equal(section?.verdict?.label, "0 permits");
});

test("Corridor badge keeps large activity counts compact", () => {
  const section = buildScanSections({
    corridor: { kpis: { permits: 12000, licenses: 2300 } },
  }).find(({ id }) => id === "corridor");
  assert.equal(section?.verdict?.label, "12K permits · 2.3K new licenses");
});

test("Mortgage & Lending Market scan hero counts returned comparables", () => {
  const section = buildScanSections({ compsData: { comparables: [{}, {}, {}] } }).find(({ id }) => id === "market");
  assert.deepEqual(section?.hero, { value: "3", label: "comps" });
});

test("Mortgage & Lending Market omits the comp hero when no comparables are returned", () => {
  const section = buildScanSections({ compsData: { comparables: [] } }).find(({ id }) => id === "market");
  assert.equal(section?.hero, undefined);
});

test("Business License scan describes license issuances without asserting business openings", () => {
  const section = buildScanSections({ businessLicenses: { totalCount: 4, priorPeriodCount: 2, changePct: 100 } })
    .find(({ id }) => id === "newBusinessLicenses");
  const text = renderToStaticMarkup(React.createElement(React.Fragment, null, section?.takeaway));
  assert.match(text, /4 businesses with new licenses/);
  assert.doesNotMatch(text, /opened|opening|formation/i);
  assert.deepEqual(section?.hero, { value: "4", label: "businesses with new licenses" });
  assert.equal(section?.verdict?.label, "History unavailable");
});

test("Nearby-license header does not equate more same-address issuances with growth", () => {
  const observation = (businessName: string, startDate: string) => ({
    businessName, startDate, address: "100 W Test Ave", licenseCategory: "food" as const,
    licenseType: "Food", latitude: 41.9, longitude: -87.6, distanceMiles: 0.1,
  });
  const issuanceComparison = compareCorridorLicenses([
    observation("Old Cafe", "2024-01-01"),
    observation("Prior Cafe", "2025-01-01"),
    observation("New Cafe", "2026-01-01"),
    observation("Another Name", "2026-07-01"),
  ], new Date("2026-10-03T12:00:00Z"));
  const section = buildScanSections({
    businessLicenses: { totalCount: 2, priorPeriodCount: 1, changePct: 100, issuanceComparison },
  }).find(({ id }) => id === "newBusinessLicenses");
  assert.deepEqual(section?.verdict, { tone: "context", label: "Unseen sites unchanged" });
  assert.deepEqual(section?.hero, { value: "0", label: "previously unseen licensed addresses" });
  const text = renderToStaticMarkup(React.createElement(React.Fragment, null, section?.takeaway));
  assert.match(text, /0 previously unseen licensed addresses/);
  assert.doesNotMatch(text, /100%|growth|new businesses/);
});

test("Professional Record scan kicker is dynamic and uses neutral context language", () => {
  const sections = buildScanSections({ professionalCount: 1, professionGroups: 1 });
  const section = sections.find(({ id }) => id === "professionals");
  const text = renderToStaticMarkup(React.createElement(React.Fragment, null, section?.takeaway));
  assert.match(text, /<em>1 name<\/em> on the public record that has worked on this address/);
  assert.deepEqual(section?.hero, { value: "1", label: "name" });
  assert.deepEqual(section?.verdict, { tone: "context", label: "1 profession" });
  assert.equal(buildScanSections({ professionalCount: 4, professionGroups: 3 }).find(({ id }) => id === "professionals")?.verdict?.tone, "context");
  assert.deepEqual(
    buildScanSections({ professionalCount: 7 }).find(({ id }) => id === "professionals")?.hero,
    { value: "7", label: "names" },
  );
  assert.equal(buildScanSections({ professionalCount: 7 }).find(({ id }) => id === "professionals")?.verdict, undefined);
  assert.equal(buildScanSections({}).find(({ id }) => id === "professionals")?.hero, undefined);
});

test("merged development scan leads with recent-permit units, not permit counts or combined units", () => {
  const sections = buildScanSections({
    newConstruction: { subject: { totalPermits: 55 }, trend: { changePct: 12, suppressed: false } },
    development: { pipeline: { unitsUnderConstruction: 48, potentialUnits: 187, permitUnitsSource: "description" } },
  });
  assert.ok(!sections.some(({ id }) => id === "newConstruction"));
  const development = sections.find(({ id }) => id === "development");
  assert.deepEqual(development?.hero, { value: "~48", label: "units" });
  assert.equal(development?.verdict?.tone, "context");
  const text = renderToStaticMarkup(React.createElement(React.Fragment, null, development?.takeaway));
  assert.match(text, /~48 known units<\/em> permitted in the past 18 months\./);
  assert.doesNotMatch(text, /235|187|55 new-construction/);
});

test("unknown development unit count does not create a zero unit hero", () => {
  const development = buildScanSections({ development: { pipeline: { unitsUnderConstruction: null } } })
    .find(({ id }) => id === "development");
  assert.equal(development?.hero, undefined);
});

test("unknown permit descriptions never create a zero hero; readable counts are identified as partial", () => {
  const unknown = buildScanSections({ development: { pipeline: { unitsUnderConstruction: null, observedUnitsUnderConstruction: 0, permitUnitsUnknownAddressCount: 1, permitUnitsSource: "description" } } })
    .find(({ id }) => id === "development");
  assert.equal(unknown?.hero, undefined);
  const partial = buildScanSections({ development: { pipeline: { unitsUnderConstruction: null, observedUnitsUnderConstruction: 12, permitUnitsUnknownAddressCount: 1, permitUnitsSource: "description" } } })
    .find(({ id }) => id === "development");
  assert.deepEqual(partial?.hero, { value: "~12", label: "units" });
  const text = renderToStaticMarkup(React.createElement(React.Fragment, null, partial?.takeaway));
  assert.match(text, /~12 known units<\/em> permitted in the past 18 months\./);
  assert.doesNotMatch(text, /Readable counts only|some permitted addresses/);
});

const ownership = (ctx: Parameters<typeof buildScanSections>[0]) =>
  buildScanSections(ctx).find(({ id }) => id === "ownership");

test("Ownership & Title shows Checking while Recorder records are pending", () => {
  const section = ownership({ isLoadingLiens: true });
  assert.deepEqual(section?.verdict, { tone: "context", label: "Checking" });
  const text = renderToStaticMarkup(React.createElement(React.Fragment, null, section?.takeaway));
  assert.match(text, /Checking Recorder records/);
  assert.doesNotMatch(text, /unknown/i);
});

test("Ownership & Title omits status badge when Recorder search is unresolved", () => {
  for (const lienData of [undefined, { searchFailed: true }]) {
    const section = ownership({ lienData });
    assert.equal(section?.verdict, undefined);
  }
});

test("Ownership & Title preserves a cached result during refresh", () => {
  const section = ownership({ isLoadingLiens: true, lienData: { activeLienCount: 0, searchVerified: true } });
  assert.equal(section?.verdict?.label, "No open liens found");
});

test("Ownership & Title shows Checking during retry of a failed search", () => {
  const section = ownership({ isLoadingLiens: true, lienData: { searchFailed: true } });
  assert.equal(section?.verdict?.label, "Checking");
});

test("Ownership & Title shows Potential liens for foreclosure, lis pendens, or active liens, and Title clear when pre-sale liens resolve", () => {
  assert.equal(ownership({ lienDistress: { hasForeclosureActive: true } })?.verdict?.label, "Potential liens");
  assert.equal(ownership({ lienDistress: { lis: { activeCount: 1 } } })?.verdict?.label, "Potential liens");
  assert.equal(ownership({ lienDistress: { liens: { activeCount: 1 } } })?.verdict?.label, "Potential liens");
  assert.equal(ownership({
    lienData: { activeLienCount: 2, searchVerified: true },
    lienDistress: { hasForeclosureActive: false, lis: { activeCount: 0 }, liens: { activeCount: 0 } },
  })?.verdict?.label, "No open liens found");
});

test("report scan excludes Pre-Title Check while retaining Ownership & Title evidence", () => {
  const sections = buildScanSections({ lienData: { activeLienCount: 2 } });
  assert.ok(!sections.some(({ id, title }) => id === "debt" || /Pre-Title/i.test(title)));
  assert.deepEqual(sections.find(({ id }) => id === "ownership")?.verdict,
    { tone: "attention", label: "Potential liens" });
  assert.ok(sections.some(({ id }) => id === "market"));
});
test("Ownership & Title never says active foreclosure", () => {
  const text = (ctx: any) => renderToStaticMarkup(React.createElement(React.Fragment, null, ownership(ctx)?.takeaway));
  const clear = text({ lienData: { searchVerified: true }, lienDistress: { hasForeclosureActive: false } });
  assert.match(clear, /No open liens, lawsuit notices or foreclosure filings were found/);
  const filed = text({ lienData: { searchVerified: true }, lienDistress: { hasForeclosureActive: true, foreclosureDate: "03/02/2026" } });
  assert.match(filed, /foreclosure filing recorded 03\/02\/2026 has <em>no release or dismissal on record/);
  for (const t of [clear, filed]) assert.doesNotMatch(t, /active foreclosure/i);
});
