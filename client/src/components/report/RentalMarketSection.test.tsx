import assert from "node:assert/strict";
import test from "node:test";
import { load } from "cheerio";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { hudRent, middleOf, RentalMarketSection, rentGap, rentRows, shortTermAnswer } from "./RentalMarketSection";
import { aduAnswer, DevelopmentPotentialSection, lotConditions } from "./DevelopmentPotentialSection";
import { developmentPotential } from "@/lib/developmentPotential";

(globalThis as any).React = React;
const facts = { zoning: "RT-4", zipCode: "60618", communityArea: "North Center", aduZone: "Zoning-Eligible", aduCheck: { status: "yes" } } as any;
const fmr = { zipCode: "60618", fiscalYear: 2026, currentFiscalYear: 2027, rents: { efficiency: 1, oneBed: 2, twoBed: 2000, threeBed: 4, fourBed: 5 } };
const check = (status: string, extra = {}) => ({ status, source: "City", sourceUrl: "https://data.cityofchicago.org/d/x", ...extra }) as any;
const base = { facts, history: { items: [] }, zip: null, nearby: null, fmr, airbnb: null, showCommercial: false, commercial: null } as any;
const page = (props: any) => load(renderToStaticMarkup(<RentalMarketSection {...base} {...props} />));

test("rent rows keep sizes found in either area and give five bedrooms no HUD figure", () => {
  const rows = rentRows({ byBedroom: [{ bedrooms: 5, medianRent: 5000 }] }, { byBedroom: [{ bedrooms: 2, medianRent: 2200 }] }, fmr);
  assert.deepEqual(rows.map((r) => r.bedrooms), [2, 5]);
  assert.equal(rows[0].vsHud, 10);
  assert.equal(rows[1].hud, null);
  assert.equal(hudRent(fmr, 5), null);
  assert.equal(middleOf([10, 30, 20, 40]), 25);
});

test("a listed building or precinct decides, and an unanswered list is never a clear result", () => {
  assert.equal(shortTermAnswer({ building: check("yes"), precinct: check("unknown") }).big, "Not allowed");
  assert.equal(shortTermAnswer({ building: check("no"), precinct: check("yes") }).big, "No new ones");
  assert.equal(shortTermAnswer({ building: check("no"), precinct: check("unknown") }).big, "Not verified");
  assert.equal(shortTermAnswer(null).big, "Not verified");
  assert.equal(shortTermAnswer({ building: check("no"), precinct: check("no") }).big, "Not barred");
});

test("the rental section says when HUD's newer rents are missing and hides commercial leases for homes", () => {
  const $ = page({ rules: { building: check("no"), precinct: check("no") } });
  assert.match($(".kyp-src").text(), /FY2027 rents took effect October 1, 2026/);
  assert.equal($("[data-testid=rental-commercial]").length, 0);
  assert.doesNotMatch($.text(), /occupancy|luxury|dated/i);
  assert.equal(page({ showCommercial: true, commercial: { count: 0, listings: [] } })("[data-testid=rental-commercial]").length, 1);
});

test("the ADU answer separates no from not checked", () => {
  assert.equal(aduAnswer(facts).answer, "Yes");
  assert.equal(aduAnswer({ zoning: "RS-3", aduCheck: { status: "no" } } as any).answer, "No");
  assert.equal(aduAnswer({ zoning: "RS-3", aduCheck: { status: "unknown" } } as any).answer, "Could not be checked");
  assert.equal(aduAnswer({ zoning: "PD 1043" } as any).answer, "Set by the planned development");
  assert.equal(aduAnswer({ zoning: "M1-1" } as any).answer, "No");
});

test("no building size on record is said plainly, with no unused floor area", () => {
  const show = (f: any, subject: any) => load(renderToStaticMarkup(<DevelopmentPotentialSection facts={f} homesOnRecord={null}
    potential={developmentPotential({ subject, maxFar: 1.2, lotAreaPerHome: 1000 })} />));
  const $ = show(facts, { landSf: 3000, propertyClass: "5-17" });
  assert.match($("[data-testid=development-potential-blocks]").text(), /Building size not on record/);
  assert.equal($(".kyp-farbar").length, 0);
  assert.match(show({ ...facts, zoning: "M1-1" }, { landSf: 3000 })("[data-testid=development-potential-blocks]").text(), /not an allowed use in M1-1/);
});

test("the commercial median is the middle asking rent, not a rounded one", () => {
  const listings = [23, 23.02, 40].map((pricePerSqFtYear) => ({ pricePerSqFtYear }));
  const $ = page({ showCommercial: true, commercial: { count: 3, listings } });
  assert.match($("[data-testid=rental-commercial] .kyp-block").first().text(), /\$23\.02/);
});

test("RentCast not answering never reads as no listings", () => {
  assert.equal(rentGap(null, null), null);
  assert.match(rentGap(undefined, undefined)!, /did not answer/);
  assert.match(rentGap({}, undefined)!, /0\.75 mi/);
  assert.match(page({ zip: undefined, nearby: undefined })("[data-testid=rental-asking-rents]").text(), /did not answer/);
  assert.match(page({})("[data-testid=rental-asking-rents]").text(), /no current rental listings/);
});

test("Airbnb income is labeled an estimate and is left out where short-term rental is barred", () => {
  const home = { label: "Entire home", count: 20, priced: 20, medianListedPrice: 200, reviewed: 12, medianNights: 146, medianIncome: 30000 };
  const airbnb = { neighbourhood: "North Center", dataDate: "2026-09-19", checkedAt: "2026-12-25T12:00:00Z", entireHome: { ...home, bedroomBreakdown: [{ ...home, label: "2 bedrooms" }] } };
  const open = page({ airbnb, rules: { building: check("no"), precinct: check("no") } });
  assert.match(open("[data-testid=airbnb-estimates]").text(), /\$30,000\/yrEstimated income.*40%Estimated occupancy.*146 nights/);
  assert.match(open(".kyp-src").text(), /newest release as of Dec 25, 2026/);
  for (const rules of [{ building: check("yes"), precinct: check("no") }, { building: check("no"), precinct: check("yes") }]) {
    const $ = page({ airbnb, rules });
    assert.doesNotMatch($.text(), /30,000/);
    assert.match($.text(), /\$200\/night/);
  }
});

test("lot conditions compare known sizes only, and an empty lot has no homes to count", () => {
  const small = developmentPotential({ subject: { landSf: 2400, buildingSf: 4000, propertyClass: "211" }, maxFar: 1.2, lotAreaPerHome: 2500 });
  assert.deepEqual(lotConditions(small, 2, true).map((r) => r.answer), ["Yes", "Yes", "Yes"]);
  const unknown = developmentPotential({ subject: { propertyClass: "211" }, maxFar: 1.2, lotAreaPerHome: 2500 });
  assert.deepEqual(lotConditions(unknown, 2, true).map((r) => r.answer), ["Not on record", "Not on record", "Not on record"]);
  const vacant = developmentPotential({ subject: { landSf: 612, propertyClass: "100" }, maxFar: 1.2, lotAreaPerHome: 1000 });
  assert.deepEqual(lotConditions(vacant, 2, true).map((r) => r.answer), ["Yes", "No building"]);
});
