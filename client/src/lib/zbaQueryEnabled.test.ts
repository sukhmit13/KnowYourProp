import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const pageSource = readFileSync(new URL("../pages/RunDetail.tsx", import.meta.url), "utf8");

// Evaluate the actual page gate without mounting the full, authenticated report.
const expression = pageSource.match(/const requiresZoningChange = ([^;]+);/)?.[1];
assert.ok(expression, "missing requiresZoningChange gate");
const gate = (compatibility: unknown) => new Function("effectiveCompatibility", `return (${expression});`)(compatibility);

test("ward filings load only when the use needs a hearing or a rezoning", () => {
  for (const none of [null, undefined, { permission: "permitted" }, { permission: "conditional" }]) assert.equal(gate(none), false);
  for (const permission of ["special_use", "not_allowed"]) assert.equal(gate({ permission }), true);
});

test("a use the special district prohibits is not sent to a zoning attorney", () => {
  assert.equal(gate({ permission: "not_allowed", prohibitedBy: "Milwaukee Avenue Special Character Overlay District" }), false);
});
