import assert from "node:assert/strict";
import test from "node:test";
import { historicRecord, isoDate, lookupHistoricStatus, namesAddress, type Fetcher } from "./historicStatus";
import { demolitionDelay, historicBadge, historicFacts, historicTakeaway } from "../shared/historicStatus";
import { countyStreet } from "./countyStreet";

const AT = { lat: 41.9, lon: -87.7 };
/** A box in meters east and north of the test point. */
const box = (x1: number, y1: number, x2: number, y2: number, properties: Record<string, any> = {}): any => {
  const p = (x: number, y: number) => [AT.lon + x / 82_900, AT.lat + y / 111_200];
  return { type: "Feature", properties, geometry: { type: "Polygon", coordinates: [[p(x1, y1), p(x2, y1), p(x2, y2), p(x1, y2), p(x1, y1)]] } };
};
const LOT = box(-4, -19, 4, 19);
const city = (layers: Record<string, any[] | Error>): Fetcher => async (url) => {
  const id = url.includes("2u8t-236p") ? "survey" : url.match(/MapServer\/(\d)\//)![1];
  const answer = layers[id] ?? [];
  if (answer instanceof Error) throw answer;
  return { features: answer };
};
const look = (layers: Record<string, any[] | Error>, lot: any = LOT, address = "2158 W Ohio St, Chicago, IL") =>
  lookupHistoricStatus(AT, address, city(layers), async () => ({ at: AT, lot }));
const rated = (low: string, extra = {}) => ({ color: "Orange", low_addr: low, high_addr: low, direction: "W", street_name: "OHIO", street_type: "ST", decade: "1890", demolished: "N", ...extra });
const LANDMARK = { NAME: "Test House", ID: "L-1", ADDRESS: "2158 W. Ohio Street", DATE_BUILT: "1891", ARCHITECT: "Unknown", LANDMARK: "9/3/2026", PENDING: "No" };

test("a landmark that is also in the survey is still reported as a landmark, and has no demolition delay", async () => {
  const h = await look({ 5: [box(-4, -19, 4, 19, LANDMARK)], survey: [box(-3, -5, 3, 10, rated("2158"))] });
  assert.equal(h.landmark.status, "yes");
  assert.equal(h.landmark.items[0].designated, "2026-09-03");
  assert.equal(h.survey.items[0].color, "Orange");
  assert.equal(demolitionDelay(h), false);
  assert.equal(historicBadge(h), "CHICAGO LANDMARK");
  assert.deepEqual(historicRecord(h).isOfficialLandmark, true);
});

test("a rated building on the lot counts, and the house next door does not", async () => {
  const mine = await look({ survey: [box(-3, -5, 3, 10, rated("2158"))] });
  assert.equal(demolitionDelay(mine), true);
  assert.match(historicTakeaway(mine), /Orange-rated/);
  // The neighbor's outline is drawn a meter over the lot line.
  const next = await look({ survey: [box(3, -5, 10, 10, rated("2156"))] });
  assert.equal(next.survey.status, "no");
  assert.equal(demolitionDelay(next), false);
});

test("a landmark district needs the lot inside it, and replaces the demolition delay", async () => {
  const survey = [box(-3, -5, 3, 10, rated("2158"))];
  const inside = await look({ survey, 6: [box(-200, -200, 200, 200, { NAME: "Ukrainian Village District", NUMBER_: "HD-29", DATE_: 1039000000000 })] });
  assert.equal(inside.district.status, "yes");
  assert.equal(demolitionDelay(inside), false);
  assert.match(historicFacts(inside)[0], /Ukrainian Village District/);
  const across = await look({ survey, 6: [box(3.5, -200, 200, 200, { NAME: "Ukrainian Village District" })] });
  assert.equal(across.district.status, "no");
});

test("a list that fails is unknown, never no", async () => {
  const h = await look({ survey: [box(-3, -5, 3, 10, rated("2158"))], 5: new Error("down") });
  assert.equal(h.landmark.status, "unknown");
  assert.equal(demolitionDelay(h), null);
  assert.equal(historicRecord(h).isOfficialLandmark, null);
  assert.match(historicTakeaway(await look({ 8: new Error("down") })), /could not be checked/);
});

test("without a lot, the City's own address decides, and an unexplained outline stays open", async () => {
  const named = await look({ survey: [box(30, -5, 40, 10, rated("2150", { high_addr: "2160" }))] }, null);
  assert.equal(named.survey.status, "yes");
  // Another number on the same street is another building; a cross-street address might be this one's other door.
  assert.equal((await look({ survey: [box(10, -5, 20, 10, rated("2140"))] }, null)).survey.status, "no");
  assert.equal((await look({ survey: [box(10, -5, 20, 10, rated("601", { direction: "N", street_name: "LEAVITT" }))] }, null)).survey.status, "unknown");
  assert.equal((await look({}, null)).survey.status, "no");
});

test("the county PIN is asked for a lot only when the first look leaves a question", async () => {
  let asked = 0;
  const finder = async () => ({ at: AT, lot: null, byPin: async () => { asked++; return LOT; } });
  await lookupHistoricStatus(AT, "2158 W Ohio St", city({}), finder);
  assert.equal(asked, 0);
  const h = await lookupHistoricStatus(AT, "2158 W Ohio St", city({ survey: [box(-3, -5, 3, 10, rated("601", { direction: "N", street_name: "LEAVITT" }))] }), finder);
  assert.deepEqual([asked, h.survey.status], [1, "yes"]);
});

test("a lot drawn somewhere else cannot hide the building the City lists at this address", async () => {
  const seen: string[] = [];
  const get: Fetcher = async (url) => { seen.push(url); return { features: [] }; };
  await lookupHistoricStatus(AT, "2158 W Ohio St", get, async () => ({ at: AT, lot: box(400, 0, 410, 30) }));
  const [west] = new URL(seen.find((u) => u.includes("MapServer/5"))!).searchParams.get("geometry")!.split(",").map(Number);
  assert.ok(west < AT.lon);
});

test("a National Register district is told apart from a listed building", async () => {
  const h = await look({ 8: [box(-200, -200, 200, 200, { NAME: "Logan Square Boulevards", TYPE_MAIN: "2:NR - District" })] });
  assert.equal(historicRecord(h).register!.place, "district");
  const hall = await look({ 8: [box(-4, -19, 4, 19, { NAME: "Hall", TYPE_MAIN: "3: (National Historic Landmark) - Individual Property" })] });
  assert.deepEqual([historicRecord(hall).register!.place, hall.register.items[0].nationalLandmark], ["building", true]);
});

test("a demolished building is marked, and gives no rating or delay", async () => {
  const h = await look({ survey: [box(-3, -5, 3, 10, rated("2158", { demolished: "Y" }))] });
  assert.equal(demolitionDelay(h), false);
  assert.match(historicFacts(h)[0], /marked demolished/);
});

test("reads the City's address text and dates", () => {
  const names = (text: string, address: string) => namesAddress(text, countyStreet(`${address}, Chicago, IL`));
  assert.ok(names("108 W Germania Place / 1538-1542 N. Clark St.", "1540 N Clark St"));
  assert.ok(names("1538-42 N. Clark St.", "1542 N Clark St"));
  assert.ok(!names("1538-1542 N. Clark St.", "1541 N Clark St"));
  assert.ok(!names("1538-1542 S. Clark St.", "1540 N Clark St"));
  assert.ok(names("3335 W 63RD ST", "3335 W 63rd St"));
  assert.ok(!names("3335 W 63RD PL", "3335 W 63rd St"));
  assert.ok(names("4237 S DR MARTIN LUTHER DR", "4237 S King Dr"));
  assert.ok(names("4237 S Dr. Martin Luther King Jr. Dr.", "4237 S Dr Martin Luther King Jr Dr"));
  // South Shore is the street's own name, not a direction.
  assert.ok(names("7059 South Shore Dr", "7059 S South Shore Dr"));
  assert.ok(!names("7059 South Halsted St", "7059 S South Shore Dr"));
  assert.equal(isoDate(1039000000000), "2002-12-04");
  assert.equal(isoDate("Null"), null);
});
