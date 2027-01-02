import assert from "node:assert/strict";
import test from "node:test";
import { load } from "cheerio";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { buildingComps, hudRent, lastByUnit, RentalAdBlock, RentalMarketSection, rentGap, rentRows, shortTermAnswer } from "./RentalMarketSection";
import { daysListed, middleOf } from "@shared/leaseMarket";
import { aduFor } from "@shared/lotRules";
import { DevelopmentPotentialSection, lotConditions, RecordedLimits } from "./DevelopmentPotentialSection";
import { developmentPotential } from "@/lib/developmentPotential";

(globalThis as any).React = React;
const facts = { zoning: "RT-4", zipCode: "60618", communityArea: "North Center", aduZone: "Zoning-Eligible", aduCheck: { status: "yes" } } as any;
const fmr = { zipCode: "60618", fiscalYear: 2026, currentFiscalYear: 2027, rents: { efficiency: 1, oneBed: 2, twoBed: 2000, threeBed: 4, fourBed: 5 } };
const check = (status: string, extra = {}) => ({ status, source: "City", sourceUrl: "https://data.cityofchicago.org/d/x", ...extra }) as any;
const base = { facts, history: { items: [] }, zip: null, nearby: null, fmr, airbnb: null, showCommercial: false, commercial: null } as any;
const page = (props: any, flags: any[] = []) => {
  const client = new QueryClient();
  client.setQueryData(["/api/rule-flags"], flags);
  return load(renderToStaticMarkup(<QueryClientProvider client={client}><RentalMarketSection {...base} {...props} /></QueryClientProvider>));
};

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
  assert.equal(shortTermAnswer({ building: check("no"), precinct: check("no") }).big, "Limits apply");
});

test("the short-term rules say who can list each kind of building, with the City's page linked", () => {
  const $ = page({ rules: { building: check("no"), precinct: check("no") } });
  assert.equal($("[data-testid=short-term-hosts] tbody tr").length, 3);
  assert.match($("[data-testid=short-term-hosts] tbody tr").first().text(), /Only by someone who lives there/);
  assert.equal($(".kyp-src a[href*='sharedhousingregistrationcommoneligibilitycriteria']").length, 1);
  // The reader is told when the City makes an exception, not only that it can.
  assert.equal($("[data-testid=short-term-exceptions] tbody tr").length, 3);
  assert.match($("[data-testid=short-term-exceptions]").text(), /extraordinary burden/);
  assert.doesNotMatch($.text(), /can grant exceptions/);
});

test("the rental section says when HUD's newer rents are missing and hides commercial leases for homes", () => {
  const $ = page({ rules: { building: check("no"), precinct: check("no") } });
  assert.match($(".kyp-src").text(), /FY2027 rents took effect October 1, 2026/);
  assert.equal($("[data-testid=rental-commercial]").length, 0);
  assert.doesNotMatch($.text(), /occupancy|luxury|dated/i);
  assert.equal(page({ showCommercial: true, commercial: null })("[data-testid=rental-commercial]").length, 1);
});

test("the ADU answer separates no from not checked", () => {
  assert.equal(aduFor(facts).answer, "Yes");
  assert.equal(aduFor({ zoning: "RS-3", aduCheck: { status: "no" } } as any).answer, "No");
  assert.equal(aduFor({ zoning: "RS-3", aduCheck: { status: "unknown" } } as any).answer, "Could not be checked");
  assert.equal(aduFor({ zoning: "PD 1043" } as any).answer, "Set by the planned development");
  assert.equal(aduFor({ zoning: "M1-1" } as any).answer, "No");
});

test("no building size on record is said plainly, with no unused floor area", () => {
  const show = (f: any, subject: any) => load(renderToStaticMarkup(<DevelopmentPotentialSection facts={f} homesOnRecord={null}
    potential={developmentPotential({ subject, maxFar: 1.2, lotAreaPerHome: 1000 })} />));
  const $ = show(facts, { landSf: 3000, propertyClass: "5-17" });
  assert.match($("[data-testid=development-potential-blocks]").text(), /Building size not on record/);
  assert.equal($(".kyp-farbar").length, 0);
  assert.match(show({ ...facts, zoning: "M1-1" }, { landSf: 3000 })("[data-testid=development-potential-blocks]").text(), /not an allowed use in M1-1/);
});

const lease = (id: number, over: any = {}) => ({ id: String(id), address: `${id} W Division St`, zip: "60622", url: `https://www.loopnet.com/Listing/${id}/`, use: "Retail", rent: { low: 23, high: 23 }, rentText: null, size: { low: 1000, high: 1000 }, spaces: [], onMarket: "2026-12-10", distanceMiles: id / 100, sameStreet: false, here: false, ...over });
const market = (over: any = {}) => ({ version: 2, listings: [], radiusMiles: 0.75, unplaced: 0, zips: ["60622"], pendingZips: [], missingZips: [], notReturned: 0, fetchedAt: "2026-12-26T12:00:00Z", isStale: false, status: "complete", ...over });
const leases = (commercial: any) => page({ showCommercial: true, commercial })("[data-testid=rental-commercial]");

test("the existing building sits beside what zoning allows, with the height's limits said", () => {
  const show = (over: object = {}) => load(renderToStaticMarkup(<DevelopmentPotentialSection facts={{ ...facts, zoning: "RS-3" } as any} homesOnRecord={1} maxHeight="30 feet" stories={2}
    potential={developmentPotential({ subject: { landSf: 4000, buildingSf: 1400 }, maxFar: 0.9, lotAreaPerHome: 2500 })}
    layout={{ checking: false, found: { status: "measured", lotWidth: 32, lotDepth: 125, mapSqft: 4000, building: { width: 25, depth: 45, footprint: 1000, height: 33 }, front: 20, behind: 60, sides: [], over: 0, rear: [], past: 0, pastEnd: null, since: [], countySqft: 4000 } as any }} {...over} />));
  const row = ($: any, name: string) => $("[data-testid=development-floor-table] tr").toArray().map((r: any) => $(r).find("td").toArray().map((c: any) => $(c).clone().children(".why").remove().end().text())).find((r: string[]) => r[0] === name);
  const $ = show();
  assert.deepEqual(row($, "Floor area"), ["Floor area", "1,400 sf", "3,600 sf"]);
  assert.deepEqual(row($, "FAR"), ["FAR", "0.35", "0.90"]);
  assert.deepEqual(row($, "Height"), ["Height", "About 33 ft at the highest point", "30 feet"]);
  assert.deepEqual(row($, "Stories"), ["Stories", "2", "Limited by height"]);
  assert.deepEqual(row($, "Homes"), ["Homes", "1", "1"]);
  assert.match($("[data-testid=development-height]").text(), /chimneys included.*middle of a sloped roof/);
  const blank = show({ layout: undefined, stories: null, maxHeight: null });
  assert.deepEqual(row(blank, "Height"), ["Height", "Not on record", "Not on record"]);
  assert.equal(row(show({ isCondo: true }), "Height"), undefined);
});

test("commercial leases show five, print all, link to LoopNet and keep unpriced spaces", () => {
  const box = leases(market({ listings: [lease(1, { rent: null, rentText: "Price Upon Request" }), lease(2, { rent: { low: 20, high: 26 } }), lease(3, { rent: { low: 23.02, high: 23.02 } }), lease(4, { rent: { low: 40, high: 40 } }), lease(5), lease(6)] }));
  assert.match(box.find(".kyp-block").first().text(), /\$23\/sf\/yr.*From 5 of 6/);
  assert.equal(box.find("tbody tr").length, 6);
  assert.equal(box.find("tbody tr.hidden").length, 1);
  assert.match(box.text(), /Price not listed/);
  assert.match(box.text(), /\$20 to \$26\/sf\/yr/);
  assert.match(box.text(), /16 dayssince Dec 10, 2026/);
  assert.match(box.text(), /Show all 6 listings/);
  assert.match(box.find("tbody tr").first().find("a").map((_: number, a: any) => a.attribs.href).get().join(" "), /google\.com\/maps.*loopnet\.com\/Listing\/1\//);
  assert.equal(daysListed("2027-01-01", "2026-12-26T12:00:00Z"), null);
});

test("none for lease, not checked and still loading are three different messages", () => {
  assert.match(leases(market()).text(), /No space for lease on LoopNet within 0\.75 mi/);
  assert.match(leases(market({ zips: [], missingZips: ["60622"], fetchedAt: null })).text(), /could not be checked/);
  assert.match(leases(market({ zips: [], pendingZips: ["60622"], fetchedAt: null, status: "pending" })).text(), /loading/);
  assert.match(leases(market({ missingZips: ["60642"] })).text(), /60642 also comes within 0\.75 mi and could not be checked/);
  assert.match(leases({ count: 3, listings: [{ address: "far away" }] }).text(), /could not be checked/);
  assert.doesNotMatch(leases(market({ pendingZips: ["60622"], status: "pending" })).text(), /Still checking/);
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

test("where the host has to live there, the lead Airbnb figures are for a room", () => {
  const home = { label: "Entire home", count: 20, priced: 20, medianListedPrice: 200, reviewed: 12, medianNights: 146, medianIncome: 30000 };
  const airbnb = { neighbourhood: "North Center", dataDate: "2026-09-19", entireHome: home, privateRoom: { ...home, label: "Private room", count: 9, medianIncome: 14000, medianNights: 73 } };
  const rules = { building: check("no"), precinct: check("no") };
  assert.match(page({ airbnb, rules, hostLivesIn: true })("[data-testid=airbnb-estimates]").text(), /\$14,000\/yrEstimated income, private room.*20%.*Rooms in the estimateOf 9/);
  assert.match(page({ airbnb, rules })("[data-testid=airbnb-estimates]").text(), /\$30,000\/yrEstimated income, entire home/);
  assert.equal(page({ airbnb: { ...airbnb, privateRoom: null }, rules, hostLivesIn: true })("[data-testid=airbnb-estimates]").length, 0);
  assert.match(page({})("[data-testid=short-term-options]").text(), /245 days.*front home while you live in the coach houseNo/);
  const why = (hostLivesIn: any) => page({ rules, hostLivesIn })("[data-testid=short-term-rules] tbody tr").first().text();
  assert.match(why(true), /citywideYes$/);
  assert.match(why(false), /citywideNo$/);
  assert.match(why(null), /Depends on how many homes/);
});

test("lot conditions compare known sizes only, and an empty lot has no homes to count", () => {
  const small = developmentPotential({ subject: { landSf: 2400, buildingSf: 4000, propertyClass: "211" }, maxFar: 1.2, lotAreaPerHome: 2500 });
  assert.deepEqual(lotConditions(small, 2, true).map((r) => r.answer), ["Yes", "Yes", "Yes"]);
  const unknown = developmentPotential({ subject: { propertyClass: "211" }, maxFar: 1.2, lotAreaPerHome: 2500 });
  assert.deepEqual(lotConditions(unknown, 2, true).map((r) => r.answer), ["Not on record", "Not on record", "Not on record"]);
  const vacant = developmentPotential({ subject: { landSf: 612, propertyClass: "100" }, maxFar: 1.2, lotAreaPerHome: 1000 });
  assert.deepEqual(lotConditions(vacant, 2, true).map((r) => r.answer), ["Yes", "No building"]);
});

test("each unit shows its last listed rent, and older listings stay one click away", () => {
  const row = (unit: string | null, price: number, listedDate: string | null, matchScope = "building") => ({ unit, price, listedDate, matchScope, status: "Inactive" });
  const items = [row("1", 2975, "2024-09-06"), row("10", 1900, "2023-01-01"), row("2", 2400, "2022-05-01"), row("1", 2750, "2022-05-01"), row(null, 2000, null)];
  assert.deepEqual(lastByUnit(items).map((i) => [i.unit, i.price]), [["1", 2975], ["2", 2400], ["10", 1900], [null, 2000]]);
  const $ = page({ history: { items } });
  assert.match($("[data-testid=latest-location-rental-card]").text(), /\$1,900 to \$2,975\/moLast listed rents here3 units/);
  assert.equal($("[data-testid=property-rent-history-table] tbody tr").length, 4);
  assert.match($("[data-testid=property-rent-history-table]").text(), /Unit not given/);
  assert.match($("details").text(), /Earlier listings \(1\).*\$2,750/);
  const one = page({ history: { unitRequested: "1", items: [row("1", 2975, "2024-09-06", "unit"), row("2", 2400, "2025-05-01")] } });
  assert.match(one("[data-testid=latest-location-rental-card]").text(), /\$2,975\/moLast listed rent hereUnit 1 · Sep 2024/);
  assert.equal(one("details").length, 0);
});

test("apartments and houses are two tables, and a house leads with the rent for its own size", () => {
  const nearby = { radiusMiles: 0.75, listings: [2000, 2200, 2400].map((price) => ({ price, bedrooms: 2, squareFeet: 900, propertyType: "Apartment" })) };
  const houses = { kind: "houses", fetchedAt: Date.now(), byBedroom: [{ bedrooms: 3, medianRent: 3900, medianSqft: 1500, totalListings: 6, radiusMiles: 1.5, pastYear: true }] };
  const $ = page({ nearby, houses, showHouses: true, house: { beds: 3 }, zip: { byBedroom: [{ bedrooms: 3, medianRent: 2700, totalListings: 90 }] } });
  assert.match($("[data-testid=rental-asking-rents]").text(), /Apartment rents nearby.*\$2,200.*3 listings/);
  assert.doesNotMatch($("[data-testid=rental-asking-rents]").text(), /2,700/);
  assert.match($("[data-testid=house-rents-table]").text(), /3 bedrooms\$3,9006 houses within 1\.5 mi, past year1,500 sf/);
  assert.match($("[data-testid=rental-market-blocks]").text(), /\$3,900\/moMedian asking rent, 3-bedroom house/);
  assert.match(page({ nearby, showHouses: true, houses: undefined })("[data-testid=rental-house-rents]").text(), /could not be checked/);
  assert.equal(page({ nearby })("[data-testid=rental-house-rents]").length, 0);
  assert.match(page({ zip: { byBedroom: [{ bedrooms: 2, medianRent: 2300, totalListings: 90 }] } })("[data-testid=rental-asking-rents]").text(), /all home types/);
});

test("the listings behind a rent are named, with their neighborhood and distance", () => {
  const listings = [{ address: "10 N Sample St, Chicago, IL 60601", price: 3900, bedrooms: 3, bathrooms: 1.5, squareFeet: 1500, distanceMiles: 0.4, neighborhood: "West Town", active: false, listedDate: "2026-05-02T00:00:00.000Z" }];
  const houses = { kind: "houses", fetchedAt: Date.now(), byBedroom: [{ bedrooms: 3, medianRent: 3900, medianSqft: 1500, totalListings: 4, radiusMiles: 1.5, pastYear: true, neighborhood: "West Town", listings }] };
  const $ = page({ houses, showHouses: true, house: { beds: 3 } });
  assert.match($("[data-testid=house-rents-table]").text(), /4 houses in West Town, past year/);
  assert.match($("[data-testid=rent-listings-house-3]").text(), /10 N Sample StWest Town, 0\.4 miFind the listing ↗\$3,900Past listing, listed May 20261\.5 ba1,500 sf/);
  assert.equal($("[data-testid=rent-listings-house-3]").attr("data-print-open"), "true");
});

test("a one-bath house is compared with one-bath houses, and two listings are never a rent", () => {
  const listings = [2500, 2600, 2700].map((price) => ({ price, bedrooms: 3, bathrooms: 1, squareFeet: 1400 })).concat([4000, 4100, 4200].map((price) => ({ price, bedrooms: 3, bathrooms: 2, squareFeet: 1800 })));
  const few = [{ bedrooms: 5, listings: [{ address: "12 N Sample St, Chicago, IL 60601", price: 6000, bedrooms: 5, bathrooms: 3, squareFeet: null }] }];
  const houses = { kind: "houses", fetchedAt: Date.now(), tooFew: few, byBedroom: [{ bedrooms: 3, medianRent: 3350, medianSqft: 1600, totalListings: 6, neighborhood: "West Town", listings }] };
  const $ = page({ houses, showHouses: true, house: { beds: 3, baths: 1 } });
  assert.match($("body").text(), /\$2,600\/moMedian asking rent, 3-bedroom, 1-bath house3 houses in West Town/);
  assert.match($("[data-testid=rent-house-3-2ba]").text(), /2 or 2\.5 baths\$4,1003 houses1,800 sf/);
  assert.match($("body").text(), /5 bedroomsToo few to say1 house found/);
  assert.doesNotMatch($("body").text(), /They usually have/);
  const larger = { ...houses, byBedroom: [{ ...houses.byBedroom[0], listings: listings.slice(2) }] };
  assert.match(page({ houses: larger, showHouses: true, house: { beds: 3, baths: 1 } })("body").text(), /They usually have 2 baths\. This one has 1 full bath on record\./);
});

test("the rental ads show each site's rent, their words, and what they leave out", () => {
  const ads = { status: "ready" as const, checkedAt: "2026-12-29T12:00:00Z", ads: [{ site: "Zillow" as const, url: "https://www.zillow.com/x", unit: null, rent: 2500, listed: "2026-10-01", removed: "2026-11-01", unclear: [],
    facts: [{ topic: "pets" as const, quote: "Cats OK, no dogs" }], history: [{ date: "2026-11-01", event: "removed" as const, price: 2500 }, { date: "2026-10-01", event: "listed" as const, price: 2500 }] }] };
  const block = (more: object) => renderToStaticMarkup(React.createElement(RentalAdBlock, { ads: { ...ads, ...more } })), shown = load(block({})), text = shown.text();
  assert.match(text, /Last asking \$2,500\/moListed Oct 1, 2026, ad removed Nov 1, 2026/);
  assert.match(text, /ParkingNot mentioned, so ask/);
  assert.match(text, /Cats OK, no dogs/);
  assert.equal(shown("a[href*='zillow']").length, 1);
  assert.equal(shown("[data-testid=rental-ad-history] tbody tr").length, 2);
  assert.doesNotMatch(text, /security deposit/i);
  assert.match(block({ ads: [{ ...ads.ads[0], facts: [{ topic: "fees" as const, quote: "$350 move in fee" }] }] }), /security deposit gets returned/);
  assert.match(block({ ads: [] }), /may still be for rent somewhere else/);
  assert.equal(block({ status: "off" }), "");
  const history = { fetchedAt: Date.parse("2026-12-29"), items: [{ unit: null, status: "Inactive", price: 2500, listedDate: "2026-10-01", removedDate: "2026-11-01", matchScope: "building" }] };
  const row = (more: object) => page({ history, ...more })("[data-testid=property-rent-history-table] tbody").text();
  assert.match(row({ ads }), /Same on Zillow.*Likely rented/);
  assert.match(row({ sales: ["2026-11-10"] }), /Off market/);
});

test("other units in the building lead the comps, the same size first, and old rents stay out", () => {
  const item = (unit: string | null, bedrooms: number, listedDate: string, matchScope = "building") => ({ unit, bedrooms, listedDate, matchScope, price: 2000, status: "Inactive", formattedAddress: `12 N Sample St, Unit ${unit}, Chicago, IL 60601` });
  const items = [item("2", 2, "2026-06-01", "unit"), item("1", 3, "2026-09-01"), item("3", 2, "2026-01-01"), item("4", 2, "2022-01-01"), item(null, 2, "2026-01-01")];
  assert.deepEqual(buildingComps(items, Date.parse("2026-12-29")).map((i) => i.unit), ["3", "1"]);
  const $ = page({ history: { fetchedAt: Date.parse("2026-12-29"), unitRequested: "2", items } });
  assert.equal($("[data-testid=building-rent-comps] tbody tr").length, 2);
  assert.equal(page({ history: { fetchedAt: Date.now(), items: [] } })("[data-testid=building-rent-comps]").length, 0);
});

test("recorded easements are listed, and an empty or failed list never says there is none", () => {
  const url = "https://crs.cookcountyclerkil.gov/Search/ResultByPin?id1=00000000000000";
  const show = (props: any) => load(renderToStaticMarkup(<RecordedLimits url={url} found={[]} {...props} />));
  const listed = show({ status: "done", found: [{ documentNumber: "111", type: "Grant of Easement", recordedDate: "01/02/2015", ended: false }] });
  assert.match(listed("[data-testid=recorded-table]").text(), /Grant of Easement.*01\/02\/2015.*111/);
  assert.equal(listed("td a").attr("href"), url);
  assert.match(show({ status: "done" }).text(), /None listed by name under this PIN.*neighbor's PIN/);
  assert.match(show({ status: "unknown" }).text(), /does not mean there is no easement/);
  assert.match(show({ status: "checking" }).text(), /are loading/);
});

test("every lease rule speaks to tenant and landlord, links its source, and the owner exception fits the building", () => {
  const $ = page({ buildingHomes: 3 });
  const rows = $("[data-testid=lease-rules] tbody tr");
  assert.equal(rows.length, 8);
  rows.each((_: number, row: any) => { assert.match($(row).text(), /Tenant:.*Landlord:/); assert.match($(row).find("a").attr("href")!, /^https:/); });
  assert.match($("[data-testid=lease-rules-exception]").text(), /six or fewer homes/);
  assert.equal(page({ buildingHomes: 12 })("[data-testid=lease-rules-exception]").length, 0);
  assert.equal(page({ buildingHomes: null })("[data-testid=lease-rules-exception]").length, 1);
  assert.match($("[data-testid=short-term-tax]").text(), /another 2%/);
  assert.equal(page({ facts: { ...facts, city: "philadelphia" } })("[data-testid=rental-rules]").length, 0);
});

test("a proposal that passes leaves the not-yet-law list and shows as a changed rule", () => {
  assert.equal(page({})("[data-testid=lease-proposals] tbody tr").length, 2);
  const $ = page({}, [{ rule: "rent-city", name: "City rules", record: "SO2026-0026554", passed: "2027-01-20", url: "https://chicityclerkelms.chicago.gov/" }]);
  assert.equal($("[data-testid=lease-proposals] tbody tr").length, 1);
  assert.match($("[data-testid=rental-rules] [data-testid=rule-notice]").text(), /may have changed.*SO2026-0026554/);
});
