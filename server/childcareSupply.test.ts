import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { getChildcareAccess, getCommunityAreaChildcareAccess, getCommunityChildcareShortages, getZipChildcareShortages } from "./childcare";
import { childcareSupply, sortSupply, supplyLinks, type Sheet } from "./childcareSupply";

const page = (names: string[]) => names.map((n) => `<a href="https://www.actforchildren.org/wp-content/uploads/2026/06/${n}.xlsx">(Excel Version)</a>`).join("");
const NAMES = ["Child-Care-Data-by-Cook-Co-Zip-Codes-June-2025", "Child-Care-Data-by-Cook-Co-Munic-June-2025", "Child-Care-Data-by-CCA-June-2025", "Census-Data-by-Cook-Zip-Code-2024", "Census-Data-by-Cook-Municipality-2024", "Census-Data-by-Chicago-Community-Area-2024"];

test("the newest workbook of each kind is found, whichever way the name is written", () => {
  const links = supplyLinks(page([...NAMES, "Child-Care-Data-by-Community-Area-June-2026"]));
  assert.match(links.zipSlots, /Zip-Codes-June-2025/);
  assert.match(links.communitySlots, /Community-Area-June-2026/);
  assert.match(links.zipChildren, /Census-Data-by-Cook-Zip-Code-2024/);
  assert.match(links.communityChildren, /Census-Data-by-Chicago-Community-Area-2024/);
  assert.throws(() => supplyLinks(page(NAMES.slice(0, 3))), /zipChildren/);
});

test("workbooks from different years are not mixed", () => {
  const slots = (date: string): Sheet => [[`Source: Data are from ${date}.`]], kids: Sheet = [["American Community Survey (ACS) 2024 5-year estimates"]];
  assert.throws(() => sortSupply({ zipSlots: slots("June 2025"), communitySlots: slots("June 2024"), zipChildren: kids, communityChildren: kids }, "2026-01-01"), /same date/);
});

test("every Chicago ZIP and community area has a record, and the totals agree with the publisher", async () => {
  const { byZip, byCommunity } = childcareSupply();
  assert.equal(Object.keys(byZip).length, 56);
  assert.equal(Object.keys(byCommunity).length, 77);
  const total = Object.values(byCommunity).reduce((n, r) => n + r.centerSlots + r.schoolAgeSlots, 0);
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
