import test from "node:test";
import assert from "node:assert/strict";
import { newestReportCard, readRatings, stateRatings } from "./schoolRatings";
import { ratingText } from "../shared/schoolRating";

test("the newest yearly file is found under either of its names", () => {
  const link = (f: string) => `<a href="/_layouts/Download.aspx?SourceUrl=/Documents/${f}">`;
  assert.deepEqual(newestReportCard(link("2025-Report-Card-Public-Data-Set.xlsx") + link("2026-RC-Public-Data-Set.xlsx") + link("2027-Teacher-Data-Set.xlsx")), { year: 2026, path: "/Documents/2026-RC-Public-Data-Set.xlsx" });
  assert.equal(newestReportCard("<p>nothing</p>"), null);
});

test("only Chicago schools are read, and an unrated school is not given a rating", () => {
  const strings = ["RCDTS", "Summative Designation", "15-016-2990-25-0001", "Exemplary", "15-016-2990-25-0002", "Dually Designated", "15-016-2990-25-0003", "05-016-1700-02-2001"];
  const c = (ref: string, s: number) => `<c r="${ref}" t="s"><v>${s}</v></c>`;
  const sheet = Buffer.from(`<sheetData><row r="1">${c("A1", 0)}${c("K1", 1)}</row><row r="2">${c("A2", 2)}<c r="B2"/>${c("K2", 3)}</row><row r="3">${c("A3", 4)}${c("K3", 5)}</row><row r="4">${c("A4", 6)}</row><row r="5">${c("A5", 7)}${c("K5", 3)}</row></sheetData>`);
  assert.deepEqual(readRatings(sheet, strings), { "15-016-2990-25-0001": "Exemplary", "15-016-2990-25-0002": "Two ratings", "15-016-2990-25-0003": null });
  assert.throws(() => readRatings(Buffer.from(`<row r="1">${c("A1", 0)}</row>`), strings), /columns/);
});

test("not matched, not rated and rated twice each read differently", () => {
  assert.equal(new Set([undefined, null, "Two ratings" as const, "Commendable" as const].map(ratingText)).size, 4);
});

test("the list that ships with the site pairs over 600 schools, each once", () => {
  const list = stateRatings()!;
  assert.ok(list.year >= 2026 && list.byCps.size > 600);
  assert.ok(Array.from(list.byCps.values()).filter(Boolean).length > 550);
});
