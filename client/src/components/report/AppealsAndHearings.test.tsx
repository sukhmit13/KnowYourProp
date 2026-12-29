import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppealCompsPanel } from "./AppealCompsPanel";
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
