import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { childcareProviders, exportForm, licensedInChicago, nearbyChildcare, olderOnly, parseCsv, sortProviders, streetParts } from "./childcareProviders";

const HEAD = "ProviderID,DoingBusinessAs,Street,City,County,Zip,Phone,FacilityType,DayAgeRange,NightAgeRange,Languages,Language1,Language2,Language3,DayCapacity,NightCapacity,Status";
const row = (o: Partial<Record<string, string>>) => HEAD.split(",").map((h) => `"${({ ProviderID: "1", DoingBusinessAs: "A, B", Street: "1 N STATE ST", City: "CHICAGO", Zip: "60602", FacilityType: "DCC", DayAgeRange: "6W TO 5Y", DayCapacity: "40", Status: "License issued (IL)", ...o } as any)[h] ?? ""}"`).join(",");

test("quoted commas, quotes and line endings are read", () => {
  assert.deepEqual(parseCsv('\ufeffa,b\r\n"x, y","say ""hi"""\r\n'), [["a", "b"], ["x, y", 'say "hi"']]);
});

test("only licenses that can operate in Chicago are kept, and a new facility type stops the build", () => {
  const csv = [HEAD, row({}), row({ ProviderID: "2", Status: "Revoke License (RL)" }), row({ ProviderID: "3", City: "JOLIET", Zip: "60432" }), row({ ProviderID: "4", City: "CHIAGO", FacilityType: "DCH" })].join("\r\n");
  assert.deepEqual(licensedInChicago(csv).map((p) => [p.id, p.name, p.home, p.slots]), [["1", "A, B", false, 40], ["4", "A, B", true, 40]]);
  assert.throws(() => licensedInChicago([HEAD, row({ FacilityType: "NEW" })].join("\n")), /facility type/);
  assert.throws(() => licensedInChicago("ProviderID\n1"), /DoingBusinessAs/);
});

test("the export form repeats the page's own fields", () => {
  const form = exportForm('<form><input type="hidden" name="__VIEWSTATE" value="v"><input name="zip" value="z"><input type="submit" name="s" value="Search"><input type="submit" name="e" value="Export"></form>');
  assert.equal(String(form), "__VIEWSTATE=v&zip=z&e=Export");
  assert.throws(() => exportForm("<form></form>"), /Export/);
});

test("ages and street names are read", () => {
  assert.deepEqual(["5Y TO 12Y", "6W TO 12Y", "15M TO 5Y", "2Y TO 6Y"].map(olderOnly), [true, false, false, false]);
  assert.deepEqual(streetParts("3480 N LAKE SHORE DR"), { number: "3480", dir: "N", name: "LAKE SHORE" });
  assert.deepEqual(streetParts("2824 W WINONA"), { number: "2824", dir: "W", name: "WINONA" });
});

test("a short list is refused", () => {
  assert.throws(() => sortProviders([], new Map(), "2026-01-01"), /short/);
});

test("family homes never carry a name, address or exact point", () => {
  const { homes, centers } = childcareProviders();
  assert.ok(homes.length > 900 && centers.length > 550);
  for (const h of homes) {
    assert.deepEqual(Object.keys(h).sort(), ["area", "lat", "lon", "slots", "zip"]);
    assert.ok(h.lat == null || Math.abs(h.lat * 1000 - Math.round(h.lat * 1000)) < 1e-6);
  }
  assert.doesNotMatch(readFileSync("server/data/childcare_providers.json", "utf8"), /phone/i);
});

test("nearby centers come nearest first and the rings add up", () => {
  const near = nearbyChildcare(41.8028, -87.6168);
  assert.ok(near.locations.every((l, i, all) => !i || l.distanceMiles >= all[i - 1].distanceMiles));
  assert.equal(near.rings[2].centers, near.locations.length);
  assert.ok(near.rings[0].centers <= near.rings[1].centers);
});
