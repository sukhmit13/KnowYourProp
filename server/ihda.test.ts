import assert from "node:assert/strict";
import test from "node:test";
import { ihdaCard, ihdaFor, readLimits, readPrograms, readTracts, type IhdaHere } from "./ihda";
import { ruleOut } from "../shared/incentiveRules";

const id = (n: number) => `0000000${n}-0000-4000-8000-000000000000`;
const page = (rows: object[], text = "") => `<p>${text}</p><script>{"list":{${rows.map((r, i) => `"${id(i)}":${JSON.stringify(r)}`).join(",")}}}</script>`;
const program = (title: string, most: number, status = "Active", who = "1st time and repeat buyers.") => ({
  title, dpAmaxInt: most, programType: "Deferred", assistanceAmt: `5% up to $${most}`, termLengthText: "30 years", homebuyerStatus: who, programStatus: [status], note: 'a } brace and a " quote',
});
const limit = (limit_type: string, add: number, counties_list = "Cook, Will") => ({
  limit_type, counties_list, income_general: 170000, income_access_home_1_2: 120000 + add, income_access_home_3_plus: 140000 + add,
  pp_gen_1: 600000 + add, pp_gen_2: 800000 + add, pp_ah_1: 500000 + add, pp_ah_2: 700000 + add,
});

test("only open programs are read, largest first, and an unreadable one stops the refresh", () => {
  const read = readPrograms(page([program("Small", 6000), program("Shut", 9000, "Closed"), program("Big", 15000, "Active", "1st time homebuyers only.")]));
  assert.deepEqual(read.map((p) => [p.name, p.firstTimeOnly]), [["Big", true], ["Small", false]]);
  assert.throws(() => readPrograms(page([])));
  assert.throws(() => readPrograms(page([{ ...program("Odd", 5000), programType: "Something new" }])));
});

test("the limits are Cook County's, and a missing or doubled set stops the refresh", () => {
  const rows = [limit("Targeted", 90000), limit("Non-Targeted", 0), limit("Non-Targeted", 5, "Sangamon")];
  const read = readLimits(page(rows, "Effective on reservations dated <b>07/01/2026</b>"));
  assert.equal(read.effective, "07/01/2026");
  assert.deepEqual([read.limits.targeted.price, read.limits.other.homePrice], [[690000, 890000], [500000, 700000]]);
  assert.throws(() => readLimits(page(rows.slice(1))));
  assert.throws(() => readLimits(page([...rows, limit("Targeted", 1)])));
});

test("a short or unreadable map never replaces the list", () => {
  const rows = Array.from({ length: 1331 }, (_, i) => ({ GEOID: `17031${String(i).padStart(6, "0")}`, HO_Target: i < 300 ? "TARGETED" : "NOT TARGETED" }));
  assert.equal(readTracts(rows).targeted_geoids.length, 300);
  assert.throws(() => readTracts(rows.slice(0, 900)));
  assert.throws(() => readTracts([...rows, { GEOID: "17031999999", HO_Target: null }]));
});

test("the card answers targeted area, price and first-time buyer for this address", () => {
  const { limits } = readLimits(page([limit("Targeted", 90000), limit("Non-Targeted", 0)]));
  const programs = readPrograms(page([program("Home", 15000, "Active", "1st time homebuyers only."), program("Other", 7500)]));
  const say = (targeted: boolean | null, homes: number | null) => JSON.stringify(ihdaCard({ programs, limits, effective: null, targeted } as IhdaHere, homes));
  assert.match(say(true, 1), /is in one of IHDA's targeted areas.*\$690,000, or \$590,000 for Home.*Not at this address/);
  assert.match(say(false, 2), /is not in one.*two-unit building can cost is \$800,000, or \$700,000 for Home.*Only for Home/);
  assert.match(say(false, 1), /Home: 5% up to \$15000, due after 30 years at the latest\. First-time buyers only.*Other: [^"]*First-time and repeat buyers/);
  assert.doesNotMatch(say(true, 1), /First-time buyers only/);
  const doors = ihdaCard({ programs: [{ name: "Opening Doors", amount: "Flat $9,000", most: 9000, kind: "Forgivable", term: "5 years", firstTimeOnly: false }], limits, effective: null, targeted: false }, 1);
  assert.deepEqual([doors.detailColumns[0].head, doors.detailColumns[0].items[0], doors.detailColumns[0].items.at(-1)],
    ["Forgiven if you stay", "Opening Doors: $9,000, forgiven over 5 years. First-time and repeat buyers.", "Opening Doors is forgiven a little each month. Leave halfway and you repay $4,500."]);
  assert.match(say(null, null), /could not tell.*\$600,000, or \$690,000 in a targeted area/);
});

test("IHDA stops at two homes, and an unknown tract is never called untargeted", () => {
  const buyer = { role: "owner_primary", transactionType: "purchasing", projectType: "Multi-Unit Residential", projectCategory: "Household Living" };
  assert.ok(ruleOut("ihdaccess", { ...buyer, unitCount: 3 }));
  assert.ok(!ruleOut("ihdaccess", { ...buyer, projectType: "Two-Flat", unitCount: 2 }));
  assert.equal(ihdaFor(null)!.targeted, null);
  assert.equal(ihdaFor("17031000000")!.targeted, null);
});
