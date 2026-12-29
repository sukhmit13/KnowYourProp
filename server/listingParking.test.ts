import assert from "node:assert/strict";
import test from "node:test";
import { listingParking, listingParkingSource, listingParkingText } from "../shared/listingParking";

const listing = (more: object): any => ({ status: "off_market", statusLabel: "Off market", listedDate: "2026-08-21", remarksSummary: "A home with a yard.", keyFacts: ["Built in 1908"], ...more });
const facts = (keyFacts: string[], remarksSummary: string | null = "A home.") => listingParking(listing({ keyFacts, remarksSummary }))?.facts;

test("parking is quoted from the listing in its own words", () => {
  assert.deepEqual(facts(["Built in 1908", "Lot size 0.1 acres, 35-foot lot with side drive", "2-car detached garage", "2-Car Detached Garage"]), ["Lot size 0.1 acres, 35-foot lot with side drive", "2-car detached garage"]);
  assert.deepEqual(facts(["Parking space available for $30,000 extra", "No garage"]), ["Parking space available for $30,000 extra", "No garage"]);
  assert.deepEqual(facts(["Built in 1908"], "A wide lot with a side drive. Near the train."), ["A wide lot with a side drive."], "the summary fills in");
  const past = listingParking(listing({ keyFacts: ["Shared driveway."] }))!;
  assert.equal(listingParkingText(past), "Shared driveway");
  assert.match(listingParkingSource(past), /^From the last listing, listed Aug 21, 2026\. It's the seller's or landlord's claim/);
});

test("street names, agents, drive times and what could be built are not parking", () => {
  assert.deepEqual(facts(["Near Sample Shore Drive", "10-minute drive to the Loop", "Listed by A. Person with Garage Realty", "Room for a two-car garage", "Garden unit", "Former drive-through"]), []);
});

test("silence is said only when the listing was read", () => {
  const silent = listingParking(listing({}))!;
  assert.equal(listingParkingText(silent), "Not mentioned");
  assert.match(listingParkingSource(silent), /doesn't mean there is none/);
  assert.equal(listingParking(listing({ remarksSummary: null, keyFacts: [] })), null);
  assert.equal(listingParking(listing({ remarksSummary: null, keyFacts: ["3 bedrooms (RentCast)"] })), null, "RentCast has no parking field");
  assert.equal(listingParking(listing({ status: "not_found" })), null);
  assert.equal(listingParking(null), null);
});
