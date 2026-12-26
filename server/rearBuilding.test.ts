import test from "node:test";
import assert from "node:assert/strict";
import { lookupRearBuilding } from "./rearBuilding";

const city = (rows: unknown, ok = true) => async () => ({ ok, json: async () => rows });
const at = "522 N Claremont Ave, Chicago, IL 60612";

test("only a standing building the City marks REAR on this street counts", async () => {
  assert.equal(await lookupRearBuilding(at, city([{ unit_name: "", st_type1: "AVE" }, { unit_name: "REAR", st_type1: "AVE" }])), true);
  assert.equal(await lookupRearBuilding(at, city([{ unit_name: "", st_type1: "AVE" }])), false);
  assert.equal(await lookupRearBuilding(at, city([{ unit_name: "REAR", st_type1: "AVE", non_standa: "RSGARAGE" }])), false);
  assert.equal(await lookupRearBuilding(at, city([{ unit_name: "REAR", st_type1: "PL" }])), false);
});

test("no answer is not a no", async () => {
  assert.equal(await lookupRearBuilding(at, city(null, false)), null);
  assert.equal(await lookupRearBuilding(at, async () => { throw new Error("down"); }), null);
  assert.equal(await lookupRearBuilding("Claremont Ave", city([])), null);
});
