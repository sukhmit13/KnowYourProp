import assert from "node:assert/strict";
import test from "node:test";
import { lookupOfficialAreas } from "./officialAreas";
import { inOpportunityZone, parkingRelief, tifLabel } from "../shared/officialAreas";

const day = new Date("2026-12-25T12:00:00Z");
const source = (over: Record<string, any> = {}) => async (url: string) => {
  for (const [part, value] of Object.entries(over)) if (url.includes(part)) { if (value instanceof Error) throw value; return value; }
  if (url.includes("sharing/rest")) return { title: "Qualified Census Tracts 2027" };
  if (url.includes("eejr-xtfb") || url.includes("bqx3-yhry")) return [];
  if (url.includes("identify")) return { results: [] };
  return { features: [] };
};
const hit = { features: [{ attributes: { GEOID: "17031222500" } }] };

test("an outage is unknown, never no", async () => {
  const a = await lookupOfficialAreas(41.9, -87.7, async () => { throw new Error("down"); }, day);
  assert.deepEqual([a.oz1, a.oz2, a.qct, a.dda, a.tif, a.register, a.transit].map((x) => x.status), Array(7).fill("unknown"));
  assert.equal(inOpportunityZone(a), null);
  assert.equal(tifLabel(a), "Couldn't check");
});
test("the list year comes from HUD's title, not its address", async () => {
  const a = await lookupOfficialAreas(41.9, -87.7, source({ QUALIFIED_CENSUS: hit }), day);
  assert.equal(a.qct.status, "yes"); assert.match(a.qct.source, /2027 list/); assert.match(a.qct.detail!, /after December 31, 2026/);
});
test("expired and repealed TIF districts do not count", async () => {
  const tif = async (row: object, on = day) => (await lookupOfficialAreas(41.9, -87.7, source({ "eejr-xtfb": [row] }), on)).tif.status;
  const row = { name: "47th/Halsted", expiration: "2026-12-31T00:00:00.000" };
  assert.equal(await tif(row), "yes");
  assert.equal(await tif(row, new Date("2027-01-02T12:00:00Z")), "no");
  assert.equal(await tif({ ...row, repealed_d: "2020-01-01" }), "no");
});
test("both rounds of Opportunity Zones count, with their dates", async () => {
  const second = await lookupOfficialAreas(41.9, -87.7, source({ OpportunityZones2: hit }), day);
  assert.equal(inOpportunityZone(second), true); assert.match(second.oz2.detail!, /January 1, 2027/);
  const old = await lookupOfficialAreas(41.9, -87.7, source({ "Opportunity_Zones/": hit }), new Date("2029-01-02"));
  assert.equal(inOpportunityZone(old), false);
});
test("parking relief depends on CTA or bus service and on downtown", async () => {
  const at = async (...ids: number[]) => parkingRelief((await lookupOfficialAreas(41.9, -87.7,
    source({ identify: { results: ids.map((layerId) => ({ layerId, attributes: { Street_nam: "Milwaukee Ave" } })) } }), day)).transit);
  assert.equal(await at(13, 14), "No parking minimum");
  assert.match((await at(24))!, /50%/); assert.match((await at(10, 13))!, /50%/); assert.equal(await at(), null);
});

test("the register check prefers a listed building, then a district, then a close neighbor", async () => {
  const at = async (...rows: object[]) => (await lookupOfficialAreas(41.9, -87.7, source({ "bqx3-yhry": rows }), day)).register;
  const hall = { name: "Hall", type_main: "1: NR - Individual Property" }, square = { name: "Square", type_main: "2:NR - District" };
  assert.equal((await at({ ...square, meters: "0" }, { ...hall, meters: "0" })).place, "building");
  assert.equal((await at({ ...square, meters: "0" }, { ...hall, meters: "12" })).place, "district");
  const near = await at({ ...hall, meters: "12" });
  assert.deepEqual([near.status, near.place, near.name], ["no", "nearby", "Hall"]);
  assert.equal((await at({ ...hall, meters: "272" })).place, undefined);
});
