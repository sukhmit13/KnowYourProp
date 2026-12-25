import test from "node:test";
import assert from "node:assert/strict";
import { addressFromListingLink, addressFromListingPage, detailsFromListingPage, formatListingAddress, resolveListingLink } from "./listingLink";
import { isOutsideChicago, savedLookupIsOutsideChicago } from "./chicagoGate";
import { sameHouse } from "../client/src/lib/listingLink";

const read = (link: string) => { const a = addressFromListingLink(new URL(link)); return a && formatListingAddress(a); };
const blocked = (async () => new Response("", { status: 403 })) as typeof fetch;
const down = (async () => { throw new Error("connection reset"); }) as typeof fetch;
const page = (html: string) => (async () => new Response(html)) as typeof fetch;
const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
const census = (...matches: Array<[string, string]>) => (async (input: any) => String(input).includes("census.gov")
  ? Response.json({ result: { addressMatches: matches.map(([matchedAddress, zip]) => ({ matchedAddress, addressComponents: { city: "CHICAGO", zip } })) } })
  : new Response("", { status: 403 })) as typeof fetch;

test("Chicago links from every supported site keep their own address", () => {
  const cases: Array<[string, string]> = [
    ["https://www.zillow.com/homedetails/2418-N-Milwaukee-Ave-Chicago-IL-60647/1_zpid/", "2418 N Milwaukee Ave, Chicago, IL 60647"],
    ["https://www.zillow.com/homedetails/3300-W-Logan-Blvd-UNIT-2n-Chicago-IL-60647/1_zpid/", "3300 W Logan Blvd Unit 2N, Chicago, IL 60647"],
    ["https://www.zillow.com/homedetails/4600-N-Broadway-Chicago-IL-60640/1_zpid/", "4600 N Broadway, Chicago, IL 60640"],
    ["https://www.zillow.com/homedetails/2300-N-Lincoln-Park-West-Chicago-IL-60614/1_zpid/", "2300 N Lincoln Park West, Chicago, IL 60614"],
    ["https://www.zillow.com/homedetails/100-N-La-Salle-St-Chicago-IL-60602/1_zpid/", "100 N La Salle St, Chicago, IL 60602"],
    ["https://www.redfin.com/IL/Chicago/3212-W-Armitage-Ave-60647/home/147294862", "3212 W Armitage Ave, Chicago, IL 60647"],
    ["https://www.redfin.com/IL/Chicago/520-N-Oakley-Blvd-60612/unit-3N/home/1", "520 N Oakley Blvd Unit 3N, Chicago, IL 60612"],
    ["https://www.loopnet.com/Listing/2418-N-Milwaukee-Ave-Chicago-IL/33458855/", "2418 N Milwaukee Ave, Chicago, IL"],
    ["https://www.loopnet.com/Listing/2821-2823-N-Milwaukee-Ave-Chicago-IL/1/", "2821 N Milwaukee Ave, Chicago, IL"],
    ["https://www.crexi.com/property-records/2252-MILWAUKEE-CHICAGO-IL-60647/27e6", "2252 Milwaukee, Chicago, IL 60647"],
    ["https://www.realtor.com/realestateandhomes-detail/2418-N-Milwaukee-Ave_Chicago_IL_60647_M12345-67890", "2418 N Milwaukee Ave, Chicago, IL 60647"],
    ["https://www.compass.com/homedetails/2418-N-Milwaukee-Ave-Chicago-IL-60647/ABC_pid/", "2418 N Milwaukee Ave, Chicago, IL 60647"],
    ["https://www.trulia.com/p/il/chicago/2418-n-milwaukee-ave-chicago-il-60647--2077", "2418 N Milwaukee Ave, Chicago, IL 60647"],
    ["https://www.coldwellbanker.com/il/chicago/2418-n-milwaukee-ave/lid-P1", "2418 N Milwaukee Ave, Chicago, IL"],
  ];
  for (const [link, expected] of cases) assert.equal(read(link), expected);
});

test("a suburb is never relabeled as Chicago", () => {
  const cases: Array<[string, string]> = [
    ["https://www.redfin.com/IL/Evanston/800-Main-St-60202/home/1", "800 Main St, Evanston, IL 60202"],
    ["https://www.loopnet.com/Listing/800-Main-St-Evanston-IL/3/", "800 Main St, Evanston, IL"],
    ["https://www.zillow.com/homedetails/1400-Chicago-Rd-Chicago-Heights-IL-60411/1_zpid/", "1400 Chicago Rd, Chicago Heights, IL 60411"],
    ["https://www.zillow.com/homedetails/200-Main-St-West-Chicago-IL-60185/1_zpid/", "200 Main St, West Chicago, IL 60185"],
    ["https://www.loopnet.com/Listing/200-Main-St-West-Chicago-IL/3/", "200 Main St, West Chicago, IL"],
    ["https://www.zillow.com/homedetails/800-Chicago-Ave-Evanston-IL-60202/1_zpid/", "800 Chicago Ave, Evanston, IL 60202"],
  ];
  for (const [link, expected] of cases) assert.equal(read(link), expected);
});

test("another state is refused without opening the page", async () => {
  const never = (async () => { throw new Error("should not be called"); }) as typeof fetch;
  assert.deepEqual(await resolveListingLink(new URL("https://www.zillow.com/homedetails/5-Main-St-Gary-IN-46402/1_zpid/"), never), { kind: "outside" });
});

test("the address in the link is used when the site refuses or does not answer", async () => {
  const link = new URL("https://www.zillow.com/homedetails/4600-N-Broadway-Chicago-IL-60640/1_zpid/");
  for (const failing of [blocked, down]) {
    assert.deepEqual(await resolveListingLink(link, failing), { kind: "found", address: "4600 N Broadway, Chicago, IL 60640", fromLink: true });
  }
});

test("a missing direction is filled in only when the ZIP code agrees", async () => {
  const milwaukee = new URL("https://www.crexi.com/property-records/2252-MILWAUKEE-CHICAGO-IL-60647/27e6");
  const found = await resolveListingLink(milwaukee, census(["2252 N MILWAUKEE AVE, CHICAGO, IL, 60647", "60647"]));
  assert.equal(found.kind === "found" && found.address, "2252 N MILWAUKEE AVE, Chicago, IL 60647");
  // Census really answers 1600 Western in 60622 with 1600 S Western in 60608.
  const western = new URL("https://www.crexi.com/property-records/1600-WESTERN-CHICAGO-IL-60622/1");
  assert.equal((await resolveListingLink(western, census(["1600 S WESTERN AVE, CHICAGO, IL, 60608", "60608"]))).kind, "confirm");
  const both = census(["10 N STATE ST, CHICAGO, IL, 60602", "60602"], ["10 S STATE ST, CHICAGO, IL, 60602", "60602"]);
  assert.equal((await resolveListingLink(new URL("https://www.crexi.com/property-records/10-STATE-CHICAGO-IL-60602/1"), both)).kind, "confirm");
  assert.equal((await resolveListingLink(milwaukee, down)).kind, "confirm");
});

test("a link with no city asks the user, unless the page names it", async () => {
  const link = new URL("https://www.crexi.com/properties/2080151/illinois-2252-n-milwaukee-avenue");
  const asked = await resolveListingLink(link, blocked);
  assert.equal(asked.kind === "confirm" && asked.suggestion, "2252 N Milwaukee Avenue, Chicago, IL");
  const named = await resolveListingLink(link, page(ld({ "@type": "Place", address: { streetAddress: "2252 N Milwaukee Ave", addressLocality: "Libertyville", addressRegion: "IL", postalCode: "60048" } })));
  assert.equal(named.kind === "found" && named.address, "2252 N Milwaukee Ave, Libertyville, IL 60048");
});

const home = { "@type": "SingleFamilyResidence", address: { streetAddress: "2418 N Milwaukee Ave", addressLocality: "Chicago", addressRegion: "IL", postalCode: "60647" }, floorSize: { "@type": "QuantitativeValue", value: "3,200", unitCode: "FTK" } };
const similar = { "@type": "SingleFamilyResidence", address: { streetAddress: "9 W Oak St", addressLocality: "Chicago", addressRegion: "IL" }, floorSize: { value: 9000, unitCode: "FTK" } };
const target = addressFromListingLink(new URL("https://www.zillow.com/homedetails/2418-N-Milwaukee-Ave-Chicago-IL-60647/1_zpid/"))!;

test("sizes come only from this property's own labeled details", () => {
  assert.deepEqual(detailsFromListingPage(ld([similar, home]) + "<p>Lot size 99,999 sq ft, 12 stories</p>", target), { buildingSqFt: 3200 });
  assert.deepEqual(detailsFromListingPage(ld(similar), target), {});
  assert.deepEqual(detailsFromListingPage(ld({ ...home, floorSize: { value: 3200 } }), target), {});
  assert.deepEqual(detailsFromListingPage(ld({ ...home, floorSize: "1,200 - 2,400 sq ft" }), target), {});
  assert.deepEqual(detailsFromListingPage(ld([home, { ...home, floorSize: "4,000 sq ft" }]), target), {});
  assert.deepEqual(detailsFromListingPage(ld(home), { ...target, street: "2418 N Milwaukee Ave Unit 2" }), {});
});

test("the agent's office and other listings are never taken as the property", () => {
  const office = { "@type": "RealEstateAgent", address: { streetAddress: "1 E Wacker Dr", addressLocality: "Chicago", addressRegion: "IL" } };
  assert.equal(addressFromListingPage(ld(office)), null);
  assert.equal(addressFromListingPage(ld([home, similar])), null);
  assert.equal(addressFromListingPage(ld({ "@graph": [office, { "@type": "Product", offers: { itemOffered: home, seller: office } }] }))?.street, "2418 N Milwaukee Ave");
  assert.equal(addressFromListingPage("<title>Access denied</title>"), null);
});

test("the Chicago check turns away suburbs and keeps boundary streets", () => {
  assert.equal(isOutsideChicago("Unknown Community Area", "800 MAIN ST, EVANSTON, IL, 60202"), true);
  assert.equal(isOutsideChicago("Unknown Community Area", "1400 CHICAGO RD, CHICAGO HEIGHTS, IL, 60411"), true);
  assert.equal(isOutsideChicago("Unknown Community Area", "800 MAIN ST, WEST CHICAGO, IL, 60185"), true);
  assert.equal(isOutsideChicago("Unknown Community Area", "7600 N WESTERN AVE, CHICAGO, IL, 60645"), false);
  assert.equal(isOutsideChicago("Logan Square", "2418 N MILWAUKEE AVE, CHICAGO, IL, 60647"), false);
  assert.equal(savedLookupIsOutsideChicago("Unknown Community Area", "800 main st, evanston, il, 60202"), true);
  assert.equal(savedLookupIsOutsideChicago("Unknown Community Area", "7600 n western ave"), false);
  assert.equal(savedLookupIsOutsideChicago(null, "2418 n milwaukee ave, chicago, il, 60647"), false);
});

test("a match on the other side of town is refused", () => {
  assert.equal(sameHouse("1600 N Western Ave, Chicago", "1600 S WESTERN AVE, CHICAGO, IL"), false);
  assert.equal(sameHouse("4600 N Broadway, Chicago", "4600 N BROADWAY ST, CHICAGO, IL"), true);
  assert.equal(sameHouse("4600 N Broadway, Chicago", "North Broadway, Chicago, IL"), false);
});
