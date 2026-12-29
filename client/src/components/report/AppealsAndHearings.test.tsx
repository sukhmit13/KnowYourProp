import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppealCompsPanel } from "./AppealCompsPanel";
import { PtabAppeals } from "./PtabAppeals";
import { CityHearings } from "./BuildingViolations";

(globalThis as any).React = React;
const text = (node: any) => renderToStaticMarkup(node).replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");

test("filing dates come from the live calendars, for a condo too, and never as a date we typed", () => {
  const found: any = { skipped: "condo", answer: null, subject: null, similar: null, comps: [], township: "Jefferson" };
  const html = renderToStaticMarkup(<AppealCompsPanel found={found} loading={false} />);
  assert.match(html, /Jefferson Township/);
  assert.match(html, /assessment-calendar-and-deadlines/);
  assert.match(html, /dates-and-deadlines/);
  assert.match(html, /certificates-error-valuations/);
  assert.doesNotMatch(text(<AppealCompsPanel found={{ ...found, township: undefined }} loading={false} />), /This property is in|20\d\d/);
});

test("past years show the ruling already made, and an outage is not shown as nothing found", () => {
  const year = (y: number, more = {}) => ({ year: y, answer: "case", perSqft: 140, middlePerSqft: 90, neighborsWon: 2, reviewed: null, ...more });
  const found: any = { skipped: null, answer: "none", taxYear: 2026, stage: "Assessor, after appeals", permitWork: 0, comps: [], subject: { sqft: 1000, yearBuilt: 1920, perSqft: 100, marketValue: 150000 }, similar: { homes: 10, perSqft: 100, sameAge: 10, sameAgePerSqft: 100, lower: 0 }, past: [year(2025), year(2024, { reviewed: "Board of Review" })] };
  const shown = text(<AppealCompsPanel found={found} loading={false} />);
  assert.match(shown, /2025Yes\$140\$9022024/);
  assert.match(shown, /the Board of Review already ruled on it/);
  assert.match(text(<AppealCompsPanel found={{ ...found, past: null }} loading={false} />), /Past years could not be checked/);
});

test("only the outcomes on the list are explained", () => {
  const one = (disposition: string | null) => ({ id: "1", disposition, violations: ["X"], fine: null, violationDate: "2026-01-01", hearingDate: "2026-02-01" });
  const scofflaw = { latestList: "2026-01-01", lists: [], caseNumber: null };
  const shown = text(<CityHearings hearings={[one("Default"), one("Liable")]} scofflaw={scofflaw} isLoading={false} />);
  assert.match(shown, /Default: the owner didn't appear/);
  assert.match(shown, /within 21 days/);
  assert.match(shown, /Liable:/);
  assert.doesNotMatch(shown, /Non-suit:|Not liable:|Continuance:/);
  assert.match(shown, /Circuit Court aren't in/);
  assert.doesNotMatch(text(<CityHearings hearings={[]} scofflaw={scofflaw} isLoading={false} />), /Circuit Court aren't in/);
});

test("a State case is shown on its year, and an outage or an empty search each say so", () => {
  const cases = [{ taxYear: 2025, docket: "2025-00002", boardTotal: 9000, stateTotal: null, closed: null, reason: null }, { taxYear: 2020, docket: "2020-00001", boardTotal: 12000, stateTotal: 7000, closed: "2024-07-16", reason: "Stipulation" }];
  const html = renderToStaticMarkup(<PtabAppeals cases={cases} loading={false} />);
  assert.match(html, /property\.asp\?docketno=20-00001/);
  assert.match(html, /Open/);
  assert.match(html, /Reduced \$5,000/);
  assert.match(text(<PtabAppeals cases={null} loading={false} />), /could not be checked/);
  assert.match(text(<PtabAppeals cases={[]} loading={false} />), /No State appeal on file/);
  const found: any = { skipped: null, answer: "none", taxYear: 2026, stage: "Assessor, after appeals", permitWork: 0, comps: [], subject: { sqft: 1000, yearBuilt: 1920, perSqft: 100, marketValue: 150000 }, similar: { homes: 10, perSqft: 100, sameAge: 10, sameAgePerSqft: 100, lower: 0 }, past: [{ year: 2025, answer: "case", perSqft: 140, middlePerSqft: 90, neighborsWon: 2, reviewed: null }], ptab: cases };
  assert.match(text(<AppealCompsPanel found={found} loading={false} />), /the State has an open case on it/);
});
