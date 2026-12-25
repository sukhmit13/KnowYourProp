import assert from "node:assert/strict";
import test from "node:test";
import { matchOpenStatus } from "./openStatus";

const dunkin = { name: "DUNKIN DONUTS / BASKIN ROBBINS", address: "2450 N MILWAUKEE AVE, Logan Square" };
const at = (name: string, address: string, businessStatus: string) => ({ name, address: `${address}, Chicago, IL 60647, USA`, businessStatus });

test("a licensed store that Google lists as closed is closed", () => {
  assert.equal(matchOpenStatus(dunkin, [at("Dunkin'", "2450 N Milwaukee Ave", "CLOSED_PERMANENTLY")]), "closed");
  assert.equal(matchOpenStatus(dunkin, [at("Dunkin'", "2450 N Milwaukee Ave", "CLOSED_TEMPORARILY")]), "temporarily_closed");
});
test("an open listing beats a closed duplicate", () => {
  assert.equal(matchOpenStatus(dunkin, [at("Dunkin'", "2450 N Milwaukee Ave", "CLOSED_PERMANENTLY"), at("Dunkin'", "2450 N Milwaukee Ave", "OPERATIONAL")]), "open");
});
test("another branch, or another business at the address, says nothing", () => {
  assert.equal(matchOpenStatus(dunkin, [at("Dunkin'", "1200 N Milwaukee Ave", "CLOSED_PERMANENTLY")]), null);
  assert.equal(matchOpenStatus(dunkin, [at("Dunkin'", "2450 N California Ave", "CLOSED_PERMANENTLY")]), null);
  assert.equal(matchOpenStatus(dunkin, [at("Polo's Cafe", "2450 N Milwaukee Ave", "CLOSED_PERMANENTLY")]), null);
});
test("address ranges, accents and generic names", () => {
  assert.equal(matchOpenStatus({ name: "CAFE MUSTACHE", address: "2313-2315 N Milwaukee Ave 1st" }, [at("Café Mustache", "2313 N Milwaukee Ave", "OPERATIONAL")]), "open");
  assert.equal(matchOpenStatus({ name: "THE COFFEE SHOP", address: "10 W Lake St" }, [at("Lake Street Grill", "10 W Lake St", "CLOSED_PERMANENTLY")]), null);
});
