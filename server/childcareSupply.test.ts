import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { getChildcareAccess, getCommunityAreaChildcareAccess, getCommunityChildcareShortages, getZipChildcareShortages } from "./childcare";
import { addSlots, childcareSupply, sortChildren, supplyLinks, type Sheet } from "./childcareSupply";

const page = (names: string[]) => names.map((n) => `<a href="https://www.actforchildren.org/wp-content/uploads/2026/06/${n}.xlsx">(Excel Version)</a>`).join("");
const NAMES = ["Child-Care-Data-by-Cook-Co-Zip-Codes-June-2025", "Child-Care-Data-by-Cook-Co-Munic-June-2025", "Child-Care-Data-by-CCA-June-2025", "Census-Data-by-Cook-Zip-Code-2024", "Census-Data-by-Cook-Municipality-2024", "Census-Data-by-Chicago-Community-Area-2024"];

test("the newest child-count workbooks are found, whichever way the name is written", () => {
  const links = supplyLinks(page([...NAMES, "Census-Data-by-CCA-2025"]));
  assert.match(links.zipChildren, /Census-Data-by-Cook-Zip-Code-2024/);
  assert.match(links.communityChildren, /Census-Data-by-CCA-2025/);
  assert.throws(() => supplyLinks(page(NAMES.slice(0, 3))), /zipChildren/);
});

test("workbooks from different years are not mixed", () => {
  const kids = (year: number): Sheet => [[`American Community Survey (ACS) ${year} 5-year estimates`]];
  assert.throws(() => sortChildren({ zipChildren: kids(2024), communityChildren: kids(2023) }, "2026-01-01"), /same year/);
});

test("slots are added up by ZIP and neighborhood, without centers for older children", () => {
  const at = { zip: "60615", area: "WASHINGTON PARK", lat: 41.8, lon: -87.6 }, center = { ...at, name: "A", address: "1", ages: "", olderOnly: false };
  const supply = addSlots({ childrenYear: 2024, byZip: { "60615": 100 }, byCommunity: { "WASHINGTON PARK": 90 } }, {
    checked: "", centers: [{ ...center, slots: 40 }, { ...center, slots: 60, olderOnly: true }, { ...center, slots: 20, area: null }], homes: [{ ...at, slots: 8 }],
  });
  assert.deepEqual(supply.byZip["60615"], { childrenUnder5: 100, centers: 2, centerSlots: 60, homes: 1, homeSlots: 8, olderOnlySlots: 60 });
  assert.equal(supply.byCommunity["WASHINGTON PARK"].centerSlots, 40);
  assert.equal(supply.averageCenterSlots, 30);
});

test("every Chicago ZIP and community area has a record, and the totals are in range", async () => {
  const { byZip, byCommunity } = childcareSupply();
  assert.equal(Object.keys(byZip).length, 56);
  assert.equal(Object.keys(byCommunity).length, 77);
  const total = Object.values(byCommunity).reduce((n, r) => n + r.centerSlots + r.olderOnlySlots, 0);
  assert.ok(total > 50_000 && total < 70_000);
  const zip = (await getChildcareAccess("60612"))!;
  assert.equal(zip.licensedSlots, zip.centerSlots + zip.familyHomeSlots);
  assert.equal((await getCommunityAreaChildcareAccess("O’Hare"))?.communityArea, "O'HARE");
  assert.equal(await getChildcareAccess("60601x"), null);
});

test("the ranked lists use the same records, and areas with no slots come first", async () => {
  const areas = await getCommunityChildcareShortages(), zips = await getZipChildcareShortages();
  const oakland = (await getCommunityAreaChildcareAccess("Oakland"))!;
  if (oakland.licensedSlots === 0) assert.equal(areas[0].childrenPerSlot, null);
  assert.ok(zips.every((z) => z.childrenUnder5 > z.licensedSlots && z.childrenUnder5 > 50));
  for (const area of areas) assert.equal(area.licensedSlots, (await getCommunityAreaChildcareAccess(area.name))!.licensedSlots);
  assert.match(readFileSync("server/routes.ts", "utf8"), /res\.json\(await getZipChildcareShortages\(\)\)/);
});
