import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildScanSections } from "./scanBuilder";

(globalThis as typeof globalThis & { React: typeof React }).React = React;

test("Corridor Intelligence uses a concise default summary", () => {
  const section = buildScanSections({}).find(({ id }) => id === "corridor");
  assert.equal(section?.summary, "Nearby major corridors and recent activity.");
});

test("Corridor badge uses recorded activity", () => {
  const section = buildScanSections({
    corridor: { kpis: { permits: 3, licenses: 5, zoningAppeals: 2 } },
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

test("New Businesses scan keeps new locations apart from replacements", () => {
  const of = (kind: string) => ({ kind }) as any;
  const section = buildScanSections({ newBusinesses: { businesses: [of("newLocation"), of("newLocation"), of("replaced"), of("unclear")] } }).find(({ id }) => id === "newBusinessLicenses");
  const text = renderToStaticMarkup(React.createElement(React.Fragment, null, section?.takeaway));
  assert.match(text, /<em>2 new business locations<\/em> within a mile in the past year; 1 more replaced another business\./);
  assert.deepEqual(section?.hero, { value: "2", label: "new business locations" });
  assert.deepEqual(section?.verdict, { tone: "context", label: "4 newly licensed" });
});

test("Professional Record scan kicker is dynamic and uses neutral context language", () => {
  const sections = buildScanSections({ professionalCount: 1, professionGroups: 1 });
  const section = sections.find(({ id }) => id === "professionals");
  const text = renderToStaticMarkup(React.createElement(React.Fragment, null, section?.takeaway));
  assert.match(text, /<em>1 name<\/em> on the public record for this property/);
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

test("nearby construction scan counts homes under way once per project and stays silent when permits failed", () => {
  const project = (over: object) => ({ stage: "permit", permitState: "active", work: "new", kind: "residential", units: 3, homes: null, turnedDown: false, sponsored: false, ...over }) as any;
  const data = { sources: { permits: "ok" }, projects: [project({}), project({ units: 45 }), project({ permitState: "complete", units: 99 }), project({ stage: "requested", permitState: null, work: "plan", units: 187 })] } as any;
  const development = buildScanSections({ development: data }).find(({ id }) => id === "development");
  assert.deepEqual(development?.hero, { value: "48", label: "homes under way" });
  assert.deepEqual(development?.verdict, { tone: "context", label: "2 under way · 1 proposed" });
  assert.equal(buildScanSections({ development: { ...data, sources: { permits: "failed" } } }).find(({ id }) => id === "development")?.hero, undefined);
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

test("In the News shows its takeaway and story count, and never calls a failed search empty", () => {
  const base = { status: "ready", property: [], neighborhoodNews: [], development: [], missedRecords: [], takeaway: null };
  const of = (over: object) => buildScanSections({ news: { ...base, ...over } as any }).find(({ id }) => id === "news");
  assert.equal(of({ searches: [{ checked: true }] })?.verdict?.label, "No stories found");
  assert.equal(of({ searches: [{ checked: false }] })?.verdict?.label, "Partly checked");
  const told = of({ neighborhoodNews: [{}], searches: [{ checked: true }], takeaway: { headline: "Two cafes opened.", text: "" } });
  assert.deepEqual([told?.verdict?.label, told?.takeaway], ["1 story", "Two cafes opened."]);
  assert.equal(buildScanSections({ news: { ...base, status: "off", searches: [] } as any }).find(({ id }) => id === "news")?.verdict, undefined);
});
