import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checkIncentives } from "./incentivesChecker";
import { IncentiveCheckerCards } from "../client/src/components/IncentivesCheckerSection";
import { IncentiveCard } from "../client/src/components/IncentiveCard";
import { createHomegrownZoneLookup, parseHomegrownZoneResponse } from "./homegrownZones";
import { incentivePurposeAdjustment } from "../shared/incentivePurpose";

// tsx's Node runner uses classic JSX; Vite supplies the browser JSX runtime.
Object.assign(globalThis, { React });

test("official address zones, household income caps, repayment and buyer-purpose screening", async () => {
  const priorFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === "services7.arcgis.com") {
      const lat = Number(url.searchParams.get("geometry")!.split(",")[1]);
      if (lat === 40) return new Response("unavailable", { status: 503 });
      if (lat === 39) return Response.json({ features: [] });
      return Response.json({ features: [{ attributes: { Area: lat === 42 ? "Zone B" : "Zone A" } }] });
    }
    return Response.json({ type: "FeatureCollection", features: [] });
  };
  try {
    const base = { lat: 41.89, lon: -87.67, zoningCode: "RT-4", unitCount: 1 };
    const find = async (lat = 41.89, unitCount = 1, isCondo = false) =>
      (await checkIncentives({ ...base, lat, unitCount, isCondo })).find(row => row.key === "homegrown")!;
    const result = await find();
    assert.equal(result.status, "in_area");
    assert.match(result.statement, /\$40,000 to \$70,000/);
    assert.match(result.statement, /final zone, income and grant determination/);
    assert.equal(result.learnMoreUrl, "https://www.chicago.gov/city/en/depts/doh/provdrs/homebuyers/svcs/HomeGrown.html");
    const items = result.detailColumns!.flatMap(column => column.items).join("\n");
    for (const cap of ["1 person: $102,120", "2 persons: $116,640", "3 persons: $131,280", "4 persons: $145,800", "5 persons: $157,560"]) {
      assert.ok(items.includes(cap));
    }
    assert.match(items, /May 1, 2026/);
    assert.match(items, /not ZIP-specific/);
    assert.match(items, /age 18 and over/);
    assert.match(items, /120% limit means 1.2 times/);
    assert.match(items, /20% above 100% AMI/);
    assert.match(items, /four-person 100% AMI benchmark is \$121,500/);
    const html = renderToStaticMarkup(<IncentiveCheckerCards results={[result]} isLoading={false} naOpen={false} variant="hybrid" />);
    assert.match(html, /2026 Zone A household income caps/);
    assert.match(html, /\$102,120/);
    assert.match(html, /2026 income limits/);
    assert.ok(!html.includes("/supp_info/homegrown.html"));
    assert.match(html, /1\/60/);
    assert.match(html, /\$36,000/);
    assert.match(html, /Can I rent\?/);
    assert.match(html, /What happens to my down payment assistance/);
    assert.match(html, /cannot exceed 25% of the purchase price/);
    assert.match(html, /first-come, first-served/);
    assert.match(html, /only a complete application/);
    assert.match(html, /not taking applications or adding names to a waitlist/);
    assert.match(html, /90 days from approval/);
    assert.match(html, /One 30-day extension may be granted, but is not guaranteed/);
    assert.match(html, /City Zone Lookup/);
    const zoneB = await find(42);
    assert.match(zoneB.statement, /150% AMI/);
    assert.match(zoneB.detailColumns![0].items.join(" "), /1 person: \$127,650/);
    assert.match(zoneB.detailColumns![1].items.join(" "), /calculated as 1.5/);
    assert.match(zoneB.detailColumns![1].items.join(" "), /150% limit means 1.5 times/);
    assert.match(zoneB.detailColumns![1].items.join(" "), /50% above 100% AMI/);
    assert.match(zoneB.detailColumns![1].items.join(" "), /150% cap is \$182,250/);
    const zoneBFaq = zoneB.detailColumns!.find(column => column.head === "Common questions")!.items.join(" ");
    assert.match(zoneBFaq, /first-come, first-served/);
    assert.match(zoneBFaq, /90 days from approval/);
    assert.ok(!zoneB.detailColumns!.flatMap(column => column.items).some(text => text.includes("$102,120")));
    assert.equal((await find(40)).status, "data_pending");
    assert.equal((await find(40)).detailColumns, undefined);
    assert.equal((await find(39)).status, "not_in_area");
    assert.equal((await find(41.89, 3)).status, "not_applicable");
    assert.equal((await find(41.89, 80, true)).status, "in_area", "a condo is one purchased unit, not the whole building");
    const purpose = { role: "owner_primary", transactionType: "purchasing" };
    const personal = await checkIncentives({ ...base, ...purpose, unitCount: 80, isCondo: true, projectCategory: "Residential" });
    for (const key of ["lihtc", "dda", "cook_class_9", "ahsap", "aro"]) {
      const row = personal.find(row => row.key === key)!;
      assert.equal(row.status, "not_applicable", key);
      assert.match(row.statement, /primary-residence purchase/);
    }
    assert.equal(personal.find(row => row.key === "homegrown")!.status, "in_area");
    assert.equal(personal.find(row => row.key === "homegrown")!.applicationAvailability!.state, "closed");
    assert.equal(incentivePurposeAdjustment("cha-opportunity", purpose), undefined, "future voucher rental remains relevant");
    assert.equal(incentivePurposeAdjustment("dda", { role: "investor", isCondo: true })?.state, 3, "DDA does not apply to a condo unit");
    assert.equal(incentivePurposeAdjustment("tod", { role: "investor", isCondo: true })?.state, 3, "TOD does not apply to a condo unit");
    for (const key of ["adu", "solar_for_all", "idhs_smart_start", "idhs_esg", "idhs_homeless_youth", "ihda_psh", "iaca_gos"]) {
      assert.equal(incentivePurposeAdjustment(key, { role: "investor", isCondo: true })?.state, 3, `${key} does not apply to a condo unit`);
    }
    assert.equal(incentivePurposeAdjustment("cha-opportunity", { role: "investor", isCondo: true }), undefined, "CHA remains relevant for a condo unit");
    // The City's HomeGrown page: "non-resident or investment properties are not eligible."
    assert.equal(incentivePurposeAdjustment("homegrown", { role: "investor", isCondo: true })?.state, 3, "HomeGrown is for owner-occupants");
    assert.equal(incentivePurposeAdjustment("taxsmart_mcc", { role: "investor", isCondo: true })?.state, 3, "TaxSmart is for owner-occupants");
    for (const key of ["homegrown", "taxsmart_mcc"]) assert.equal(incentivePurposeAdjustment(key, { ...purpose, isCondo: true }), undefined, `${key} remains condo-eligible for a resident buyer`);
    assert.equal(incentivePurposeAdjustment("solar_for_all", purpose), undefined);
    assert.equal(incentivePurposeAdjustment("taxsmart_mcc", purpose), undefined);
    assert.equal(incentivePurposeAdjustment("lihtc", { role: "investor", transactionType: "purchasing" }), undefined);
    assert.equal(incentivePurposeAdjustment("lihtc", { role: "owner_primary", transactionType: "leasing_landlord" }), undefined);
    assert.equal(incentivePurposeAdjustment("lihtc", {}) , undefined);
    const investor = await checkIncentives({ ...base, unitCount: 80, projectCategory: "Residential", role: "investor", transactionType: "purchasing" });
    assert.equal(investor.find(row => row.key === "lihtc")!.status, "potentially_eligible");
    const adjusted = renderToStaticMarkup(<IncentiveCard name="QCT" type="Tax Credit" state="na" pill_label="Not for This Purchase"
      verdict="Eligible!" applicabilityNote={incentivePurposeAdjustment("qct", purpose)!.note}
      keyfacts={[{ label: "Wrong positive", value: "Eligible!" }]} />);
    assert.match(adjusted, /Not applicable to this primary-residence purchase/);
    assert.ok(!adjusted.includes("Eligible!"));
  } finally {
    globalThis.fetch = priorFetch;
  }
});

test("zone responses fail closed on errors, ambiguous boundaries and missing data", () => {
  for (const value of [{}, { error: {} }, { exceededTransferLimit: true, features: [] },
    { features: [{ attributes: { Area: "Zone C" } }] },
    { features: [{ attributes: { Area: "Zone A" } }, { attributes: { Area: "Zone B" } }] }]) {
    assert.equal(parseHomegrownZoneResponse(value).status, "unavailable");
  }
  assert.equal(parseHomegrownZoneResponse({ features: [] }).status, "outside");
});

test("zone lookups share concurrent work and cache failures without guessing a zone", async () => {
  let calls = 0;
  const lookup = createHomegrownZoneLookup(async (input) => {
    calls++;
    const url = new URL(String(input));
    assert.equal(url.searchParams.get("geometry"), "-87.675,41.897");
    assert.equal(url.searchParams.get("inSR"), "4326");
    return Response.json({ features: [{ attributes: { Area: "Zone A" } }] });
  });
  const [a, b] = await Promise.all([lookup(41.897, -87.675), lookup(41.897, -87.675)]);
  assert.deepEqual(a, { status: "matched", zone: "A" });
  assert.deepEqual(b, a);
  await lookup(41.897, -87.675);
  assert.equal(calls, 1);
  let errors = 0;
  const failed = createHomegrownZoneLookup(async () => { errors++; throw new Error("offline"); });
  assert.equal((await failed(41.897, -87.675)).status, "unavailable");
  assert.equal((await failed(41.897, -87.675)).status, "unavailable");
  assert.equal(errors, 1);
  assert.equal((await failed(NaN, -87.675)).status, "unavailable");
});
