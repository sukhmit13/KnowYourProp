import test from "node:test";
import assert from "node:assert/strict";
import { keepListedRents, readRentRoll, rentBasisLabel, rentRollSummary, rentShown } from "./listedRents";

const roll = readRentRoll([
  { unit: "1F", beds: 2, baths: 1, monthlyRent: 1800, basis: "current", leaseEnds: "Aug 2027" },
  { unit: "2F", beds: 2, baths: 1, monthlyRent: 1650, basis: "current" },
]);

test("rents are read as listed, and anything the listing does not say stays blank", () => {
  assert.deepEqual(roll[1], { unit: "2F", beds: 2, baths: 1, monthlyRent: 1650, basis: "current", leaseEnds: null });
  assert.equal(readRentRoll([{ unit: "3F", monthlyRent: "1800", basis: "market-ish" }])[0].monthlyRent, null);
  assert.deepEqual([readRentRoll(null), readRentRoll([null, {}])], [[], []]);
  assert.equal(rentBasisLabel({ unit: "1", beds: null, baths: null, monthlyRent: 1 }), "Not stated");
});

test("a total never mixes paid and projected rents or fills in a missing one", () => {
  assert.deepEqual(rentRollSummary(roll), { monthlyTotal: 3450, allCurrent: true });
  assert.deepEqual(rentRollSummary([roll[0], { ...roll[1], basis: "projected" }]), { monthlyTotal: null, allCurrent: false });
  assert.equal(rentRollSummary([roll[0], { ...roll[1], monthlyRent: null }]).monthlyTotal, null);
  assert.equal(rentRollSummary(roll.map(({ basis: _, ...row }) => row)).allCurrent, false, "older saved listings do not say");
});

test("a later read that misses the unit table does not lose the rents", () => {
  const saved = { rentRoll: roll, checkedAt: "2026-12-20", detailsCheckedAt: "2026-11-20" };
  const kept = keepListedRents(saved, { rentRoll: [] } as any);
  assert.deepEqual([kept.rentRoll, kept.rentRollReadAt], [roll, "2026-11-20"]);
  const fresh = { rentRoll: [roll[0]] };
  assert.equal(keepListedRents(saved, fresh), fresh);
});

test("a rented house and a storefront priced by the square foot are kept as listed", () => {
  const [house, shop] = readRentRoll([{ unit: null, beds: 3, monthlyRent: 3200, basis: "current" }, { unit: "Storefront", monthlyRent: null, rentAsListed: "$25/SF/yr NNN", basis: "asking" }]);
  assert.deepEqual([rentShown(house), rentShown(shop), rentBasisLabel(shop)], ["$3,200", "$25/SF/yr NNN", "Asking"]);
  assert.equal(rentRollSummary([house, shop]).monthlyTotal, null);
});
