import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { checkIncentives } from "./incentivesChecker";
import { visibleIncentives, isVisibleIncentive } from "../shared/incentiveLifecycle";
import { IncentiveCheckerCards, checkerAvail, type CheckResult } from "../client/src/components/IncentivesCheckerSection";

Object.assign(globalThis, { React });

const row = (key: string): CheckResult => ({
  key, name: key, category: "Grant", status: "in_area",
  statement: "Old cached positive result", automatic: true, actionRequired: false,
});

test("retired entries cannot reappear through cached cards or shared availability counts", () => {
  const stale = [row("cejst"), row("dceo_oe3"), row("homegrown")];
  const current = visibleIncentives(stale);
  assert.deepEqual(current.map(row => row.key), ["homegrown"]);
  assert.equal(current.filter(row => checkerAvail(row) === 0).length, 1);
  assert.equal(renderToStaticMarkup(<IncentiveCheckerCards results={stale.slice(0, 2)} isLoading={false} naOpen={true} />), "");
  assert.equal(isVisibleIncentive({ key: "future_program", implement: "discontinued" }), false);
  assert.equal(isVisibleIncentive({ key: "solar_for_all" }), true);
  assert.equal(isVisibleIncentive({ key: "iaca_cpg" }), true, "exhausted funding is not program termination");
  const config = JSON.parse(readFileSync("server/data/incentives-config.json", "utf8"));
  assert.ok(!visibleIncentives(config.programs).some(row => ["cejst", "dceo_oe3"].includes(row.key)));
});

test("eligible cyclical programs stay likely relevant with explicit intake warnings; retired programs stay absent", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async input => String(input).includes("services7.arcgis.com")
    ? Response.json({ features: [{ attributes: { Area: "Zone A" } }] })
    : Response.json({ type: "FeatureCollection", features: [] });
  try {
    const base = { lat: 41.8971, lon: -87.6751, unitCount: 10, zoningCode: "B3-2", role: "investor", transactionType: "purchasing" };
    const arts = await checkIncentives({ ...base, projectCategory: "Commercial", projectType: "Performing Arts Venue / Live Theater", entityType: "nonprofit", isOfficialLandmark: true });
    assert.ok(!arts.some(row => ["cejst", "dceo_oe3"].includes(row.key)));
    for (const key of ["iaca_gos", "iaca_cpg", "adopt_landmark"]) {
      const result = arts.find(row => row.key === key)!;
      assert.equal(result.status, "potentially_eligible", key);
      assert.equal(checkerAvail(result), 0, key);
      assert.equal(result.actionRequired, false);
      assert.ok(result.statement.includes(result.applicationAvailability!.notice));
      assert.match(result.statement, /Likely relevant to your project, but not currently accepting new applications/);
    }
    const html = renderToStaticMarkup(<IncentiveCheckerCards results={arts.filter(row => ["iaca_gos", "iaca_cpg"].includes(row.key))} isLoading={false} naOpen={true} />);
    assert.match(html, /Not Accepting Applications/);
    assert.match(html, /Funds Allotted/);
    assert.match(html, /class="inc caution/);
    assert.match(html, /August 7, 2026/);
    // A cinema may be a business or a nonprofit, so without an answer that is the open question.
    const cinema = async (entityType: string | null) => (await checkIncentives({ ...base, projectType: "Movie Theater", projectCategory: "Commercial - Entertainment", entityType })).find(row => row.key === "iaca_gos")!;
    assert.match((await cinema(null)).statement, /whether yours is a nonprofit/);
    assert.equal((await cinema("for_profit")).status, "not_applicable");
    const daycare = await checkIncentives({ ...base, projectType: "Day Care Center" });
    const smartStart = daycare.find(row => row.key === "idhs_smart_start")!;
    const beforeRound4 = new Date().toISOString().slice(0, 10) < "2027-01-24";
    assert.equal(smartStart.applicationAvailability?.state, beforeRound4 ? "upcoming" : undefined, "the notice ends when the round opens");
    assert.equal(smartStart.status, "potentially_eligible");
    assert.equal(checkerAvail(smartStart), 0);
    if (beforeRound4) assert.match(renderToStaticMarkup(<IncentiveCheckerCards results={[smartStart]} isLoading={false} naOpen={true} />), /Not Open Yet/);
    const primary = await checkIncentives({ ...base, role: "owner_primary", projectType: "Performing Arts Venue / Live Theater" });
    assert.equal(primary.find(row => row.key === "iaca_cpg")!.status, "not_applicable", "closed intake must not override purchase-purpose exclusion");
    assert.ok(arts.some(row => row.key === "taxsmart_mcc"), "an old broken link does not mean TaxSmart ended");
  } finally {
    globalThis.fetch = original;
  }
});
