/**
 * What a home nearby cost once it was bought and renovated, set beside this one.
 * The site picks the home and does the sums from the report's own Nearby Sales, so the model has nothing to choose or work out.
 */
import type { CompsResult, ComparableSale } from "./comparableSales";
import { sourceLine } from "./insightProvenance";
import type { InsightReportContent } from "./insightReportTemplate";

/** Smaller permits are repairs, not the kind of work that changes what a home is worth. */
const RENOVATION = 50_000;
const RECENT_YEARS = 10;

export interface RenovatedNearby {
  address: string; distanceMiles: number; sqft: number | null; salePrice: number; saleDate: string; permitDate: string; permitCost: number; total: number;
  /** How many of the listed sales had such a permit. */
  examples: number; listed: number;
  price: { amount: number; basis: "your" | "asking" | "lastAsking"; withWork: number } | null;
}

type Permit = { permitType?: string | null; issueDate?: string | null; estimatedCost?: number | null };
const renovated = (p: Permit, since: string) => /renovation|alteration/i.test(p.permitType ?? "") && (p.estimatedCost ?? 0) >= RENOVATION && String(p.issueDate ?? "") >= since;

function after(sale: ComparableSale) {
  if (!sale.address || !sale.alike || sale.kind || sale.advertised === false || sale.other) return null;
  // A permit is often revised under a second number, so the largest stands for the job rather than their sum.
  return (sale.permits ?? []).filter((p) => p.type === "Renovation" && (p.cost ?? 0) >= RENOVATION && p.date > sale.saleDate.slice(0, 10))
    .sort((a, b) => b.cost! - a.cost!)[0] ?? null;
}

export function renovatedNearby(input: {
  comps: CompsResult | null | undefined; propertyClass: string | null | undefined; permits: Permit[] | null | undefined;
  buyerPrice?: number | null; listing?: { status?: string | null; listPrice?: number | null } | null; now?: Date;
}): RenovatedNearby | null {
  const { comps, permits, listing } = input;
  // Homes and small buildings only. A condo's permit is for the whole building, not the unit that sold.
  if (!comps?.comparables?.length || !/^2/.test(input.propertyClass ?? "") || input.propertyClass === "299") return null;
  // This home may already have had the work, and without its permits there is no telling.
  const since = new Date(input.now ?? Date.now());
  since.setFullYear(since.getFullYear() - RECENT_YEARS);
  if (!Array.isArray(permits) || permits.some((p) => renovated(p, since.toISOString().slice(0, 10)))) return null;
  const found = comps.comparables.flatMap((sale) => { const permit = after(sale); return permit ? [{ sale, permit }] : []; });
  if (!found.length) return null;
  const { sale, permit } = found[0]; // the closest match, as the section orders them
  const basis = input.buyerPrice ? "your" as const : ["active", "pending"].includes(listing?.status ?? "") ? "asking" as const : "lastAsking" as const;
  const amount = input.buyerPrice || (listing?.status === "sold" ? null : listing?.listPrice) || null;
  return {
    address: sale.address, distanceMiles: sale.distanceMiles, sqft: sale.sqft, salePrice: sale.salePrice, saleDate: sale.saleDate.slice(0, 10),
    permitDate: permit.date.slice(0, 10), permitCost: permit.cost!, total: sale.salePrice + permit.cost!, examples: found.length, listed: comps.comparables.length,
    price: amount ? { amount, basis, withWork: amount + permit.cost! } : null,
  };
}

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const month = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const PRICE = { your: "your price", asking: "the asking price", lastAsking: "the last asking price" };

/** Totals only. The model is not given the other home's address, so it cannot attach these figures to a different one. */
export function renovatedNearbyEvidence(r: RenovatedNearby): string {
  return `\nRENOVATED HOME NEARBY (worked out by the site from Nearby Sales; the site prints its own finding on this, so do not write one):\n`
    + `  A similar-size home nearby: sale price plus its later renovation permit comes to ${money(r.total)}.\n`
    + (r.price ? `  This property at ${PRICE[r.price.basis]} plus the same work: ${money(r.price.withWork)}.\n` : "")
    + `  This is one example, not the market. Permit costs are what the applicant reported, and whether this property needs that work is not on record.`;
}

export function nearbySalesEvidence(comps: CompsResult): string | null {
  const m = comps.marketAnalysis;
  if (!m.basedOnComps || (m.medianSalePrice == null && m.medianPricePerSqft == null)) return null;
  return `\nNEARBY SALES (${m.basedOnComps} recorded sales within ${comps.searchParams.radiusMiles} miles in the last ${comps.searchParams.monthsBack} months, ${m.basis === "size" ? "close to this one in size" : m.basis === "units" ? "with the same number of homes" : "of the same property class"}):\n`
    + [m.medianSalePrice != null && `  Typical price: ${money(m.medianSalePrice)}`, m.priceRange && `  ${m.priceRange.middleHalf ? "Middle half" : "Range"}: ${money(m.priceRange.low)} to ${money(m.priceRange.high)}`,
      m.medianPricePerSqft != null && `  Typical price per sq ft: ${money(m.medianPricePerSqft)}`,
      "  The records do not say what condition those homes were in. This is context for the asking price, not an estimate of value."].filter(Boolean).join("\n");
}

/** The finding, in the site's own words. */
export function renovatedNearbyFinding(r: RenovatedNearby): InsightReportContent["findings"][number] {
  const more = r.price && r.price.withWork > r.total;
  return {
    status: more ? "yellow" : r.price ? "green" : "yellow",
    title: `A Similar Home Nearby Came to About ${money(r.total)} With Renovation`,
    body: `${r.address} sold for ${money(r.salePrice)} in ${month(r.saleDate)}, then got a ${money(r.permitCost)} renovation permit. `
      + (r.price ? `The same work on top of ${PRICE[r.price.basis]} here comes to ${money(r.price.withWork)}. ` : "")
      + `It's one example, so price the work this home needs before you offer.`,
    sources: ["Nearby Sales", ...(r.price ? [r.price.basis === "your" ? "Your Answers & Calculator" : "Active Listing"] : []), "Permits & Violations"],
  };
}

/** The site's finding goes in second place, after the draft's strongest one, and never pushes the page past eight. */
export function addFinding(content: InsightReportContent, finding: InsightReportContent["findings"][number] | null): InsightReportContent {
  if (!finding) return content;
  const findings = [...content.findings.slice(0, 1), finding, ...content.findings.slice(1)].slice(0, 8);
  return { ...content, findings, sources: sourceLine(findings) };
}
