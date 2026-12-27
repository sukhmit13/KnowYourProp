import assert from "node:assert/strict";
import { test } from "node:test";
import { AGE_GROUPS, perMonth } from "../shared/childcarePrices";
import { childcarePrices, readPrices, REGIONS, reportLink } from "./childcarePrices";
import { getCommunityAreaChildcareAccess, getCommunityChildcareShortages } from "./childcare";
import { childcareSupply } from "./childcareSupply";
import { isFinished } from "./reportRecord";
import { isAdminAccount, seesOwnerTools } from "./auth";

const HEAD = "Infant (6 Weeks to 14 Months) Toddler (15 to 23 Months) 2-Year- Old 3- to 4- Year-Old 5-Year-Old to Kindergarten Before and After School School Age, Summer";
const row = (region: string, start: number) => `${region}  ${AGE_GROUPS.map((_, i) => `$${start - i * 10}`).join("  ")}`;
const table = (kind: string, start: number) => `${HEAD} Cook County $1 ${Object.keys(REGIONS).map((r, i) => row(r, start + i)).join(" ")} ${row("Chicago", start)}`;
const report = `rates by child age as of June 2025. TABLE 3. AVERAGE WEEKLY RATES: FULL-TIME CHILD CARE IN A LICENSED CENTER TABLE 4. AVERAGE WEEKLY RATES: FULL-TIME CHILD CARE IN A LICENSED HOME ${table("c", 400)} ${table("h", 250)}`;

test("the newest yearly report is found, however its file is named", () => {
  const a = (path: string) => `<a href="https://www.actforchildren.org/wp-content/uploads/${path}">x</a>`;
  const found = reportLink([a("2024/08/ReportOnChildCareCookCounty2024.pdf"), a("2025/09/2025ReportOnChildcareCook_FINAL.pdf?_gl=1*x"), a("2026/04/2026-Report-on-Child-Care-in-Cook-County.pdf"), a("2027/01/2027-Annual-Report.pdf")].join(""));
  assert.equal(found.year, 2026);
  assert.throws(() => reportLink(a("2027/01/2027-Annual-Report.pdf")), /no childcare price report/);
});

test("both price tables are read, centers first, and a changed table is refused", () => {
  const { asOf, regions } = readPrices(report);
  assert.equal(asOf, "June 2025");
  assert.deepEqual(regions["Central & West Chicago"].center.slice(0, 2), [401, 391]);
  assert.equal(regions["Central & West Chicago"].home[0], 251);
  assert.throws(() => readPrices(report.replace("Toddler (15 to 23 Months) ", "")), /different age columns/);
  assert.throws(() => readPrices(report.replace("Central & West Chicago  $401", "Central & West Chicago  $4")), /price rows/);
});

test("all 77 community areas belong to one region, and carry prices", async () => {
  const areas = Object.values(REGIONS).flat();
  assert.equal(areas.length, 77);
  assert.equal(new Set(areas).size, 77);
  for (const area of Object.keys(childcareSupply().byCommunity)) assert.ok(childcarePrices(area), area);
  const westTown = (await getCommunityAreaChildcareAccess("West Town"))!.prices!;
  assert.equal(westTown.region, "Central & West Chicago");
  assert.equal(westTown.ages.length, 7);
  assert.equal(childcarePrices("Oak Park"), null);
  assert.ok((await getCommunityChildcareShortages()).every((r) => !("prices" in r)));
  assert.equal(perMonth(407), 1764);
});

test("a report saved before prices were added is looked up again", () => {
  assert.equal(isFinished({ communityArea: "WEST TOWN", centerSlots: 1, olderOnlySlots: 0 }), false);
  assert.equal(isFinished({ communityArea: "WEST TOWN", centerSlots: 1, olderOnlySlots: 0, prices: null }), true);
  assert.equal(isFinished({ zipCode: "60622", centerSlots: 1, olderOnlySlots: 0 }), true);
});

test("the owner's panels and the maintenance tools are separate permissions", () => {
  const before = { ...process.env };
  process.env.ADMIN_EMAILS = "owner@example.com"; process.env.OWNER_TOOLS_EMAILS = " Tester@example.com ,";
  try {
    assert.deepEqual(["owner@example.com", "tester@example.com", "other@example.com", ""].map((e) => [seesOwnerTools(e), isAdminAccount(e)]),
      [[true, true], [true, false], [false, false], [false, false]]);
  } finally { process.env.ADMIN_EMAILS = before.ADMIN_EMAILS ?? ""; process.env.OWNER_TOOLS_EMAILS = before.OWNER_TOOLS_EMAILS ?? ""; }
});
