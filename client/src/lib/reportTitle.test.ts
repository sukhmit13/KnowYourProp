import assert from "node:assert/strict";
import test from "node:test";
import { reportTitle } from "./reportTitle";

test("a saved PDF is named after the address", () => {
  assert.equal(reportTitle("100 N SAMPLE AVE., Chicago, IL 60600, United States"), "KnowYourProp Report - 100 N Sample Ave");
  assert.equal(reportTitle("100 west 95TH st, Chicago, IL"), "KnowYourProp Report - 100 West 95th St");
  assert.equal(reportTitle("100 N Sample Ave", "Insight Report"), "KnowYourProp Insight Report - 100 N Sample Ave");
});
test("a condo keeps its unit, before or after the comma", () => {
  assert.equal(reportTitle("100 N Sample Ave Unit 2B, Chicago, IL"), "KnowYourProp Report - 100 N Sample Ave Unit 2B");
  assert.equal(reportTitle("100 N Sample Ave, unit 3, Chicago, IL"), "KnowYourProp Report - 100 N Sample Ave Unit 3");
});
test("no address leaves the site's own title", () => {
  assert.equal(reportTitle(null), null);
  assert.equal(reportTitle(" , "), null);
});
