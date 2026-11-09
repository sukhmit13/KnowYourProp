import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checkIncentives } from "./incentivesChecker";
import { IncentiveCheckerCards } from "../client/src/components/IncentivesCheckerSection";

// tsx's Node runner uses classic JSX; Vite supplies the browser JSX runtime.
Object.assign(globalThis, { React });

test("HomeGrown serves verified Zone A household caps, live source links, and income-dependent grants", async () => {
  const priorFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ type: "FeatureCollection", features: [] }));
  try {
    const tracts = JSON.parse(readFileSync("server/data/homegrown_zone_b_tracts.json", "utf8"));
    const highNeed = new Set(tracts.high_need_geoids);
    const base = { lat: 41.89, lon: -87.67, zoningCode: "RT-4", unitCount: 1 };
    const zoneA = tracts.targeted_geoids.find((tract: string) => !highNeed.has(tract));
    const find = async (tractGeoid?: string, unitCount = 1) =>
      (await checkIncentives({ ...base, tractGeoid, unitCount })).find(row => row.key === "homegrown")!;
    const result = await find(zoneA);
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
    const html = renderToStaticMarkup(<IncentiveCheckerCards results={[result]} isLoading={false} naOpen={false} variant="hybrid" />);
    assert.match(html, /2026 Zone A income caps/);
    assert.match(html, /\$102,120/);
    assert.match(html, /2026 income limits/);
    assert.ok(!html.includes("/supp_info/homegrown.html"));
    const zoneB = await find(tracts.high_need_geoids[0]);
    assert.match(zoneB.statement, /150% AMI/);
    assert.match(zoneB.detailColumns![0].items.join(" "), /Zone A 120% AMI caps are not the Zone B maximum/);
    assert.ok(!zoneB.detailColumns!.flatMap(column => column.items).some(text => text.includes("$102,120")));
    assert.equal((await find(undefined)).detailColumns, undefined);
    assert.equal((await find(zoneA, 3)).detailColumns, undefined);
  } finally {
    globalThis.fetch = priorFetch;
  }
});
