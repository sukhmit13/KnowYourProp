// Compares the low-cost status check with the full lookup on real addresses. Costs a few searches each.
//   npx tsx script/compare-listing-check.ts "123 N Main St, Chicago, IL 60647" "456 W Oak St, Chicago, IL 60610"
import { fetchListingSnapshot } from "../server/listingSnapshot";
import { fetchListingStatus } from "../server/listingStatus";

const addresses = process.argv.slice(2);
if (!addresses.length) throw new Error("Give one or more addresses in quotes.");
for (const address of addresses) {
  let at = Date.now();
  const full = await fetchListingSnapshot(address);
  const fullSeconds = Math.round((Date.now() - at) / 1000);
  at = Date.now();
  // Told nothing about the full lookup's answer, so agreement means something.
  const blank = { ...full, statusLabel: "unknown", listPrice: null, sourceUrl: null };
  const quick = await fetchListingStatus(address, blank, process.env.LISTING_STATUS_MODEL || "claude-haiku-5-5");
  const show = (r: { statusLabel: string; listPrice: number | null; soldPrice: number | null; soldDate: string | null; sourceUrl: string | null }) =>
    `${r.statusLabel} | asking ${r.listPrice ?? "-"} | sold ${r.soldPrice ?? "-"} ${r.soldDate ?? ""} | ${r.sourceUrl ?? "no page"}`;
  console.log(`\n${address}\n  full  (${fullSeconds}s): ${show(full)}\n  quick (${Math.round((Date.now() - at) / 1000)}s): ${show(quick)}\n  ${full.status === quick.status ? "SAME STATUS" : "DIFFERENT - check by hand"}`);
}
