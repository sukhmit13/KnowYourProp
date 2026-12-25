import assert from "node:assert/strict";
import test from "node:test";
import { filedCondoAddress, filedParcels, mainParcels, matchAddress } from "./addressMatcher";
import { countyStreet } from "./countyStreet";

type Answers = Record<string, unknown>;
async function match(address: string, answers: Answers, point?: [number, number]) {
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: any) => {
    // The county's file has nothing under the address that was typed.
    if (String(url).includes("prop_address_full+in")) return new Response("[]");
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

test("with two lots at one address, the one with the building is read", async () => {
  const original = globalThis.fetch;
  const pick = async (first: string, second: string, house?: string) => {
    globalThis.fetch = (async () => new Response(JSON.stringify([{ pin: PIN, class: first }, { pin: "17031000020000", class: second }]))) as typeof fetch;
    return (await mainParcels([PIN, "17031000020000"], pin => pin, pin => pin === house)).map(pin => pin[9]);
  };
  try {
    assert.deepEqual(await pick("241", "211"), ["2"]);
    assert.deepEqual(await pick("203", "100", "17031000020000"), ["1"], "a vacant lot marked HSE does not win");
    assert.deepEqual(await pick("203", "211", "17031000020000"), ["2"]);
    assert.deepEqual(await pick("203", "211"), ["1", "2"]);
  } finally { globalThis.fetch = original; }
});

test("a nearby number is never an answer", async () => {
  assert.equal(await match("148 S California Ave, Chicago, IL", {}), null);
});

test("a house and its side lot at one address are both found, and a retired PIN is kept apart", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: any) => new Response(JSON.stringify(String(url).includes("pabr-t5kh")
    ? [{ pin: "16123160010000" }, { pin: "16123160020000" }]
    : [{ pin: "16123160010000", prop_address_full: "2825 W WALNUT ST", year: "2026" }, { pin: "16123160020000", prop_address_full: "2825 W WALNUT ST HSE", year: "2026" },
       { pin: "16123160990000", prop_address_full: "2825 W WALNUT ST", year: "2012" }]))) as typeof fetch;
  try {
    const found = await filedParcels(countyStreet("2825 W Walnut St")!);
    assert.deepEqual(found.now.map(row => row.pin), ["16123160010000", "16123160020000"]);
    assert.deepEqual(found.former, [{ pin: "16123160990000", year: 2012 }]);
  } finally { globalThis.fetch = original; }
});
