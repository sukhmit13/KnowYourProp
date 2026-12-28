import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { projectCounts } from "@shared/nearbyProjects";
import type { ReportStory } from "@shared/newsReport";
import { countNote, describeProject, DevelopmentSection, unitMix } from "./DevelopmentSection";
import { SectionNumberContext } from "./AccordionSection";

const project = (over: object = {}) => ({ id: "1", address: "100 N Main St", distanceMi: 0.2, mainStreet: null, work: "new", kind: "residential", singleHome: false, units: 3, unitsAmbiguous: false, stories: 3, stage: "permit", permitState: "active",
  status: "Permit active, in inspections", date: "2026-05-01", homes: null, firstPermit: "2026-05-01", teardown: null, turnedDown: false, sponsored: false, zoning: null, applicant: null, cost: 400000, contractor: "ACME", architect: null,
  records: [{ source: "Building permit", status: "Permit active, in inspections", date: "2026-05-01", id: "101", url: null, text: "ERECT 3 DU" }], ...over }) as any;
const render = (projects: any[] | null, over: object = {}) => renderToStaticMarkup(<SectionNumberContext.Provider value={23}>
  <DevelopmentSection data={projects ? { radiusMi: 1, checkedAt: "2026-12-26T00:00:00Z", councilCheckedAt: null, projects, sources: { permits: "ok", council: "ok", plan: "ok", board: "ok" } } : undefined}
    loading={false} error={false} {...over} /></SectionNumberContext.Provider>);
const part = (html: string, id: string) => html.split(`id="development-${id}"`)[1].split("</section>")[0];

test("each project lands in one list, with its main street and records", () => {
  const html = render([project({ mainStreet: "Damen Ave" }), project({ id: "2", address: "200 N Main St", kind: "commercial", units: null }),
    project({ id: "3", address: "300 N Main St", work: "plan", stage: "requested", permitState: null, status: "Zoning change requested", zoning: "RS-3 to RT-4" })]);
  assert.match(part(html, "residential"), /100 N Main St[\s\S]*New building · 3 units · 3 stories[\s\S]*Major corridor · Damen Ave[\s\S]*1 City record/);
  assert.match(part(html, "commercial"), /200 N Main St/);
  assert.match(part(html, "proposed"), /300 N Main St[\s\S]*Zoning change requested[\s\S]*RS-3 to RT-4/);
  assert.equal((html.match(/data-testid="nearby-project"/g) || []).length, 3);
  assert.deepEqual(Array.from(html.matchAll(/class="n">([^<]+)</g), (m) => m[1]), ["23.1", "23.2", "23.3", "23.4"]);
});
test("finished and suspended projects start closed, with their count", () => {
  const html = part(render([project({ permitState: "complete" }), project({ id: "2", permitState: "stalled" })]), "residential");
  assert.match(html, /None with an active permit/);
  assert.match(html, /Permit suspended or expired \(1\)/);
  assert.match(html, /Finished \(1\)/);
});
test("none, could not be checked and loading are different messages", () => {
  assert.match(render([]), /None found within 1 mile/);
  const failed = render(null, { error: true });
  assert.match(failed, /Building permits could not be checked/);
  assert.match(failed, /Zoning filings and hearings could not be checked/);
  assert.doesNotMatch(failed, /class="bv">0</);
  assert.doesNotMatch(render(null, { loading: true }), /could not be checked|None found/);
});
test("conversions say what changed", () => {
  assert.equal(describeProject(project({ work: "renovation", units: null, stories: null, homes: { before: 2, after: 1, change: -1 } })), "Conversion · 2 units to 1");
  assert.equal(describeProject(project({ work: "renovation", units: 2, stories: null, homes: { before: null, after: null, change: 2 } })), "Conversion · 2 units added");
  assert.equal(describeProject(project({ singleHome: true, units: 1, stories: 2 })), "New single-family home · 2 stories");
});
test("the report uses the one list, and every link into the section has a target", () => {
  const report = readFileSync(new URL("../../pages/RunDetail.tsx", import.meta.url), "utf8"), section = readFileSync(new URL("./DevelopmentSection.tsx", import.meta.url), "utf8");
  assert.match(report, /<AccordionSection \{\.\.\.accProps\("development"\)\}>[\s\S]{0,500}<DevelopmentSection/);
  assert.equal((section.match(/id="print-section-upcoming-developments"/g) || []).length, 1);
  for (const [, id] of Array.from(report.matchAll(/return '(development-[a-z]+)'/g))) assert.ok(section.includes(`id="${id}"`), id);
  assert.doesNotMatch(report, /development-permits|development-zba|print-section-new-construction/);
});

const story = (over: Partial<ReportStory> = {}): ReportStory => ({ headline: "Homes planned on Main", summary: "s", kind: "development", status: "planned", date: "2025-03-01", address: "100 N Main St", homes: 3, saidHomes: 50, sources: [{ name: "x", url: "https://blockclubchicago.org/a", title: "" }], newsroom: true, miles: 0.2, mainStreet: null, place: null, cityRecord: null, ...over });
const search = (checked = true) => ({ part: "development" as const, label: "100 N Main St", why: "", stories: 1, checked });
const ready = (stories: ReportStory[], over: object = {}) => ({ news: { status: "ready", done: 1, of: 1, checkedAt: "2026-12-27T00:00:00Z", stories, searches: [search()], missedRecords: [], ...over } });
const homes = (html: string) => html.match(/class="bv">([^<]+)</)![1];
test("an article sits with its project, found under any address the City used, and changes no count", () => {
  const nearer = project({ id: "0", address: "50 N Main St", distanceMi: 0.1 }), about = project({ alsoAt: ["104 N Main St"] });
  const html = render([nearer, about], ready([story({ address: "104 North Main Street" })]));
  const list = part(html, "residential");
  assert.ok(list.indexOf("100 N Main St") < list.indexOf("50 N Main St"));
  assert.match(list, /In the news[\s\S]*href="https:\/\/blockclubchicago\.org\/a"[\s\S]*First reported as 50 units; the permit says 3\./);
  assert.match(list, /kyp-archlogo[\s\S]*block-club-icon\.png/);
  assert.equal(homes(html), homes(render([nearer, about])));
  assert.doesNotMatch(html, /Reported in the News Only/);
});
test("the article's count is only noted when it is not the City's", () => {
  assert.equal(countNote(story({ saidHomes: null }), project()), null);
  assert.equal(countNote(story({ date: "2026-08-01" }), project()), "The article says 50 units; the permit says 3.");
  assert.equal(countNote(story(), project({ units: null, stage: "approved" })), "The article says 50 units. The City filing does not state a count.");
});
test("a story about five houses on five permits does not say one permit shrank", () => {
  assert.equal(countNote(story({ homes: 5, saidHomes: null }), project({ singleHome: true, units: null })), "The article is about 5 units; this permit is for 1.");
});
test("a project only the news reports is listed apart and never added", () => {
  const only = [story({ address: "900 N Oak St", homes: 40, saidHomes: null }), story({ address: "900 N. Oak St", homes: 40, saidHomes: null, sources: [{ name: "y", url: "https://y.com/b", title: "" }] })];
  const html = render([project()], ready(only));
  assert.equal(homes(html), "3");
  assert.match(html, /News reports 1 more project, not found in City records yet and not in these counts/);
  assert.equal((html.match(/data-testid="news-only-project"/g) || []).length, 1);
  assert.deepEqual(Array.from(html.matchAll(/class="n">([^<]+)</g), (m) => m[1]), ["23.1", "23.2", "23.3", "23.4", "23.5"]);
  for (const no of [{ newsroom: false }, { miles: 1.2 }, { status: "withdrawn" as const }]) assert.doesNotMatch(render([project()], ready([story({ address: "900 N Oak St", ...no })])), /news-only-project/);
});
test("a news search that failed, is running or never ran is said as such", () => {
  assert.match(render([project()], { ...ready([], { searches: [search(false)] }), onRetryNews: () => {} }), /Some of the news could not be checked[\s\S]*Try again/);
  assert.match(render([project()], { newsFailed: true }), /The news could not be checked/);
  assert.match(render([project()], ready([], { status: "working", done: 2, of: 5 })), /2 of 5 done/);
  assert.match(render([project()], { ...ready([], { status: "off" }), shared: true }), /was not searched for this report/);
});
test("homes already standing or already permitted are said, not counted", () => {
  const html = render([project({ work: "plan", stage: "approved", permitState: null, units: null, standingHomes: 10 }), project({ id: "2", address: "200 N Main St", work: "plan", stage: "approved", permitState: null, units: 6, permittedHomes: 4 })]);
  assert.match(html, /10 units already in the building, not counted as new/);
  assert.match(html, /4 more units in this plan already have permits/);
});

test("when a City source was only partly read, a news-only project is not called missing from the City", () => {
  const data = { radiusMi: 1, checkedAt: "2026-12-26T00:00:00Z", councilCheckedAt: null, projects: [project()], sources: { permits: "ok", council: "ok", plan: "partial", board: "ok" } };
  const html = render([], { data, ...ready([story({ address: "900 N Oak St" })]) });
  assert.match(html, /not found in the City records that could be read and not in these counts/);
  assert.match(html, /may already be on file with the City/);
});

test("the unit total is split so it does not read as houses", () => {
  const list = [project({ singleHome: true, units: 1 }), project({ units: 3 }), project({ units: 62, kind: "mixed" }), project({ work: "renovation", units: 2, homes: { before: 2, after: 4, change: 2 } })];
  const c = projectCounts(list);
  assert.deepEqual([c.homesUnderWay, c.houses, c.inNewBuildings, c.addedInside], [68, 1, 65, 2]);
  assert.equal(unitMix(c), ": 1 single-family house, 65 in new multi-unit buildings, 2 added inside standing buildings");
});
