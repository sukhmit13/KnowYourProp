import assert from "node:assert/strict";
import { test } from "node:test";
import { addressUnit, preserveAddressUnit, savedReportAddress, addressFromRedfinUrl } from "./addressUnit";
import { formatAddress } from "../client/src/lib/formatAddress";

const base = "2024 W Iowa St, Chicago, IL 60622";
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
