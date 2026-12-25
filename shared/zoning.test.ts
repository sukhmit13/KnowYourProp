import assert from "node:assert/strict";
import test from "node:test";
import { getZoningInfo, heightText } from "./zoningData";
import { checkZoningCompatibility } from "./businessUses";

test("each district uses its own FAR and lot area per unit", () => {
  const expected: [string, number | null, number | null][] = [
    ["C1-3", 3, 400], ["C1-5", 5, 200], ["C2-1", 1.2, 2500], ["B3-5", 5, 200], ["B3-3", 3, 400],
    ["RM-5", 2, 400], ["M1-3", 3, null], ["DX-16", 16, 100], ["DR-3", 3, 400], ["PD", null, null], ["PD 1609", null, null],
  ];
  for (const [code, far, lotArea] of expected) {
    const info = getZoningInfo(code);
    assert.ok(info, code);
    assert.deepEqual([info.maxFAR, info.minLotAreaPerUnit], [far, lotArea], code);
  }
});

test("limits are never borrowed from a neighboring district", () => {
  assert.equal(heightText(getZoningInfo("C1-3")?.maxHeight), "Depends on lot frontage");
  assert.equal(getZoningInfo("PMD 11")?.maxHeight ?? null, null);
  assert.doesNotMatch(getZoningInfo("PMD 11")?.description ?? "", /Goose Island/);
});

test("use answers follow the ordinance tables", () => {
  const expected: [string, string, string][] = [
    ["Multi-Unit Residential", "RS-1", "not_allowed"], ["Multi-Unit Residential", "RT-4", "permitted"],
    ["Multi-Unit Residential", "DR-5", "permitted"], ["Multi-Unit Residential", "DX-5", "conditional"],
    ["Multi-Unit Residential", "DS-3", "not_allowed"], ["Drive-Through Facility", "B3-2", "special_use"],
    ["Restaurant (With Liquor)", "DX-5", "permitted"], ["Restaurant (With Liquor)", "DR-5", "not_allowed"],
    ["Religious Assembly (Church, Temple, Mosque)", "DC-12", "special_use"], ["Pawn Shop", "DX-5", "special_use"],
    ["Restaurant (No Liquor)", "T", "conditional"], ["Restaurant (No Liquor)", "RS-3", "not_allowed"],
  ];
  for (const [use, code, permission] of expected) {
    assert.equal(checkZoningCompatibility(use, code).permission, permission, `${use} in ${code}`);
  }
});

test("every manufacturing answer matches the city's use table", () => {
  // Section 17-5-0207: M1, M2, M3. P = by right, S = special use, N = not allowed.
  const table: Record<string, string> = {
    "Community Center / Recreation Building": "NNN", "Community Garden": "NNN", "Emergency Shelter": "SSN", "Post Office": "PPP",
    "Police / Fire Station": "PPP", "Utility (Minor)": "PPP", "Utility (Major)": "SSS", "Kennel (Indoor Only)": "PPP",
    "Shelter (Animal)": "PPP", "Animal Hospital / Veterinary": "PPP", "Building Maintenance Services": "PPP",
    "Business Support Services (Copy, Print, Mail)": "PPP", "Urban Farm (Outdoor)": "NPP", "Communications Services (Broadcasting Studio)": "PPP",
    "Building Materials Sales": "NPP", "Contractor / Trade Facility": "NPP", "Drive-Through Facility": "SSS", "Restaurant (No Liquor)": "PPP",
    "Restaurant (With Liquor)": "PPP", "Coffee Shop / Cafe": "PPP", "Tavern / Bar": "PPP", "Bank / Credit Union": "PPP",
    "Payday / Consumer Loan": "SSS", "Pawn Shop": "SSS", "Grocery Store / Supermarket": "PPP", "Convenience Store": "PPP",
    "Bakery (Retail)": "PPP", "Gas Station": "SSS", "Medical / Dental Office": "PNN", "Urgent Care / Walk-In Clinic": "PNN",
    "Office (Professional / Business)": "PPP", "Coworking Space": "PPP", "Data Center": "PPP", "Parking Lot (Non-Accessory)": "SSS",
    "Parking Garage (Non-Accessory)": "SSS", "Hair Salon / Barbershop": "PPN", "Nail Salon": "PPN", "Laundromat / Dry Cleaner (Drop-off)": "PPP",
    "Repair Services (Consumer Goods)": "PPP", "Self-Storage Facility": "PPP", "Health Club / Gym": "SSS", "Bowling Alley": "SSS",
    "Skating Rink": "SSS", "Car Wash": "PPP", "Auto Repair (Minor)": "PPP", "Auto Repair (Major) / Body Shop": "PPP",
    "Vehicle Sales / Rental (Indoor)": "NPP", "Vehicle Sales / Rental (Outdoor)": "NPP", "Manufacturing (Light)": "PPP",
    "Manufacturing (Heavy)": "NNP", "Recycling Facility (Class I)": "PPP", "Warehouse / Distribution": "PPP", "Truck Terminal": "NPP",
    "Wireless Telecommunications Facility": "PPP", "Cannabis Cultivation Center": "NSS", "Cannabis Craft Grower": "NSS",
    "Cannabis Infuser": "NSS", "Adult Entertainment": "SSS", "Food Production / Commercial Kitchen": "PPP",
  };
  assert.equal(Object.keys(table).length, 59);
  const letter = { permitted: "P", special_use: "S", not_allowed: "N", conditional: "C" };
  for (const [use, row] of Object.entries(table)) {
    const got = ["M1-1", "M2-2", "M3-3"].map((code) => letter[checkZoningCompatibility(use, code).permission]).join("");
    assert.equal(got, row, use);
  }
  assert.match(checkZoningCompatibility("Tavern / Bar", "M1-2").message, /4,000 square feet/);
});

test("a use or district the tables do not settle is never called by right", () => {
  assert.equal(checkZoningCompatibility("Golf Course / Driving Range", "M1-1").permission, "conditional");
  assert.match(checkZoningCompatibility("Golf Course / Driving Range", "M3-1").message, /no separate row/);
  for (const code of ["PMD 11", "PD 1498", "PD", "POS-1", "T"]) {
    assert.equal(checkZoningCompatibility("Restaurant (No Liquor)", code).permission, "conditional", code);
  }
});
