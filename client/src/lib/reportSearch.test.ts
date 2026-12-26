import test from "node:test";
import assert from "node:assert/strict";
import { searchReport, snippet, type SearchEntry } from "./reportSearch";

const section = (sectionId: string, text: string): SearchEntry => ({ kind: "section", sectionId, text, section: text });
const inside = (kind: "part" | "content", sectionId: string, text: string, name: string): SearchEntry => ({ kind, sectionId, text, section: name });
const report = [
  section("ownership", "Ownership & Title"), inside("part", "ownership", "Title claims and court filings", "Ownership & Title"),
  section("rentalMarket", "Rental Market"), inside("part", "rentalMarket", "Asking rents nearby", "Rental Market"), inside("part", "rentalMarket", "Short-term rental", "Rental Market"),
  section("newBusinessLicenses", "New Businesses Nearby"), inside("content", "newBusinessLicenses", "Ann Sather 1819 W Division St Restaurant", "New Businesses Nearby"),
  section("schools", "Schools & Childcare"), inside("content", "schools", "Parents who apply first", "Schools & Childcare"),
];
const names = (query: string) => searchReport(report, query).results.map(entry => entry.text);

test("everyday words find the right section, its own name first", () => {
  assert.deepEqual(names("rent"), ["Rental Market", "Asking rents nearby", "Short-term rental"]);
  assert.deepEqual(names("foreclosure"), ["Title claims and court filings", "Ownership & Title"]);
  assert.deepEqual(names("daycare"), ["Schools & Childcare"]);
});

test("the report's own words are found, and words inside other words are not", () => {
  assert.deepEqual(names("ann sather"), ["Ann Sather 1819 W Division St Restaurant"]);
  assert.ok(!names("rent").includes("Parents who apply first"));
  assert.deepEqual(names("ownership and title"), ["Ownership & Title"]);
  assert.deepEqual(names("zzz"), []);
});

test("an empty search lists the sections, and many matches in one section are counted, not dumped", () => {
  assert.equal(names("").length, 4);
  const many = Array.from({ length: 9 }, (_, i) => inside("content", "news", `Bakery number ${i}`, "In the News"));
  const { results, more } = searchReport(many, "bakery");
  assert.deepEqual([results.length, more], [3, 6]);
});

test("a long line is cut around the match", () => {
  const text = `${"word ".repeat(60)}bakery ${"word ".repeat(60)}`;
  assert.match(snippet(text, "bakery"), /^….*bakery.*…$/);
});
