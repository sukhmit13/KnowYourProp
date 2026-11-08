import assert from "node:assert/strict";
import { test } from "node:test";
import { addressUnit, preserveAddressUnit, savedReportAddress, addressFromRedfinUrl, propertyStreetAddress, withAddressUnit, buildingAddressKey } from "./addressUnit";
import { formatAddress } from "../client/src/lib/formatAddress";
import { hasUserSpecifiedUnit } from "../server/utils/addressNormalize";

const base = "2024 W Iowa St, Chicago, IL 60622";
for (const unit of ["1", "12", "02", "2W", "12C", "A", "PH", "G", "A-1", "PH-2"]) {
  test(`unit ${unit} survives all supported input markers, locality placement, display and listing recovery`, () => {
    const canonical = `2024 W Iowa St Unit ${unit}, Chicago, IL 60622`;
    for (const marker of [`Unit ${unit}`, `unit ${unit.toLowerCase()}`, `Apt. ${unit}`, `Apartment ${unit}`, `Suite ${unit}`, `#${unit}`, `# ${unit}`, `Unit #${unit}`, `Apt # ${unit}`, unit]) {
      const input = `2024 W Iowa St ${marker}, Chicago, IL 60622`;
      assert.equal(addressUnit(input), unit, input);
      assert.equal(hasUserSpecifiedUnit(input), true, input);
      assert.equal(propertyStreetAddress(input), "2024 W Iowa St", input);
      assert.equal(preserveAddressUnit(base, input), canonical, input);
      assert.equal(withAddressUnit(input, unit), canonical, input);
      assert.ok(formatAddress(canonical).includes(`UNIT ${unit}`));
      assert.equal(preserveAddressUnit("2026 W Iowa St, Chicago, IL", input), "2026 W Iowa St, Chicago, IL");
    }
    for (const input of [
      `2024 W Iowa St Chicago Unit ${unit}, IL 60622`,
      `2024 W Iowa St ${unit} Chicago, IL 60622`,
      `2024 W Iowa St Chicago, IL 60622 Unit ${unit}`,
    ]) assert.equal(withAddressUnit(input, unit), canonical, input);
    const url = `https://www.redfin.com/IL/Chicago/2024-W-Iowa-St-60622/unit-${unit.toLowerCase()}/home/123456`;
    assert.equal(savedReportAddress(base, url), canonical);
  });
}
test("all street suffixes and full-word directions have equivalent building keys without unit collisions", () => {
  for (const [long, short] of [["Street","St"],["Avenue","Ave"],["Boulevard","Blvd"],["Road","Rd"],["Drive","Dr"],["Court","Ct"],["Place","Pl"],["Lane","Ln"],["Terrace","Ter"],["Parkway","Pkwy"],["Circle","Cir"],["Highway","Hwy"],["Way","Way"]]) {
    const full = `851 North Test ${long} Chicago Unit PH, IL 60622`;
    const abbreviated = `851 N Test ${short} Unit A, Chicago, IL 60622`;
    assert.equal(buildingAddressKey(full), buildingAddressKey(abbreviated));
    assert.equal(addressUnit(`851 N Test ${short} PH Chicago, IL`), "PH");
    assert.equal(propertyStreetAddress(`851 N Test ${short} PH Chicago, IL`), `851 N Test ${short}`);
  }
  assert.equal(addressUnit("851 N Test St Unit 2 Unit 3, Chicago, IL"), null);
  assert.equal(hasUserSpecifiedUnit(`${base}, United States`), false);
});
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
