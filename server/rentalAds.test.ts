import test from "node:test";
import assert from "node:assert/strict";
import { adWords, findRentalAds, realtorAd, rentalAdsFor, zillowAd, type Store } from "./rentalAds";
import { adParking, checkText, depositInMonths, monthlyCost, newerAd, moveInCost, priceCheck, rentalState, said } from "../shared/rentalAds";

const at = "1234 N Sample Ave Unit 2, Chicago, IL 60647", now = Date.parse("2026-12-29");
const zillow = (more: any = {}) => ({
  page_type: "property", original_url: "https://www.zillow.com/homedetails/1_zpid/", address: { streetAddress: "1234 N Sample Ave APT 2", city: "Chicago", state: "IL", zipcode: "60647" },
  home_status: "OTHER", listing_price: 980100, attribution_info: { agentName: "PAT PERSON" },
  description: "Bright home. Heat Included: No\nParking: Street\nPets: No\nCall 312-555-0100 about laundry. Tenant pays all utilities.",
  reso_facts: { parkingFeatures: ["Detached", "Garage"], laundryFeatures: ["In Unit"], hasPetsAllowed: true, furnished: false },
  price_history: [
    { date: "2026-12-02", event: "Listing removed", price: 6300, postingIsRental: true }, { date: "2026-11-30", event: "Listed for rent", price: 6300, postingIsRental: true },
    { date: "2026-11-11", event: "Listed for rent", price: 7199, postingIsRental: true }, { date: "2023-06-26", event: "Sold", price: 799000 }], ...more });
const realtor = (more: any = {}) => ({
  href: "https://www.realtor.com/realestateandhomes-detail/x", status: "off_market", address: "1234 N Sample Ave Apt 2", city: "Chicago", state: "IL", postalCode: "60647", listPrice: 6300,
  propertyData: { pet_policy: { cats: true, dogs: true }, advertisers: [{ name: "PAT PERSON" }], property_history: [
    { date: "2026-12-05", event_name: "Listing removed", price: 6300 }, { date: "2026-11-25", event_name: "Listed for rent", price: 6300 },
    { date: "2024-03-01", event_name: "Listing removed", price: 850000 }, { date: "2024-01-01", event_name: "Listed", price: 850000 }] }, ...more });

test("the ad's own words win over the site's boxes, and Zillow's value estimate is never a rent", () => {
  const ad = zillowAd(zillow(), at, now)!;
  assert.equal(ad.rent, 6300);
  assert.equal(ad.removed, "2026-12-02");
  assert.equal(said([ad], "parking"), "Parking: Street");
  assert.equal(said([ad], "pets"), "Pets: No");
  assert.equal(said([ad], "utilities"), "Tenant pays all utilities");
  assert.equal(said([ad], "heatbill"), "Heat Included: No; Tenant pays all utilities");
  // The only line on laundry holds a phone number: not shown, and not called missing.
  assert.equal(said([ad], "laundry"), "Mentioned, so read the ad");
  assert.doesNotMatch(JSON.stringify(ad), /PERSON|555|980100|799000/);
  const silent = zillowAd(zillow({ description: "Bright home." }), at, now)!;
  assert.equal(said([silent], "parking"), "Zillow lists: Detached, Garage");
  assert.match(said([silent], "pets")!, /words don't say/);
  assert.equal(said([silent], "utilities"), null);
});

test("another unit, another home and a page with no unit are turned away", () => {
  const as = (streetAddress: string, zipcode = "60647") => zillowAd(zillow({ address: { streetAddress, city: "Chicago", state: "IL", zipcode } }), at, now);
  assert.equal(as("1234 N Sample Ave APT 1"), null);
  assert.equal(as("1234 N Sample Ave"), null);
  assert.equal(as("1236 N Sample Ave APT 2"), null);
  assert.equal(as("1234 N Sample Ave # 2", "60622"), null);
  assert.ok(as("1234 N Sample Ave # 2"));
  assert.equal(realtorAd(realtor({ address: "1234 N Sample Ave Apt 1" }), at, now), null);
});

test("words from a sale or an old ad are not used, but the rent history stays", () => {
  const sold = zillowAd(zillow({ price_history: [{ date: "2026-12-20", event: "Listed for sale", price: 900000 }, ...zillow().price_history] }), at, now)!;
  assert.deepEqual([sold.facts, sold.history.length], [[], 3]);
  assert.deepEqual(zillowAd(zillow(), at, Date.parse("2028-01-05"))!.facts, []);
  assert.equal(zillowAd(zillow({ price_history: [] }), at, now), null);
  const ad = realtorAd(realtor(), at, now)!;
  assert.deepEqual(ad.history.map((e) => e.price), [6300, 6300]);
  assert.match(said([ad], "pets")!, /cats and dogs/);
  assert.deepEqual(realtorAd(realtor({ status: "sold" }), at, now)!.facts, []);
});

test("a deposit, prepaid rent and a move-in fee are kept apart", () => {
  const ad = (description: string) => zillowAd(zillow({ description }), at, now)!;
  const fee = ad("Move in fee ($350/person). Last month's rent is due at signing.");
  assert.deepEqual(fee.facts.filter((f) => /deposit|prepaid|fees/.test(f.topic)).map((f) => f.topic), ["prepaid", "fees"]);
  assert.equal(depositInMonths([fee]), null);
  assert.equal(depositInMonths([ad("Security deposit of $6,300.")]), "About 1 month of rent. One month is usual.");
  assert.match(depositInMonths([ad("Security deposit $9,450 due at signing.")])!, /1\.5 months/);
  assert.equal(depositInMonths([ad("Security deposit required.")]), null);
});

test("monthly and move-in costs add only what the ad states", () => {
  const ad = (description: string) => [zillowAd(zillow({ description }), at, now)!];
  const one = ad("$350 non refundable move in fee. Move in fee ($350/person). $25/pet/month 2 pet max. Landlord pays for water, garbage, lawn & snow maintenance. Tenant pays for gas, electric, cable and internet.");
  assert.equal(monthlyCost(one), "$6,300 rent, plus $25 a month for each pet. The rent covers water and garbage. You also pay for gas, electric, internet and cable");
  assert.equal(moveInCost(one), "First month $6,300, plus $350 move-in fee for each person");
  assert.equal(said(one, "heatbill"), null);
  assert.equal(moveInCost(ad("Last month's rent is due at signing. Security deposit of $6,300. Application fee $50.")), "$18,950: first month $6,300, last month $6,300, deposit $6,300, application fee $50");
  assert.equal(moveInCost(ad("Security deposit required.")), "First month $6,300, plus a deposit, amount not clear");
  assert.equal(moveInCost(ad("No security deposit. Bright home.")), null);
  assert.equal(monthlyCost(ad("Tenant pays electric, owner pays heat and water.")), "$6,300 rent. The rent covers heat and water. You also pay for electric");
  assert.equal(monthlyCost(ad("Tenant does not pay for heat.")), null);
  assert.equal(monthlyCost(ad("Bright home.")), null);
});

test("requirements and features are quoted, and hardwood floors are not a floor", () => {
  const { facts } = adWords("Minimum credit score 650. Third floor walk-up with a back deck. Hardwood floors throughout. Income must be 3x the rent. Great for families with a dishwasher.");
  assert.deepEqual(facts.map((f) => [f.topic, f.quote]), [["requirements", "Minimum credit score 650."], ["requirements", "Income must be 3x the rent."], ["features", "Third floor, walk-up, deck"]]);
});

test("building amenities are kept apart from the home, and a clubhouse for the family is left out", () => {
  const { facts, unclear } = adWords("Building has a gym, roof deck and 24-hour doorman. In-unit dishwasher. Perfect for kids at the indoor pool.");
  assert.deepEqual(facts.map((f) => [f.topic, f.quote]), [["features", "dishwasher"], ["amenities", "gym, roof deck, doorman"]]);
  assert.deepEqual(unclear, []);
});

test("sales talk is cut away, and a missing dishwasher is not listed", () => {
  const { facts } = adWords("Enjoy short rides to many destinations around the city, and hassle-free street parking (no permit required). Furnished (optional) with water and high speed internet included. No dishwasher.");
  assert.deepEqual(facts.map((f) => [f.topic, f.quote]), [["parking", "… and hassle-free street parking (no permit required). …"], ["utilities", "Furnished (optional) with water and high speed internet included."], ["features", "Furnished (optional)"]]);
  assert.equal(monthlyCost([zillowAd(zillow({ description: "Water and internet included." }), at, now)!]), "$6,300 rent. The rent covers water and internet");
  assert.equal(monthlyCost([zillowAd(zillow({ description: "Heat not included." }), at, now)!]), null);
});

test("an ad RentCast does not have is pointed out, and an undated listing is never called rented", () => {
  const ads = [zillowAd(zillow(), at, now)!], item = { unit: "2", status: "Inactive", price: 5500, listedDate: "2024-09-06", removedDate: "2025-02-08" };
  assert.equal(newerAd([item], ads)?.listed, "2026-11-30");
  assert.equal(newerAd([{ ...item, listedDate: "2026-11-25" }], ads), null);
  assert.equal(newerAd([{ ...item, unit: "3" }], ads)?.site, "Zillow");
  assert.equal(rentalState({ ...item, listedDate: null, removedDate: "2020-02-20" }, [item], { now }), "off");
});

test("a long sentence is cut to its own part, and marked", () => {
  const { facts } = adWords(`${"Big windows, oak floors, ".repeat(9)}one garage space, a new roof and more.`);
  assert.deepEqual(facts, [{ topic: "parking", quote: "… one garage space …" }]);
});

test("likely rented needs 30 days down, no new ad and no sale", () => {
  const item = { unit: null, status: "Inactive", price: 6300, listedDate: "2026-10-01", removedDate: "2026-11-01" }, on = (day: string, more: any[] = [], extra = {}) => rentalState(item, [item, ...more], { now: Date.parse(day), ...extra });
  assert.equal(on("2026-12-29"), "rented");
  assert.equal(on("2026-11-20"), "recent");
  // Up for two days: the owner may simply have pulled it.
  assert.equal(rentalState({ ...item, listedDate: "2026-10-30" }, [item], { now }), "off");
  assert.equal(on("2026-12-29", [{ ...item, listedDate: "2026-11-01", removedDate: "2026-12-05" }]), "again");
  assert.equal(on("2026-12-29", [{ ...item, listedDate: "2026-12-20", removedDate: null, status: "Active" }]), "rented");
  assert.equal(on("2026-12-29", [], { sales: ["2026-12-10"] }), "off");
  assert.equal(on("2026-12-29", [{ ...item, unit: "3" }]), "off");
  assert.equal(rentalState({ ...item, removedDate: null }, [item], { now }), "off");
  assert.equal(rentalState({ ...item, status: "Active", removedDate: null }, [], { now }), "up");
  assert.equal(rentalState({ ...item, status: "Active", listedDate: "2024-01-01" }, [], { now }), "stale");
  const ads = [zillowAd(zillow({ address: { streetAddress: "1234 N Sample Ave", city: "Chicago", state: "IL", zipcode: "60647" } }), "1234 N Sample Ave, Chicago, IL 60647", now)!];
  assert.equal(on("2026-12-29", [], { ads }), "again");
});

test("RentCast's rent is checked against the other sites over the same weeks", () => {
  const ads = [zillowAd(zillow(), at, now)!, realtorAd(realtor(), at, now)!], item = { unit: "2", price: 6300, listedDate: "2026-11-25", removedDate: "2026-12-05" };
  assert.equal(checkText(priceCheck(item, ads, now)!), "Same on Zillow & Realtor.com");
  assert.equal(checkText(priceCheck({ ...item, price: 6000 }, ads, now)!), "Zillow: $6,300. Realtor.com: $6,300");
  // The next ad started the day this one ended, which is not a disagreement.
  assert.equal(priceCheck({ ...item, price: 7500, listedDate: "2026-11-15", removedDate: "2026-11-25" }, ads, now), null);
  assert.equal(priceCheck({ ...item, unit: "3" }, ads, now), null);
  assert.equal(priceCheck({ ...item, listedDate: "2020-01-01", removedDate: "2020-02-01" }, ads, now), null);
});

test("parking for Street & Parking names its source, and silence is not a no", () => {
  const ad = zillowAd(zillow(), at, now)!, found = { status: "ready" as const, ads: [ad], checkedAt: null };
  assert.equal(adParking(found)!.text, "Parking: Street");
  assert.match(adParking(found)!.note, /Zillow, listed November 2026/);
  assert.equal(adParking({ ...found, ads: [{ ...ad, facts: ad.facts.filter((f) => f.topic !== "parking") }] })!.text, "Not mentioned");
  assert.equal(adParking({ ...found, ads: [] }), null);
});

test("Zillow failing is a failure, and Realtor.com failing is not", async () => {
  const ask = (bad: RegExp) => async (actor: string) => { if (bad.test(actor)) throw new Error("Apify answered 502"); return [/zillow/.test(actor) ? zillow() : realtor()]; };
  await assert.rejects(findRentalAds(at, ask(/zillow/)), /Zillow could not be read/);
  assert.deepEqual((await findRentalAds(at, ask(/Realtor/))).ads.map((ad) => ad.site), ["Zillow"]);
  assert.deepEqual((await findRentalAds(at, ask(/none/))).ads.map((ad) => ad.site), ["Zillow", "Realtor.com"]);
});

test("only the owner's account starts or sees it, and one lookup serves everyone", async () => {
  const closed: Store = { get: async () => assert.fail("read"), put: async () => {}, find: async () => assert.fail("searched") };
  assert.equal((await rentalAdsFor(at, { start: true, retry: true }, closed)).status, "off");
  let looked = 0, saved: any = null;
  const store: Store = { get: async () => saved, put: async (_k, s) => { saved = s; }, find: async () => { looked++; await new Promise((r) => setTimeout(r, 5)); return { ads: [], checkedAt: "2026-12-29" }; } };
  assert.equal((await rentalAdsFor(at, { start: false, allowed: true }, store)).status, "off");
  const both = await Promise.all([1, 2].map(() => rentalAdsFor(at, { start: true, allowed: true }, store)));
  assert.deepEqual(both.map((b) => b.status), ["working", "working"]);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal((await rentalAdsFor(at, { start: true, allowed: true }, store)).status, "ready");
  assert.equal(looked, 1);
});
