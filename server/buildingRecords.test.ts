import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { cityAddress, fetchBuildingRecords, permitDigits, readHearingCases, scofflawCovers } from "./permits";

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });

test("addresses are looked up the way the City spells them", () => {
  assert.deepEqual(cityAddress("965 W 18th Pl, Chicago, IL 60608"), { number: "965", direction: "W", type: "PL", names: ["18TH"] });
  assert.ok(cityAddress("5110 S King Dr, Chicago")!.names.includes("DR MARTIN L KING JR"));
  assert.ok(cityAddress("5110 S Dr Martin Luther King Jr Drive, Chicago")!.names.includes("DR MARTIN L KING JR"));
  assert.deepEqual(cityAddress("4600 N Kingsbury St")!.names, ["KINGSBURY"]);
  assert.ok(cityAddress("700 N LaSalle Dr")!.names.includes("LA SALLE"));
  assert.deepEqual(cityAddress("3400 W Saint Louis Ave")!.names, ["ST LOUIS"]);
  assert.equal(cityAddress("3525 N Broadway, Chicago")!.type, null);
});
test("scofflaw ranges cover their own side of the street only", () => {
  const at = (a: string) => cityAddress(a)!;
  assert.ok(scofflawCovers("7000-7010 S SANGAMON ST", at("7004 S Sangamon St")));
  assert.ok(!scofflawCovers("7000-7010 S SANGAMON ST", at("7005 S Sangamon St")));
  assert.ok(!scofflawCovers("7000-7010 S SANGAMON ST", at("7004 N Sangamon St")));
});
test("a hearing case repeats its fine on every row, so it is never added up", () => {
  const [c] = readHearingCases([1, 2, 3].map(id => ({ id, docket_number: "25A", imposed_fine: "10500", case_disposition: "Liable", hearing_date: "2025-07-01T00:00", violation_date: "6111-12-01T09:00", violation_code: `06301${id}`, violation_description: `V${id}` })));
  assert.deepEqual(c.cited[0], { code: "063011", date: "6111-12-01" });
  assert.deepEqual([c.fine, c.disposition, c.violations.length, c.violationDate], [{ low: 10500, high: 10500 }, "Liable", 3, null]);
});
test("a failed lookup is an error, never an empty record", async () => {
  globalThis.fetch = (async (url: any) => String(url).includes("ydr8-5enu") ? new Response("[]") : new Response("down", { status: 503 })) as any;
  const r = await fetchBuildingRecords("1 N Failure St, Chicago");
  assert.equal((r.permits as any).apiError, undefined);
  assert.equal((r.violations as any).apiError, true);
  assert.equal(r.hearings, null); assert.equal(r.scofflaw, null);
});
test("a permit filed under another address of the lot is found by its parcel number, once", async () => {
  const row = (id: string, street_number: string) => ({ id, permit_: id, street_number, street_direction: "N", street_name: "PINTEST ST", issue_date: "2020-01-01" });
  globalThis.fetch = (async (url: any) => {
    const u = decodeURIComponent(String(url).replace(/\+/g, " "));
    return new Response(JSON.stringify(!u.includes("ydr8-5enu") ? [] : u.includes("pin_list like '%1707117024%'") ? [row("a", "10"), row("b", "12")] : [row("a", "10")]));
  }) as any;
  const { permits } = await fetchBuildingRecords("10 N Pintest St, Chicago", ["17-07-117-024-0000"]);
  const all = [...permits.permits, ...permits.olderPermits!];
  assert.deepEqual(all.map(p => [p.id, p.filedAt]).sort(), [["a", undefined], ["b", "12 N PINTEST ST"]]);
});
test("county permits fill gaps without repeating the City's", async () => {
  assert.equal(permitDigits("875213"), permitDigits("100875213"));
  const city = (id: string, permit_: string) => ({ id, permit_, street_number: "20", street_direction: "N", street_name: "COUNTYTEST ST", issue_date: "2021-01-01", permit_status: "ACTIVE" });
  globalThis.fetch = (async (url: any) => {
    const u = decodeURIComponent(String(url).replace(/\+/g, " "));
    const rows = u.includes("6yjf-dfxs") ? ["875213", "100947227", "101029607"].map(local_permit_number => ({ local_permit_number, date_issued: "2022-01-01", amount: "9000", work_description: "ROOF" }))
      : !u.includes("ydr8-5enu") ? [] : u.includes("permit_ IN") ? [city("w", "W100947227")] : u.includes("pin_list like") ? [] : [city("a", "100875213")];
    return new Response(JSON.stringify(rows));
  }) as any;
  const { permits } = await fetchBuildingRecords("20 N Countytest St, Chicago", ["17071170990000"]);
  const all = [...permits.permits, ...permits.olderPermits!];
  assert.deepEqual(all.map(p => [p.permitNumber, !!p.fromCounty, p.status]).sort(), [["100875213", false, "ACTIVE"], ["101029607", true, ""], ["W100947227", false, "ACTIVE"]]);
});
test("the parcel number is the control: a neighbor's permit is left out, a disagreement at this address is said, a typo changes nothing", async () => {
  const row = (id: string, street_number: string, pin_list?: string) => ({ id, permit_: id, street_number, street_direction: "N", street_name: "CONTROL ST", issue_date: "2020-01-01", pin_list });
  globalThis.fetch = (async (url: any) => {
    const u = decodeURIComponent(String(url).replace(/\+/g, " "));
    const rows = u.includes("3723-97qp") ? [{ pin10: "2010306012", prop_address_full: "34 N CONTROL ST" }] : !u.includes("ydr8-5enu") || u.includes("pin_list like") ? []
      : u.includes("'30'") ? [row("neighbor", "30", "2010306012"), row("mine", "30", "2010306012 | 2010306060"), row("blank", "30")]
      : [row("disagrees", "10", "2010306012"), row("typo", "10", "2502038000"), row("zeros", "10", "0000000000")];
    return new Response(JSON.stringify(rows));
  }) as any;
  const { permits } = await fetchBuildingRecords("10 N Control St, Chicago", ["20103060600000"], Promise.resolve(["30 N Control St"]));
  const all = [...permits.permits, ...permits.olderPermits!];
  assert.deepEqual(all.map(p => [p.id, p.otherParcel?.pin]).sort(), [["blank", undefined], ["disagrees", "20-10-306-012"], ["mine", undefined], ["typo", undefined], ["zeros", undefined]]);
});
