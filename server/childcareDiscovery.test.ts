import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { getCommunityAreaChildcareAccess, getCommunityChildcareShortages, rankCommunityChildcareShortages } from "./childcare";

type Supply = NonNullable<Awaited<ReturnType<typeof getCommunityAreaChildcareAccess>>>;
function supply(name: string, children: number, slots: number, ratio: number | null): Supply {
  return {
    communityArea: name, childrenUnder5: children, licensedSlots: slots,
    centerSlots: slots, familyHomeSlots: 0, childrenPerSlot: ratio,
    status: "underserved", statusLabel: "Underserved area",
    sources: { childrenSource: "Verified ACS", childrenYear: "2024",
      childcareSource: "Verified capacity", childcareYear: "2025" },
  };
}

test("Discovery ranks resolved supply records and carries their labels and evidence unchanged", () => {
  const alpha = supply("ALPHA", 400, 100, 4);
  alpha.status = "desert";
  alpha.statusLabel = "Childcare desert";
  alpha.refreshWarning = "Last verified snapshot retained.";
  const records = [supply("BETA", 200, 100, 2), alpha];
  const before = structuredClone(records);
  const result = rankCommunityChildcareShortages(records);
  assert.deepEqual(result.map(r => r.name), ["ALPHA", "BETA"]);
  assert.equal(result[0].childrenUnder5, 400);
  assert.equal(result[0].licensedSlots, 100);
  assert.equal(result[0].status, alpha.statusLabel);
  assert.deepEqual(result[0].sources, alpha.sources);
  assert.equal(result[0].refreshWarning, alpha.refreshWarning);
  assert.deepEqual(records, before);
});

test("Discovery keeps the existing shortage filter without treating unavailable ratios as zero", () => {
  const result = rankCommunityChildcareShortages([
    null, supply("UNKNOWN", 100, 0, null), supply("ZERO", 0, 100, 0),
    supply("BALANCED", 100, 100, 1), supply("INVALID", 100, 100, NaN),
    supply("SHORTAGE", 101, 100, 1.01),
  ]);
  assert.deepEqual(result.map(r => r.name), ["SHORTAGE"]);
});

test("all community-area list entries match the current detail records", async () => {
  const names = Object.keys(JSON.parse(readFileSync("server/data/community_area_childcare.json", "utf8")))
    .filter(name => !name.startsWith("DATA SOURCE:"));
  assert.equal(names.length, 77);
  const details = await Promise.all(names.map(name => getCommunityAreaChildcareAccess(name)));
  const ranked = await getCommunityChildcareShortages();
  assert.deepEqual(ranked, rankCommunityChildcareShortages(details));
  assert.ok(ranked.length > 0);
});

test("Discovery route uses the shared resolver rather than a separate legacy ranking snapshot", () => {
  const routes = readFileSync("server/routes.ts", "utf8");
  assert.match(routes, /res\.json\(await getCommunityChildcareShortages\(\)\)/);
  assert.doesNotMatch(routes, /communityChildcareData|getChildcareStatus/);
});
