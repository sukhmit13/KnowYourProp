import assert from "node:assert/strict";
import test from "node:test";
import { appealLines, openPastYears } from "../shared/appealComps";
import { findPtabCases, type Page } from "./ptab";

const PIN = "10000000000000", DASH = "10-00-000-000-0000";
const row = (docket: string) => `<tr><td><a href="property.asp?docketno=${docket.slice(2)}">${DASH}   </a></td><td>${docket}</td><td>Sample Name</td></tr>`;
const detail = (board: string, state: string | null, closed: string, reason: string) => `<h4>PIN No:</h4><td>${DASH}</td><h4>BOR Total:</h4><td>${board}</td><h4>Appellant Total:</h4><td>1</td>${state ? `<h4>PTAB Total:</h4><td>${state}</td>` : ""}<h4>Close Date:</h4><td>${closed}</td><h4>Reason Closed:</h4><td>${reason}</td><h4>Hearing Status:</h4>`;
const state: Page = async (path) => {
  const html = path.startsWith("PropertyPIN") ? `<h3>Filings For Property ${DASH}</h3>${row("2020-00001")}${row("2025-00002")}` : path.includes("2020-00001") ? detail("12,081", "7,854", "7/6/2024", "Stipulation") : detail("9,844", null, "", "");
  return { status: 200, location: "", html };
};

test("each case is read for this PIN, newest first, without a name", async () => {
  const cases = await findPtabCases(PIN, state);
  assert.deepEqual(cases, [
    { taxYear: 2025, docket: "2025-00002", boardTotal: 9844, stateTotal: null, closed: null, reason: null },
    { taxYear: 2020, docket: "2020-00001", boardTotal: 12081, stateTotal: 7854, closed: "2024-07-06", reason: "Stipulation" },
  ]);
  assert.doesNotMatch(JSON.stringify(cases), /Sample/);
});

test("no case on file is an answer, while a refusal or a changed page is not", async () => {
  assert.deepEqual(await findPtabCases(PIN, async () => ({ status: 302, location: `Error.asp?PropPIN=X${DASH}`, html: "" })), []);
  await assert.rejects(findPtabCases(PIN, async () => ({ status: 403, location: "", html: "" })));
  await assert.rejects(findPtabCases(PIN, async () => ({ status: 302, location: "/login", html: "" })));
  await assert.rejects(findPtabCases(PIN, async () => ({ status: 200, location: "", html: "Down for maintenance" })));
});

test("a year at the State is not offered as a past-year request, and an outage is not called none", async () => {
  const past = [2025, 2024].map((year) => ({ year, answer: "case" as const, perSqft: 140, middlePerSqft: 90, neighborsWon: 2, reviewed: null }));
  const found: any = { skipped: "condo", past, ptab: await findPtabCases(PIN, state) };
  assert.deepEqual(openPastYears(found).map((y) => y.year), [2024]);
  assert.match(appealLines(found).join(" "), /still open/);
  assert.match(appealLines({ ...found, ptab: null }).join(" "), /Do not say there are none/);
});
