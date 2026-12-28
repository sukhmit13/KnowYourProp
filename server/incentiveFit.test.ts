import assert from "node:assert/strict";
import test from "node:test";
import { checkFit, communityAreaAt, findCityLot, findFoodTract, findSection8, FIT_CHECKS, streetKey, type FitFacts, type FitInput } from "./incentiveFit";
import { ihdaFor } from "./ihda";
import { INCENTIVE_RULES, ruleOut } from "../shared/incentiveRules";
import { incentivePurposeAdjustment } from "../shared/incentivePurpose";
import { BUSINESS_USES } from "../shared/businessUses";
import config from "./data/incentives-config.json";

const TODAY = "2026-12-25";
const input = (projectType: string, extra: Partial<FitInput> = {}): FitInput => ({
  lat: 41.88, lon: -87.63, role: "investor", transactionType: "purchasing", projectType,
  projectCategory: BUSINESS_USES.find((u) => u.name === projectType)!.category,
  isOfficialLandmark: false, isLandmarkDistrict: false, register: { status: "no" }, ...extra,
});
const facts = (over: Partial<{ [K in keyof FitFacts]: any }> = {}): FitFacts => {
  const base: any = { foodDesert: "no", poverty: 25, cityLot: null, section8: null, communityArea: { number: 8, name: "NEAR NORTH SIDE" }, corridor: null, railStation: { name: "Test Station", miles: 0.2 }, ihda: ihdaFor(null), ...over };
  return Object.fromEntries(Object.keys(base).map((k) => [k, async () => base[k]])) as any;
};
const answer = async (key: string, i: FitInput, f = facts()) =>
  incentivePurposeAdjustment(key, i)?.state === 3 ? "ruled_out" : (await checkFit(key, i, f, TODAY)).status;

test("every fit program has a rule, an official page and a config entry", () => {
  const keys = (config as any).programs.filter((p: any) => p.method === "fit").map((p: any) => p.key);
  assert.ok(keys.length >= 19);
  for (const k of keys) {
    assert.ok(INCENTIVE_RULES[k], k);
    assert.ok(FIT_CHECKS[k] || INCENTIVE_RULES[k].confirm, `${k} would show with nothing to say`);
  }
  for (const k of Object.keys(FIT_CHECKS)) assert.ok(keys.includes(k), k);
});

test("Class 7d needs a grocery store, a buyer and a food desert", async () => {
  const shop = input("Grocery Store / Supermarket", { role: "owner_operator" });
  assert.equal(await answer("cook_class_7d", shop, facts({ foodDesert: "yes" })), "manual_check");
  assert.equal(await answer("cook_class_7d", shop, facts({ foodDesert: "no" })), "not_applicable");
  assert.equal(await answer("cook_class_7d", shop, facts({ foodDesert: "unknown" })), "data_pending");
  assert.equal(await answer("cook_class_7d", input("Coffee Shop / Cafe"), facts({ foodDesert: "yes" })), "ruled_out");
  assert.equal(await answer("cook_class_7d", { ...shop, transactionType: "leasing_commercial" }, facts({ foodDesert: "yes" })), "ruled_out");
});

test("the historic freeze needs an owner living in a historic home", async () => {
  const home = input("Two-Flat", { role: "owner_primary", unitCount: 2 });
  assert.equal(await answer("historic_freeze", home), "not_applicable");
  assert.equal(await answer("historic_freeze", { ...home, isLandmarkDistrict: true }), "manual_check");
  assert.equal(await answer("historic_freeze", { ...home, isOfficialLandmark: null }), "data_pending");
  assert.equal(await answer("historic_freeze", { ...home, role: "investor", isOfficialLandmark: true }), "ruled_out");
  assert.equal(await answer("historic_freeze", { ...home, unitCount: 9, projectType: "Multi-Unit Residential", isOfficialLandmark: true }), "ruled_out");
});

test("a home buyer who has not picked a use still gets answers", async () => {
  const buyer: any = { ...input("Two-Flat", { role: "owner_primary" }), projectType: null, projectCategory: null };
  assert.equal(await answer("ihdaccess", buyer), "manual_check");
  assert.equal(await answer("home_improvement", { ...buyer, role: "investor" }), "ruled_out");
  assert.equal((await checkFit("illinois_shines", { ...buyer, role: "investor" }, facts(), TODAY)).awaitingProjectType, true);
});

test("SomerCor's grant is for a business buying its own commercial building", async () => {
  const own = input("Medical / Dental Office", { role: "owner_operator" });
  assert.equal(await answer("somercor_dpap", own), "manual_check");
  assert.equal(await answer("somercor_dpap", { ...own, transactionType: "leasing_commercial" }), "ruled_out");
  assert.equal(await answer("somercor_dpap", { ...own, role: "investor" }), "ruled_out");
  assert.equal(await answer("somercor_dpap", input("Two-Flat", { role: "owner_operator" })), "ruled_out");
});

test("voucher tax savings follow the poverty rate and say when it is too close to call", async () => {
  const flat = input("Two-Flat", { unitCount: 2 });
  assert.equal(await answer("voucher_tax_savings", flat, facts({ poverty: 6 })), "manual_check");
  assert.match((await checkFit("voucher_tax_savings", flat, facts({ poverty: 12.4 }), TODAY)).statement, /CHA's own map/);
  assert.equal(await answer("voucher_tax_savings", flat, facts({ poverty: 25 })), "not_applicable");
  assert.equal(await answer("voucher_tax_savings", flat, facts({ poverty: null })), "data_pending");
  assert.equal(await answer("voucher_tax_savings", input("Detached House", { role: "owner_primary", unitCount: 1 }), facts({ poverty: 6 })), "ruled_out");
});

test("neighborhood loans stay in their neighborhoods", async () => {
  const flats = input("Multi-Unit Residential", { unitCount: 12 });
  assert.equal(await answer("cic_north_lawndale", flats, facts({ communityArea: { number: 29, name: "NORTH LAWNDALE" } })), "manual_check");
  assert.equal(await answer("cic_north_lawndale", flats), "not_applicable");
  assert.equal(await answer("cic_woodlawn", flats, facts({ communityArea: { number: 42, name: "WOODLAWN" } })), "manual_check");
  assert.equal(communityAreaAt(41.8605, -87.7187)?.number, 29);
  assert.equal(communityAreaAt(41.7793, -87.6053)?.number, 42);
});

test("City-land programs need the City's own record of the lot", async () => {
  const lot = { pin: "1", address: "735 W 49TH PL", status: "Owned by City", opens: "2026-10-01", deadline: "2026-11-16" };
  const build = input("Detached House");
  assert.equal(await answer("city_lot", build), "not_applicable");
  assert.equal(await answer("city_lot", build, facts({ cityLot: lot })), "manual_check");
  assert.match((await checkFit("city_lot", build, facts({ cityLot: lot }), TODAY)).statement, /closed November 16, 2026/);
  assert.equal(await answer("city_lot", build, facts({ cityLot: undefined })), "data_pending");
  const buyer = { ...build, role: "owner_primary" };
  assert.equal(await answer("bnah", buyer, facts({ cityLot: { ...lot, status: "Sold", sold: "1999-05-01" } })), "not_applicable");
  assert.equal(await answer("bnah", buyer, facts({ cityLot: { ...lot, status: "Sold", sold: "2025-05-01" } })), "manual_check");
  const rows = [{ pin: "2", address: "737 W 49TH PL", property_status: "Owned by City", latitude: "41.88", longitude: "-87.63" }];
  assert.equal(await findCityLot(41.88, -87.63, "735 W 49th Pl", async () => rows), null);
  assert.equal((await findCityLot(41.88, -87.63, "737 W 49th Pl", async () => rows))?.pin, "2");
  await assert.rejects(findCityLot(41.88, -87.63, "x", async () => ({ error: true })));
});

test("the training grant is for a business that will operate here", async () => {
  assert.equal(await answer("workforce_solutions", input("Coffee Shop / Cafe", { role: "owner_operator", transactionType: "leasing_commercial" })), "manual_check");
  assert.equal(await answer("workforce_solutions", input("Coffee Shop / Cafe")), "ruled_out");
  assert.equal(await answer("workforce_solutions", input("Two-Flat", { role: "owner_operator" })), "ruled_out");
});

test("rare programs are ruled out until something points to them", () => {
  const shop = input("Coffee Shop / Cafe");
  for (const k of ["cook_class_8", "cook_class_c", "dceo_baps", "hubzone", "dceo_micro"]) assert.equal(ruleOut(k, shop)?.state, 3, k);
  assert.equal(ruleOut("cook_class_c", { ...shop, propertyClass: "5-23" }), undefined);
  assert.equal(ruleOut("hubzone", input("Office (Professional / Business)")), undefined);
  assert.equal(ruleOut("ifa_irb", input("Self-Storage Facility"))?.state, 3);
});

test("a tenant sees tenant programs, not the owner's", () => {
  const tenant = input("Coffee Shop / Cafe", { role: "owner_operator", transactionType: "leasing_commercial" });
  for (const k of ["class7", "cook_class_7c", "ifa_cpace", "shared_sidewalk", "illinois_shines", "opportunity-zone"]) assert.equal(incentivePurposeAdjustment(k, tenant)?.state, 3, k);
  for (const k of ["sbif", "nof", "cdg", "ssa", "disabled_access_credit"]) assert.notEqual(incentivePurposeAdjustment(k, tenant)?.state, 3, k);
  assert.equal(ruleOut("lead_line", { ...tenant, projectType: "Day Care Center", projectCategory: "Public and Civic" }), undefined);
  assert.equal(ruleOut("lead_line", tenant)?.state, 3);
  for (const k of ["sbif", "tif", "adu", "mmrp"]) assert.equal(incentivePurposeAdjustment(k, { role: "renter" })?.badge, "Not for Renters");
});

test("records are matched by street address, never by a neighbor being close", async () => {
  assert.equal(streetKey("735 West 49th Place, Chicago, IL"), streetKey("735 W 49TH PL"));
  assert.equal(streetKey("5110 South Dr Martin Luther King Jr Drive"), streetKey("5110 S MARTIN LUTHER KING DR"));
  const hud = { features: [{ attributes: { PROPERTY_NAME_TEXT: "GILL PARK", ADDRESS_LINE1_TEXT: "810 W GRACE ST", TOTAL_ASSISTED_UNIT_COUNT: 259, HAS_ACTIVE_ASSISTANCE_IND: "Y" } }] };
  assert.equal((await findSection8(1, 1, "810 W Grace St", async () => hud))?.units, 259);
  assert.equal(await findSection8(1, 1, "814 W Grace St", async () => hud), null);
  assert.deepEqual(await findFoodTract(1, 1, async () => ({ features: [{ attributes: { IS_LILA: 1, Poverty_Rate: 11.4 } }] })), { desert: "yes", poverty: 11.4 });
  await assert.rejects(findFoodTract(1, 1, async () => ({ features: [] })));
});

test("station loans need a large project by a railroad station", async () => {
  const flats = input("Multi-Unit Residential", { unitCount: 60 });
  for (const key of ["rrif", "tifia"]) {
    assert.equal(await answer(key, flats), "manual_check");
    assert.equal(await answer(key, flats, facts({ railStation: { name: "Far", miles: 0.7 } })), "not_applicable");
    assert.equal(await answer(key, flats, facts({ railStation: undefined })), "data_pending");
    assert.equal(await answer(key, { ...flats, unitCount: 6 }), "ruled_out");
    assert.equal(await answer(key, input("Coffee Shop / Cafe")), "ruled_out");
    assert.match((await checkFit(key, input("Hotel / Motel"), facts(), TODAY)).statement, /Test Station Metra station/);
    assert.equal(await answer(key, { ...flats, transactionType: "leasing_commercial" }), "ruled_out");
    assert.equal(await answer(key, { ...flats, role: "owner_primary" }), "ruled_out");
    assert.equal(await answer(key, input("Office (Professional / Business)", { role: "owner_operator" })), "ruled_out");
  }
  assert.equal((await checkFit("rrif", { ...input("Hotel / Motel"), projectType: null, projectCategory: null, propertyClass: "517" }, facts(), TODAY)).awaitingProjectType, true);
});

test("free business help goes to the businesses it is for", async () => {
  const plant = input("Manufacturing (Light)", { role: "owner_operator" });
  assert.equal(await answer("liri", plant, facts({ corridor: "Kinzie" })), "potentially_eligible");
  assert.equal(await answer("liri", plant), "not_applicable");
  assert.equal(await answer("liri", plant, facts({ corridor: undefined })), "data_pending");
  assert.equal(await answer("liri", input("Coffee Shop / Cafe"), facts({ corridor: "Kinzie" })), "ruled_out");
  const shop = input("Coffee Shop / Cafe", { role: "owner_operator", transactionType: "leasing_commercial" });
  assert.equal(await answer("neighborhood_business_network", shop), "potentially_eligible");
  assert.equal(await answer("neighborhood_business_network", { ...shop, role: "investor" }), "ruled_out");
  assert.equal(await answer("neighborhood_business_network", { ...shop, role: "renter", transactionType: "leasing_residential" }), "ruled_out");
});

test("for-profit or nonprofit settles the programs that depend on it, and silence rules nothing out", async () => {
  const shop = (entityType: string | null) => input("Coffee Shop / Cafe", { role: "owner_operator", entityType });
  for (const key of ["somercor_dpap", "disabled_access_credit"]) {
    assert.equal(await answer(key, shop("nonprofit")), "ruled_out");
    assert.equal(await answer(key, shop("for_profit")), "manual_check");
    assert.equal(await answer(key, shop(null)), "manual_check");
  }
  assert.equal(await answer("nonprofit_tax_exemption", shop("nonprofit")), "manual_check");
  assert.equal(incentivePurposeAdjustment("solar_for_all", shop("nonprofit"))?.state, 1);
  assert.equal(incentivePurposeAdjustment("solar_for_all", shop("for_profit"))?.state, 3);
  assert.equal(incentivePurposeAdjustment("solar_for_all", input("Two-Flat", { entityType: "for_profit" })), undefined);
  assert.equal(await answer("nonprofit_tax_exemption", shop("for_profit")), "ruled_out");
  assert.equal(await answer("nonprofit_tax_exemption", shop(null)), "ruled_out");
  assert.equal(await answer("nonprofit_tax_exemption", input("Community Center / Recreation Building")), "manual_check");
  assert.equal(await answer("nonprofit_tax_exemption", { ...shop("nonprofit"), transactionType: "leasing_commercial" }), "ruled_out");
});
