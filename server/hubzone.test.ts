import assert from "node:assert/strict";
import test from "node:test";
import { parseHubZoneReply } from "./hubzone";

const at = "41.862600,-87.720200";
const reply = (hubzone: unknown, search_latlng = at) =>
  `$('#x').html("a"); var response = JSON.parse('${JSON.stringify({ name: "O'Hare \"x\"", hubzone, search_latlng }).replace(/[\\'"]/g, "\\$&")}'); go(response);`;

test("reads the SBA map's answer", () => {
  const yes = parseHubZoneReply(reply([{ tract_fips: "17031838700", current_status: "Qualified", redesignated: false }]), at);
  assert.deepEqual([yes.status, yes.zoneName], ["yes", "Census tract 17031838700"]);
  assert.equal(parseHubZoneReply(reply([]), at).status, "no");
  assert.match(parseHubZoneReply(reply([{ current_status: "Redesignated until 2028", redesignated: true }]), at).detail!, /temporary/);
});
test("anything unclear is an error, not a no", () => {
  for (const body of ["<h4>404</h4>", reply(null), reply([], "1,2"), reply([{ current_status: "Expired?" }])]) {
    assert.throws(() => parseHubZoneReply(body, at));
  }
});
