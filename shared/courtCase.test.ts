import test from "node:test";
import assert from "node:assert/strict";
import { COOK_COUNTY_CASE_SEARCH, courtCaseSearch } from "./courtCase";

test("a Cook County Circuit Court case links to the county court's search", () => {
  for (const [court, number] of [["Circuit Court of Cook County", "2014-CH-01234"], ["Circuit Court", "14 CH 1234"],
    ["County of Cook, Circuit Court", "2025-L-000123"], [null, "2019-M1-123456"], ["Circuit Court of Cook County", "2019CH00032"]])
    assert.equal(courtCaseSearch(court, number), COOK_COUNTY_CASE_SEARCH, `${court} ${number}`);
});
test("missing numbers and cases heard elsewhere get no link", () => {
  for (const [court, number] of [["Circuit Court of Cook County", null], ["Circuit Court of Cook County", "Not specified"],
    ["Circuit Court of DuPage County", "2014-CH-01234"], ["United States District Court", "2014-L-01234"],
    [null, "1:14-cv-01234"], [null, "14 C 1234"], ["Bankruptcy Court", "14-12345"]])
    assert.equal(courtCaseSearch(court, number), null, `${court} ${number}`);
});
