import assert from "node:assert/strict";
import test from "node:test";
import { firstGeocodeMatch } from "./utils/geocodeFallback";
import { geocodingErrorMessage } from "../client/src/lib/geocodingErrors";

test("Census timeouts and HTTP errors do not skip the backup geocoder", async () => {
  const attempted: string[] = [];
  const failures: string[] = [];
  const result = await firstGeocodeMatch([
    { name: "Census geographies", lookup: async () => {
      attempted.push("geographies");
      throw new Error("Census API error: Bad Gateway");
    } },
    { name: "Census locations", lookup: async () => {
      attempted.push("locations");
      throw new Error("The operation was aborted due to timeout");
    } },
    { name: "backup", lookup: async () => {
      attempted.push("backup");
      return { address: "1229 W RANDOLPH ST, CHICAGO, IL 60607" };
    } },
  ], () => true, name => failures.push(name));
  assert.equal(result?.address, "1229 W RANDOLPH ST, CHICAGO, IL 60607");
  assert.deepEqual(attempted, ["geographies", "locations", "backup"]);
  assert.deepEqual(failures, ["Census geographies", "Census locations"]);
});

test("empty matches retry, successful matches stop without calling other providers", async () => {
  const result = await firstGeocodeMatch([
    { name: "empty", lookup: async () => ({ matches: [] as number[] }) },
    { name: "abbreviated", lookup: async () => ({ matches: [1] }) },
    { name: "unused", lookup: async () => { assert.fail("must stop after a match"); } },
  ], value => value.matches.length > 0);
  assert.deepEqual(result, { matches: [1] });
});

test("unmatched addresses stay unknown instead of inventing a result", async () => {
  assert.equal(await firstGeocodeMatch([
    { name: "empty", lookup: async () => null },
  ], () => true), null);
});

test("lookup errors preserve the reason rather than blaming address format", () => {
  assert.equal(geocodingErrorMessage(400, { message: "Census API error: Bad Gateway" }), "Census API error: Bad Gateway");
  assert.equal(geocodingErrorMessage(400, { message: "Address not found." }), "Address not found.");
  assert.equal(geocodingErrorMessage(503, {}), "We couldn't look up this address right now. Please try again.");
  assert.equal(geocodingErrorMessage(400, null), "We couldn't look up this address right now. Please try again.");
  assert.equal(geocodingErrorMessage(429, {}), "Too many requests. Please wait a moment.");
});
