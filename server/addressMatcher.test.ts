import assert from "node:assert/strict";
import test from "node:test";
import { filedCondoAddress, matchAddress } from "./addressMatcher";

type Answers = Record<string, unknown>;
async function match(address: string, answers: Answers, point?: [number, number]) {
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: any) => {
    const key = Object.keys(answers).find(part => String(url).includes(part));
    return new Response(JSON.stringify(key ? answers[key] : String(url).includes("arcgis") ? { candidates: [], features: [] } : []));
  }) as typeof fetch;
  try { return await matchAddress(address, ...(point ?? [])); } finally { globalThis.fetch = original; }
}
const PIN = "17031000010000";

test("a corner lot's second address reaches the lot, whatever address it is filed under", async () => {
  const found = await match("1555 N State Pkwy, Chicago, IL", {
    "78yw-iddh": [{ pin: PIN, cmpaddabrv: "1555 N STATE PKWY" }],
    "pabr-t5kh": [{ pin: PIN, class: "EX" }],
    "3723-97qp": [{ pin: PIN, prop_address_full: "1526 N ASTOR ST", year: "2026" }],
  });
  assert.deepEqual(found, { pin: PIN, how: "listed", condo: false, filedAs: "1526 N ASTOR ST" });
});

test("an address missing from the file is placed on the lot it stands on", async () => {
  const found = await match("1555 N State Pkwy, Chicago, IL", {
    "MapServer/1": { features: [{ attributes: { PIN14: PIN } }] },
    "pabr-t5kh": [{ pin: PIN, class: "EX" }],
  }, [41.9, -87.6]);
  assert.equal(found?.how, "lot");
  assert.equal(found?.pin, PIN);
});

test("a retired PIN is never returned, and a condo asks for its unit", async () => {
  const listed = { "78yw-iddh": [{ pin: PIN, cmpaddabrv: "1555 N STATE PKWY" }] };
  assert.equal(await match("1555 N State Pkwy, Chicago, IL", listed), null);
  const condo = await match("1555 N State Pkwy 2, Chicago, IL", {
    ...listed, "pabr-t5kh": [{ pin: "17031000011001", class: "299" }],
    "3723-97qp": [{ pin: "17031000011001", prop_address_full: "1526 N ASTOR ST 1", year: "2026" }],
  });
  assert.equal(condo?.condo, true);
  assert.equal(filedCondoAddress(condo!, "1555 N State Pkwy 2, Chicago, IL"), "1526 N ASTOR ST UNIT 2, Chicago, IL");
});

test("a nearby number is only ever labeled as nearby, on the same side of the street", async () => {
  const found = await match("148 S California Ave, Chicago, IL", {
    "3723-97qp": [{ pin: "16131110350000", prop_address_full: "134 S CALIFORNIA AVE", year: "2026" }],
  });
  assert.equal(found?.how, "neighbor");
  assert.equal(found?.filedAs, "134 S CALIFORNIA AVE");
});
