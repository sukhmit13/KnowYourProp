import assert from "node:assert/strict";
import test from "node:test";
import { BUSINESS_LISTS, dispensaryRows, sbaLinks, sortAlderpeople, sortMetra, sortMichelin, type License } from "./cityLists";

const l = (license_description: string, business_activity: string, doing_business_as_name = "X"): License => ({ license_description, business_activity, doing_business_as_name });
const lists = (x: License) => Object.entries(BUSINESS_LISTS).filter(([, b]) => b.match(x)).map(([f]) => f.replace(".json", ""));

test("businesses are sorted by what the license allows, not by retired license names", () => {
  const FOOD = "Retail Food Establishment";
  assert.deepEqual(lists(l(FOOD, "Preparation of Food and Dining on Premises With Seating")), ["restaurants"]);
  assert.deepEqual(lists(l(FOOD, "Retail Sales of Perishable Foods", "7-ELEVEN")), []);
  assert.deepEqual(lists(l(FOOD, "Preparation of Food, Coffee or Drinks | Retail Sales of Perishable Foods", "HENRY CITGO")), []);
  assert.deepEqual(lists(l(FOOD, "Sale of Food Prepared Onsite With Dining Area | Preparation and Sale of Coffee and/or Drinks", "SHARKS FISH")), ["restaurants"]);
  assert.deepEqual(lists(l(FOOD, "Preparation and Sale of Coffee and/or Drinks", "LEVANT")), ["coffee_shops"]);
  assert.deepEqual(lists(l("Regulated Business License", "Hotel - 7 or More Sleeping Rooms  | Provide Full Body Massage Services")), ["hotels", "massage_spas"]);
  assert.deepEqual(lists(l("Animal Care License", "Operate a Veterinary Hospital | Retail Sales of Animal Treats and Animal Food")), ["vet_clinics"]);
  assert.deepEqual(lists(l("Children's Services Facility License", "Instruction in Dance for Children Under 18 Years of Age")), []);
  assert.deepEqual(lists(l("Children's Services Facility License", "Supervision of, and Care for, Children 2-6 Years of Age, During the Day between 6am-9pm")), ["day_care_centers"]);
  assert.deepEqual(lists(l("Tavern", "Tavern - Consumption of Liquor on Premises", "OLD TOWN ALE HOUSE")), ["bars"]);
});

test("dispensary rows survive split words, a missing state and a ZIP+4", () => {
  const at = (y: number, cells: Array<[number, string]>) => cells.map(([x, text]) => ({ x, y, text }));
  const rows = dispensaryRows([
    ...at(715, [[260, "1212 N Ashland Ave"]]),
    ...at(700, [[40, "G+F Ashland, LLC"], [150, "Spark"], [170, "'d"], [260, "Chicago, IL 60622"], [340, "-"], [344, "2253"], [398, "05/22/"], [430, "2023"], [483, "284."], [500, "000193"], [541, "-"], [545, "AUDO"]]),
    ...at(685, [[272, "(708) 856"], [320, "-"], [323, "8924"]]),
    ...at(640, [[40, "Herbal Care"], [150, "ZenLeaf"], [255, "1301 S. Western Ave."], [398, "04/18/2022"], [483, "284.000133-AUDO"]]),
    ...at(626, [[260, "Chicago, 60608"]]),
  ]);
  assert.deepEqual(rows.map((r) => [r.name, r.address, r.zip, r.phone]), [
    ["Spark'd", "1212 N Ashland Ave Chicago", "60622", "(708) 856-8924"], ["ZenLeaf", "1301 S. Western Ave. Chicago", "60608", ""],
  ]);
});

test("alderpeople keep suffixes, and a short City answer is refused", () => {
  const rows = Array.from({ length: 50 }, (_, i) => ({ ward: String(i + 1), alderman: i === 30 ? "Cardona, Jr., Felix" : "La Spata, Daniel" }));
  const { wards } = sortAlderpeople(rows, "2026-01-01")["aldermen.json"] as any;
  assert.equal(wards["31"].name, "Felix Cardona, Jr.");
  assert.equal(wards["1"].name, "Daniel La Spata");
  assert.throws(() => sortAlderpeople(rows.slice(0, 20), "2026-01-01"));
});

test("Metra months add both ways its trains are run, and a changed SBA page is refused", () => {
  const rows = Array.from({ length: 24 }, (_, i) => `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-01`).flatMap((date) => [{ date, upt: "2" }, { date, upt: "3" }]);
  assert.equal((sortMetra(rows, "2026-01-01")["metra_system_ridership.json"] as any).months["2025-12"], 5);
  assert.throws(() => sbaLinks("<html>moved</html>"));
});

test("a changed Michelin award replaces the old one, and other cities are left out", () => {
  const row = (i: number, Award: string, Location = "Chicago, IL, USA") => ({ Name: `R${i}`, Address: `${i} N. Ada St., Chicago, IL, 60607, USA`, Location, Award, Cuisine: "", Price: "$$", Latitude: "41.88", Longitude: "-87.66", Url: "https://guide.michelin.com/x" });
  const rows = [row(0, "2 Stars"), ...Array.from({ length: 70 }, (_, i) => row(i + 1, "Selected Restaurants")), row(99, "3 Stars", "Paris, France")];
  const { restaurants } = sortMichelin(rows, { features: [] }, "2026-01-01")["michelin.json"] as any;
  assert.equal(restaurants.length, 71);
  assert.deepEqual([restaurants[0].rating, restaurants[0].zip, restaurants[1].rating], ["2 Stars", "60607", "Selected"]);
});
