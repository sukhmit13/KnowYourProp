import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describeProject, DevelopmentSection } from "./DevelopmentSection";
import { SectionNumberContext } from "./AccordionSection";

const project = (over: object = {}) => ({ id: "1", address: "100 N Main St", distanceMi: 0.2, mainStreet: null, work: "new", kind: "residential", singleHome: false, units: 3, unitsAmbiguous: false, stories: 3, stage: "permit", permitState: "active",
  status: "Permit active, in inspections", date: "2026-05-01", homes: null, firstPermit: "2026-05-01", teardown: null, turnedDown: false, sponsored: false, zoning: null, applicant: null, cost: 400000, contractor: "ACME", architect: null,
  records: [{ source: "Building permit", status: "Permit active, in inspections", date: "2026-05-01", id: "101", url: null, text: "ERECT 3 DU" }], ...over }) as any;
const render = (projects: any[] | null, over: object = {}) => renderToStaticMarkup(<SectionNumberContext.Provider value={23}>
  <DevelopmentSection data={projects ? { radiusMi: 1, checkedAt: "2026-12-26T00:00:00Z", councilCheckedAt: null, projects, sources: { permits: "ok", council: "ok", plan: "ok", board: "ok" } } : undefined}
    loading={false} error={false} newsData={{ developments: [] }} newsLoading={false} newsError={false} renderLogo={() => null} {...over} /></SectionNumberContext.Provider>);
const part = (html: string, id: string) => html.split(`id="development-${id}"`)[1].split("</section>")[0];

test("each project lands in one list, with its main street and records", () => {
  const html = render([project({ mainStreet: "Damen Ave" }), project({ id: "2", address: "200 N Main St", kind: "commercial", units: null }),
    project({ id: "3", address: "300 N Main St", work: "plan", stage: "requested", permitState: null, status: "Zoning change requested", zoning: "RS-3 to RT-4" })]);
  assert.match(part(html, "residential"), /100 N Main St[\s\S]*New building · 3 homes · 3 stories[\s\S]*On Damen Ave[\s\S]*1 City record/);
  assert.match(part(html, "commercial"), /200 N Main St/);
  assert.match(part(html, "proposed"), /300 N Main St[\s\S]*Zoning change requested[\s\S]*RS-3 to RT-4/);
  assert.equal((html.match(/data-testid="nearby-project"/g) || []).length, 3);
  assert.deepEqual(Array.from(html.matchAll(/class="n">([^<]+)</g), (m) => m[1]), ["23.1", "23.2", "23.3", "23.4", "23.5"]);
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
  assert.equal(describeProject(project({ work: "renovation", units: null, stories: null, homes: { before: 2, after: 1, change: -1 } })), "Conversion · 2 homes to 1");
  assert.equal(describeProject(project({ work: "renovation", units: 2, stories: null, homes: { before: null, after: null, change: 2 } })), "Conversion · 2 homes added");
  assert.equal(describeProject(project({ singleHome: true, units: 1, stories: 2 })), "New single-family home · 2 stories");
});
test("the report uses the one list, and every link into the section has a target", () => {
  const report = readFileSync(new URL("../../pages/RunDetail.tsx", import.meta.url), "utf8"), section = readFileSync(new URL("./DevelopmentSection.tsx", import.meta.url), "utf8");
  assert.match(report, /<AccordionSection \{\.\.\.accProps\("development"\)\}>[\s\S]{0,500}<DevelopmentSection/);
  assert.equal((section.match(/id="print-section-upcoming-developments"/g) || []).length, 1);
  for (const [, id] of Array.from(report.matchAll(/return '(development-[a-z]+)'/g))) assert.ok(section.includes(`id="${id}"`), id);
  assert.doesNotMatch(report, /development-permits|development-zba|print-section-new-construction/);
});
