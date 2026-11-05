import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { mergeTransitFeeds, skipTransitRefresh, usableTransitFeed } from "./transitFeedHealth";
import { validateRecorderSearchPage, validateRecorderScrape } from "./recorderSearchValidation.mjs";
import { hasUsableRecorderCache, hasVerifiedRecorderSearch } from "../shared/recorderEvidence";

test("Metra-only startup is incomplete; retry is allowed and restores full coverage", () => {
  const partial = mergeTransitFeeds({ cta: [], metra: [] }, { cta: [], metra: ["Healy"] });
  assert.equal(partial.ready, false);
  assert.equal(skipTransitRefresh(partial.ready, 100, 101, 86400000, 1), false);
  const recovered = mergeTransitFeeds(partial, { cta: ["California", "56 Milwaukee"], metra: [] });
  assert.equal(recovered.ready, true);
  assert.deepEqual(recovered.metra, ["Healy"]);
});

test("failed refreshes retain both last usable agency feeds, and scheduled retries bypass freshness", () => {
  const previous = { cta: ["California"], metra: ["Healy"] };
  const retained = mergeTransitFeeds(previous, { cta: [], metra: [] });
  assert.deepEqual(retained.cta, previous.cta);
  assert.deepEqual(retained.metra, previous.metra);
  assert.equal(retained.ready, true);
  assert.equal(retained.completeRefresh, false);
  assert.equal(skipTransitRefresh(true, 100, 101, 86400000, 0), true);
  assert.equal(skipTransitRefresh(true, 100, 101, 86400000, 1), false);
});

test("CTA feed validation rejects missing rail, bus, mappings, and malformed coordinates", () => {
  const stop = { agency: "CTA", lat: 41.92, lon: -87.70, routes: ["Blue Line"], routeType: 1 };
  assert.equal(usableTransitFeed([stop], "CTA"), false);
  assert.equal(usableTransitFeed([stop, { ...stop, routeType: 3, routes: ["56 Milwaukee"] }], "CTA"), true);
  assert.equal(usableTransitFeed([stop, { ...stop, routeType: 3, routes: [] }], "CTA"), false);
  assert.equal(usableTransitFeed([{ ...stop, lat: NaN }], "CTA"), false);
});

const searchPage = {
  status: 200,
  url: "https://crs.cookcountyclerkil.gov/Search/ResultByPin?id1=13253200810000",
  pin: "13253200810000",
  body: "Search Results",
  headers: "View Doc Number Doc Recorded Doc Executed Doc Type",
};
test("Recorder rejects blocked pages, redirects, wrong PINs and unrecognized HTTP-200 pages", () => {
  assert.throws(() => validateRecorderSearchPage({ ...searchPage, status: 403 }), /HTTP 403/);
  assert.throws(() => validateRecorderSearchPage({ ...searchPage, body: "Sorry, you have been blocked" }), /blocked/);
  assert.throws(() => validateRecorderSearchPage({ ...searchPage, url: "https://crs.cookcountyclerkil.gov/Home/UnAuthorized" }), /redirected/);
  assert.throws(() => validateRecorderSearchPage({ ...searchPage, pin: "99999999999999" }), /requested PIN/);
  assert.throws(() => validateRecorderSearchPage({ ...searchPage, headers: "", body: "System maintenance" }), /not recognized/);
  assert.deepEqual(validateRecorderSearchPage(searchPage), { noResults: false });
});

test("only explicit, verified no-results searches may produce an empty successful response", () => {
  assert.deepEqual(validateRecorderSearchPage({ ...searchPage, headers: "", body: "Search Results: No records found" }), { noResults: true });
  assert.throws(() => validateRecorderScrape({ success: true, documents: [] }), /did not verify/);
  assert.throws(() => validateRecorderScrape({ success: true, searchVerified: true, documents: [] }), /confirmed empty/);
  assert.doesNotThrow(() => validateRecorderScrape({ success: true, searchVerified: true, documents: [], noResults: true }));
});

test("legacy empty caches are retried, not treated as clear title; verified history remains usable", () => {
  const empty = { scrapedAt: new Date(), documentsJson: [] };
  assert.equal(hasUsableRecorderCache(empty), false);
  assert.equal(hasVerifiedRecorderSearch({ scrapedAt: new Date(), documents: [], overallStatus: "clear" }), false);
  assert.equal(hasUsableRecorderCache({ ...empty, documentsJson: [{ documentNumber: "12345678" }] }), true);
  assert.equal(hasVerifiedRecorderSearch({ searchVerified: true, overallStatus: "clear", documents: [] }), true);
  assert.equal(hasVerifiedRecorderSearch({ searchVerified: true, searchFailed: true }), false);
  assert.equal(hasVerifiedRecorderSearch({ searchVerified: true, overallStatus: "unknown" }), false);
});

test("Recorder verification ships beside the child process in the published build", () => {
  assert.match(fs.readFileSync("script/build.ts", "utf8"), /cp\("server\/recorderSearchValidation\.mjs", "dist\/recorderSearchValidation\.mjs"\)/);
});
