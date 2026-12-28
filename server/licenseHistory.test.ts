import assert from "node:assert/strict";
import test from "node:test";
import { lastLicensedDay, licenseHistoryLine } from "@shared/licenseHistory";
import { coversAddress, currentUse, getLicenseHistory, licensedBusinesses, type LicenseRecord } from "./licenseHistory";
import { cityAddress } from "./permits";

const row = (over: Partial<LicenseRecord>): LicenseRecord => ({
  id: Math.random().toString(36), address: "1935 W THOMAS ST 1", doing_business_as_name: "INNER TOWN PUB", legal_name: "AUGUSTA ENTERPRISES INC", account_number: "1",
  license_description: "Tavern", application_type: "RENEW", license_status: "AAI", license_start_date: "2020-01-01T00:00:00.000", expiration_date: "2022-01-01T00:00:00.000", ...over,
});
const at = (address: string) => cityAddress(address)!;
const today = "2026-12-26";

test("a license filed under a range of numbers belongs to every address in it, on its own side of the street", () => {
  assert.ok(coversAddress("1000-1012 W BELMONT AVE 1ST", at("1006 W Belmont Ave, Chicago, IL")));
  assert.ok(!coversAddress("1000-1012 W BELMONT AVE 1ST", at("1007 W Belmont Ave")));
  assert.ok(!coversAddress("1000-1012 W BELMONT AVE 1ST", at("1014 W Belmont Ave")));
  assert.ok(coversAddress("2934-36 N SHEFFIELD AVE 1ST", at("2936 N Sheffield Ave")), "short form of the second number");
  assert.ok(coversAddress("1249 - 1255 W 63RD ST", at("1251 W 63rd St")));
});

test("the street has to be the same one, however it is spelled", () => {
  assert.ok(coversAddress("2233 S DR MARTIN LUTHER KING JR DR", at("2233 S King Dr")));
  assert.ok(coversAddress("1941 W DIVISION ST", at("1941 West Division Street, Chicago, IL")));
  assert.ok(coversAddress("1 N LA SALLE ST 5 500", at("1 N LaSalle St")));
  assert.ok(!coversAddress("544 E 79TH PL", at("544 E 79th St")));
  assert.ok(!coversAddress("544 W 79TH ST", at("544 E 79th St")));
  assert.ok(!coversAddress("5440 E 79TH ST", at("544 E 79th St")));
  assert.equal(at("7100 South Shore Dr").direction, "");
  assert.equal(at("9000 South Chicago Ave").direction, "");
  assert.equal(at("1434 West Chicago Ave").direction, "W");
});

test("one cancelled license does not end a business that kept its others", () => {
  const { businesses: [pub] } = licensedBusinesses([
    row({ license_description: "Outdoor Patio", license_status: "AAC", license_status_change_date: "2021-03-01T00:00:00.000" }),
    row({ license_start_date: "2022-01-01", expiration_date: "2028-01-01" }),
    row({}),
  ], today);
  assert.equal(pub.inForce, true);
  assert.equal(pub.ending, "expires");
  assert.deepEqual(pub.spans, [{ from: "2020-01-01", to: "2028-01-01" }]);
  assert.equal(pub.sinceBeforeRecords, true);
});

test("a cancelled license ends the day the City cancelled it, not on its printed expiration", () => {
  const { businesses: [pub] } = licensedBusinesses([row({ expiration_date: "2028-01-01", license_status: "AAC", license_status_change_date: "2024-05-02" })], today);
  assert.equal(pub.inForce, false);
  assert.equal(pub.ending, "cancelled");
  assert.equal(pub.spans[0].to, "2024-05-02");
});

test("years count time licensed, not the empty years between; a late renewal is not a gap", () => {
  const { businesses: [pub] } = licensedBusinesses([
    row({ license_start_date: "2004-01-01", expiration_date: "2006-01-01" }), row({ license_start_date: "2006-04-01", expiration_date: "2008-01-01" }),
    row({ license_start_date: "2018-01-01", expiration_date: "2020-01-01" }),
  ], today);
  assert.equal(pub.spans.length, 2);
  assert.equal(Math.round(pub.years), 6);
});

test("events and home businesses are listed apart, and never hold off the last licensed day", () => {
  const all = licensedBusinesses([
    row({}), row({ account_number: "2", doing_business_as_name: "POP UP ART SALE", license_description: "Itinerant Merchant, Class II", license_start_date: "2026-12-01", expiration_date: "2027-01-03" }),
    row({ account_number: "3", doing_business_as_name: "JANE DOE", legal_name: "JANE DOE", license_description: "Limited Business License", business_activity: "Online Sales (Home Based Business)", expiration_date: "2028-01-01" }),
  ], today);
  assert.deepEqual(all.businesses.map(b => b.name), ["Inner Town Pub"]);
  assert.equal(all.other.length, 2);
  assert.deepEqual(all.other.find(b => /Jane/.test(b.name))!.companies, [], "a person's name is not shown as the company");
  const history = { ...all, searched: ["a"], missedAddresses: [] };
  assert.equal(lastLicensedDay(history), "2022-01-01");
  assert.match(licenseHistoryLine(history), /None now; the last license ended Jan 2022/);
});

test("a source that did not answer is never read as no license", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response("", { status: 503 });
    const down = await getLicenseHistory("1935 W Thomas St");
    assert.deepEqual(down.missedAddresses, ["1935 W Thomas St"]);
    assert.match(licenseHistoryLine(down), /could not be fully checked/);
    globalThis.fetch = async () => Response.json([]);
    assert.match(licenseHistoryLine(await getLicenseHistory("1935 W Thomas St")), /No City business license found/);
  } finally { globalThis.fetch = original; }
});

test("the current use is named only when the licenses agree on one", () => {
  const now = { license_start_date: "2025-01-01", expiration_date: "2027-01-01" };
  const gas = row({ ...now, account_number: "7", license_description: "Filling Station" }), pub = row(now);
  const shop = row({ ...now, account_number: "8", license_description: "Limited Business License", business_activity: "Hair Services" });
  assert.equal(currentUse([pub], today)?.use, "Tavern / Bar");
  assert.equal(currentUse([pub, shop], today), null, "two different tenants");
  assert.equal(currentUse([gas, shop], today)?.use, "Gas Station", "a gas station is the property");
  assert.equal(currentUse([row({})], today), null, "nothing in force");
  const wine = row({ ...now, license_description: "Package Goods" });
  assert.equal(currentUse([wine], today)?.use, "Liquor Store (Package Goods)");
  assert.equal(currentUse([wine, row({ ...now, license_description: "Retail Food Establishment", business_activity: "Retail Sales of Perishable Foods" })], today), null, "a grocery or a liquor store");
  const gap = currentUse([row({ license_start_date: "2008-01-01", expiration_date: "2010-01-01" }), pub], today)?.gap;
  assert.equal(gap?.months, 179);
});
