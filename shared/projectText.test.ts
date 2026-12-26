import assert from "node:assert/strict";
import test from "node:test";
import { homesBeforeAfter, homesIn, isSingleHome, kindIn, storiesIn } from "./projectText";

test("homes are read from real permit wording", () => {
  const homes = (t: string) => homesIn(t).units;
  assert.equal(homes("ERECT A 3 STORY 2 DWELLING UNIT BUILDING WITH BASEMENT"), 2);
  assert.equal(homes("4 STORY 25 D.U. BUILDING, 1ST FLOOR RETAIL, 17 CAR GARAGE"), 25);
  assert.equal(homes("ERECT A 3 STORY SIX DWELLING UNIT TYPE IIIA MASONRY BUILDING"), 6);
  assert.equal(homes("31-STORY RESIDENTIAL BUILDING (154 EFFICIENCY UNITS & 339 DWELLING UNITS)"), 493);
  assert.equal(homes("13-STORY RESIDENTIAL BUILDING (80 TOTAL DWELLING UNITS; 60 DWELLING UNITS + 20 EFFICIENCY UNITS)"), 80);
  assert.equal(homes("one to four, up to 3,737 dwelling units and 350,000 sf of office space"), 3737);
  assert.equal(homes("INSTALL ROOF TOP SOLAR PANELS WITH 300 MODULES AND 2 INVERTERS"), null);
});
test("stories and building type", () => {
  assert.equal(storiesIn("TWO (2) STORY BUILDING"), 2);
  assert.equal(kindIn("NEW 4-STORY MASONRY BUILDING. MIXED USE (3 DU + 1 RETAIL STORE AT GRADE)"), "mixed");
  assert.equal(kindIn("4-STORY RESIDENTIAL, 4 UNITS, NO COMMERCIAL SPACE"), "residential");
  assert.equal(kindIn("NEW CTA ELECTRICAL SUBSTATION."), null);
  assert.equal(isSingleHome("ERECT 2 STORY SFR WITH BASEMENT"), true);
  assert.equal(isSingleHome("NEW THREE FLAT, R-5 OCCUPANCY"), false);
});
test("a conversion states homes before and after", () => {
  assert.deepEqual(homesBeforeAfter("CONVERT 2 D.U. TO 3 D.U. BY ADDING UNIT IN THE BASEMENT"), { before: 2, after: 3 });
  assert.deepEqual(homesBeforeAfter("DECONVERSION OF EXISTING TWO FLAT TO SINGLE FAMILY RESIDENCE"), { before: 2, after: 1 });
  assert.equal(homesBeforeAfter("REPAIR REAR PORCH OF 3 UNIT BUILDING"), null);
});
