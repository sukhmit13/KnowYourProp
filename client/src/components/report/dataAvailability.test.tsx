import React from "react";
import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { buildScanSections } from "./scanBuilder";
import { OwnershipTitleSection } from "./OwnershipTitleSection";

(globalThis as any).React = React;
const section = (ctx: any, id: string) => buildScanSections(ctx).find(s => s.id === id);

test("legacy empty and failed Recorder responses cannot produce clear-title headers or zero counts", () => {
  for (const lienData of [
    { documents: [], scrapedAt: "2026-11-05", overallStatus: "clear" },
    { documents: [], searchFailed: true, overallStatus: "unknown" },
  ]) {
    assert.equal(section({ lienData }, "ownership")?.verdict?.label, "Status unknown");
    const markup = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <OwnershipTitleSection pinLookupData={{ pin: "13253200810000" }} lienData={lienData} isDebtSnapshotFetched />
      </QueryClientProvider>,
    );
    assert.match(markup, /Recorder records could not be verified/);
    assert.match(markup, /Search incomplete/);
    assert.doesNotMatch(markup, />0 recorded instruments</);
    assert.doesNotMatch(markup, />No active property lien found</);
    assert.match(markup, /Check the Recorder directly/);
  }
});

test("partial transit and old AI takeaways never produce a limited-access verdict", () => {
  const transit = section({
    transitData: { ctaRail: [], ctaBus: [], metra: [{ distance: 1.25 }] },
    transitTakeaway: { headline: "Limited access: nearest rail is 25 minutes away" },
  }, "transit");
  assert.equal(transit?.verdict?.label, "Status unknown");
  assert.doesNotMatch(renderToStaticMarkup(<>{transit?.takeaway}</>), /25 minutes/);
});

test("complete local transit data replaces a stale limited-access takeaway with a strong verdict", () => {
  const transit = section({
    transitData: { coverageComplete: true, ctaRail: [{ distance: 0.42 }], ctaBus: [{ distance: 0.05 }, { distance: 0.08 }], metra: [{ distance: 1.25 }] },
    transitTakeaway: { headline: "Limited access: nearest rail is 25 minutes away" },
  }, "transit");
  assert.equal(transit?.verdict?.label, "Strong access");
  assert.doesNotMatch(renderToStaticMarkup(<>{transit?.takeaway}</>), /25 minutes/);
});
