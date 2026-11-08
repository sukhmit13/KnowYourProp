import assert from "node:assert/strict";
import { test } from "node:test";
import { addressUnit, preserveAddressUnit, savedReportAddress, addressFromRedfinUrl, propertyStreetAddress, withAddressUnit, buildingAddressKey } from "./addressUnit";
import { formatAddress } from "../client/src/lib/formatAddress";

const base = "2024 W Iowa St, Chicago, IL 60622";
test("missing locality separators never become part of the county street query or displace the unit", () => {
  const canonical = "856 N Winchester Ave Unit 2, Chicago, IL 60622";
  for (const address of [
    canonical,
    "856 N Winchester Ave Chicago Unit 2, IL 60622",
    "856 N Winchester Ave Unit 2 Chicago, IL 60622",
    "856 N Winchester Ave Chicago, IL 60622 Unit 2",
  ]) {
    assert.equal(propertyStreetAddress(address), "856 N Winchester Ave");
    assert.equal(buildingAddressKey(address), buildingAddressKey(canonical));
    assert.equal(withAddressUnit(address, "2"), canonical);
    assert.equal(preserveAddressUnit("856 N Winchester Ave Chicago, IL 60622", address), canonical);
  }
  // Chicago can also be the street name; only strip a locality after a street suffix.
  assert.equal(propertyStreetAddress("1234 W Chicago Ave Unit 2, Chicago, IL"), "1234 W Chicago Ave");
  assert.equal(propertyStreetAddress("1234 W Chicago Ave Chicago Unit 2, IL"), "1234 W Chicago Ave");
  assert.notEqual(buildingAddressKey("1234 W Chicago Ave"), buildingAddressKey("1234 W Chicago St"));
});
test("typed units survive same-building autocomplete and geocoding without duplication", () => {
  for (const marker of ["Unit 2W", "Apt. 2W", "#2W", "# 2W"]) {
    const selected = preserveAddressUnit(base, `2024 W Iowa St ${marker}, Chicago, IL 60622`);
    assert.equal(selected, "2024 W Iowa St Unit 2W, Chicago, IL 60622");
    assert.equal(preserveAddressUnit(selected, selected), selected);
    assert.match(formatAddress(selected), /UNIT 2W/);
  }
  assert.equal(addressUnit(`${base}, United States`), null);
  assert.equal(preserveAddressUnit("2026 W Iowa St, Chicago, IL", `${base.replace(",", " Unit 2W,")}`), "2026 W Iowa St, Chicago, IL");
});
test("Redfin unit paths restore missing listing units but never change another building or explicit unit", () => {
  const url = "https://www.redfin.com/IL/Chicago/2024-W-Iowa-St-60622/unit-2W/home/123456";
  assert.equal(addressFromRedfinUrl(url), "2024 W Iowa St Unit 2W, Chicago, IL 60622");
  assert.equal(savedReportAddress(base, url), "2024 W Iowa St Unit 2W, Chicago, IL 60622");
  assert.equal(savedReportAddress("2026 W Iowa St, Chicago, IL 60622", url), "2026 W Iowa St, Chicago, IL 60622");
  assert.equal(savedReportAddress("2024 W Iowa St Unit 3A, Chicago, IL 60622", url), "2024 W Iowa St Unit 3A, Chicago, IL 60622");
  assert.equal(addressFromRedfinUrl(url.replace("www.redfin.com", "redfin.com.example.org")), null);
});
