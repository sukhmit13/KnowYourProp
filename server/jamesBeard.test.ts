import assert from "node:assert/strict";
import test from "node:test";
import { candidates, chicagoClassics, chicagoWins, placeWinners, withPosition } from "./jamesBeard";
import { restaurantKey } from "../shared/restaurantName";

test("one restaurant, however it is written", () => {
  assert.equal(restaurantKey("The Berghoff"), restaurantKey("BERGHOFF'S"));
  assert.equal(restaurantKey("Virtue Restaurant & Bar"), restaurantKey("VIRTUE"));
  assert.equal(restaurantKey("Sun Wah BBQ"), restaurantKey("SUN WAH BAR-B-Q INC CO"));
  assert.notEqual(restaurantKey("Grace"), restaurantKey("His Grace African Food"));
});

const PAGE = `==2008 awards==
===Chef and Restaurant Awards===
* Chef: [[Grant Achatz]], [[Alinea (restaurant)|Alinea]], Chicago, IL
* Service: Terra, St. Helena, CA
===Restaurant Design Awards===
* Restaurant Design: The Design Bureaux, Inc., The Publican, Chicago, IL
===Journalism Awards===
* Best Column: Someone, Chicago Reader, Chicago, IL
== 2022 awards ==
=== Restaurant and Chef Awards ===
* Best Chef: Great Lakes (IL, IN, MI, OH) - Erick Williams, Virtue Restaurant & Bar, Chicago, IL
* Outstanding Hospitality, Lula Cafe, Chicago, IL<ref>{{Cite web |title=x, Chicago}}</ref>
* Outstanding Chef: [[David Chang]], Noodle Bar, New York, NY; Paul Kahan, [[Blackbird (restaurant)|Blackbird]], Chicago, IL  (Tied)
* Outstanding Restaurant: [[Charlie Trotter]]'s; Chicago, IL`;

test("only Chicago's restaurant and chef awards are read", () => {
  assert.deepEqual(chicagoWins(PAGE), [
    { year: 2008, category: "Outstanding Chef", restaurant: "Alinea", to: "Grant Achatz" },
    { year: 2022, category: "Best Chef: Great Lakes", restaurant: "Virtue Restaurant & Bar", to: "Erick Williams" },
    { year: 2022, category: "Outstanding Hospitality", restaurant: "Lula Cafe", to: null },
    { year: 2022, category: "Outstanding Chef", restaurant: "Blackbird", to: "Paul Kahan" },
    { year: 2022, category: "Outstanding Restaurant", restaurant: "Charlie Trotter's", to: null },
  ]);
  const classic = `{|\n|-\n|[[Tadich Grill]]\n|California\n|[[San Francisco]]\n|1849\n|1998\n|-\n|[[The Berghoff (restaurant)|The Berghoff]]\n|Illinois\n|[[Chicago]]\n|1898<ref>{{Cite}}</ref>\n|1999<ref name="a" />\n|}`;
  assert.deepEqual(chicagoClassics(classic), [{ year: 1999, category: "America's Classic", restaurant: "The Berghoff", to: null }]);
});

const win = (restaurant: string, year: number) => ({ year, category: "Best Chef: Great Lakes", restaurant, to: null });
const license = (doing_business_as_name: string, address: string, latitude = "41.88", extra = {}) => ({ doing_business_as_name, address, latitude, longitude: "-87.64", ...extra });
const place = (wins: any[], open: any[], past: any[]) => placeWinners(wins, withPosition(candidates(wins, open), past), past, () => "Loop");

test("a winner needs a current license, held there by the year of the award", () => {
  const avec = license("AVEC", "615 W RANDOLPH ST LL-3RD FL"), branch = license("AVEC RIVER NORTH / BAR AVEC", "141 W ERIE ST", "41.90");
  const past = [{ ...avec, first: "2003-10-01" }, { ...branch, first: "2021-08-01" }];
  assert.deepEqual(place([win("Avec", 2010)], [avec, branch], past).map(r => [r.name, r.address]), [["Avec", "615 W Randolph St"]]);
  // Closed, and a new business that took the name later.
  assert.equal(place([win("Blackbird", 2013)], [avec], past).length, 0);
  assert.equal(place([win("Spring", 2006)], [license("SPRING", "1 N STATE ST")], [{ ...license("SPRING", "1 N STATE ST"), first: "2024-01-01" }]).length, 0);
});

test("airport counters, shared licenses, new names and missing map positions", () => {
  const berghoff = license("BERGHOFF'S", "17 W ADAMS ST BSMT & 1ST"), airport = license("BERGHOFF CAFE", "11601 W TOUHY AVE  T1", "42.00");
  assert.equal(place([win("The Berghoff", 1999)], [airport, berghoff], [berghoff, airport].map(l => ({ ...l, first: "2002-05-16" })))[0].address, "17 W Adams St");
  const shared = license("FRONTERA GRILL/TOPOLOBAMPO/BAR SOTANO", "443-447 N CLARK ST 1ST & BSMT");
  assert.deepEqual(place([win("Frontera Grill and Topolobampo", 1995)], [shared], [{ ...shared, first: "2002-05-16" }]).map(r => r.name).sort(), ["Frontera Grill", "Topolobampo"]);
  const renamed = license("Parachute HiFi", "3500 N ELSTON AVE 1ST", "41.94", { legal_name: "PARACHUTE RESTAURANT LLC" });
  const [now] = place([win("Parachute", 2019)], [renamed], [{ ...renamed, doing_business_as_name: "PARACHUTE", first: "2014-01-01" }]);
  assert.deepEqual([now.name, now.wonAs], ["Parachute HiFi", "Parachute"]);
  const unplaced = { doing_business_as_name: "SUN WAH BAR-B-Q INC CO", address: "5039-5043 N BROADWAY  1 & 2" };
  assert.deepEqual(place([win("Sun Wah", 2018)], [unplaced], [{ ...license("SUN WAH BAR-B-Q INC CO", "5039-5043 N BROADWAY  1", "41.97"), first: "2009-10-28" }]).map(r => [r.address, r.lat]), [["5039 N Broadway", 41.97]]);
});
