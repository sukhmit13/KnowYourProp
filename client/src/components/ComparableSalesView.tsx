import { listingSearch } from "@shared/mapLink";
import { useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";

interface Comparable {
  pin: string; address: string; salePrice: number; saleDate: string;
  sqft: number | null; beds: number | null; fullBaths: number | null; halfBaths: number | null; units?: number | null; buildings?: number | null; filedUnits?: number | null;
  distanceMiles: number; pricePerSqft: number | null; pricePerUnit?: number | null; propertyClass: string;
  alike?: boolean; kind?: string | null; advertised?: boolean | null; work?: string | null;
  other?: { amount: number; items: string | null } | null;
  permits?: { type: string; date: string; cost: number | null }[] | null;
  recordUrl?: string | null;
}
interface CompsData {
  comparables: Comparable[];
  marketAnalysis: {
    medianSalePrice: number | null; medianPricePerSqft: number | null; medianPricePerUnit?: number | null;
    priceRange: { low: number; high: number; middleHalf?: boolean } | null;
    basedOnComps: number; basis?: "units" | "size" | "class"; notCounted?: number;
  };
  searchParams: { radiusMiles: number; monthsBack: number; propertyClass: string };
  subject?: { units: number | null; buildings: number | null; sqft: number | null };
  totalCandidates: number;
  source?: "state" | "county"; through?: string | null;
  error: string | null;
}

const money = (n: number) => n >= 999_500 ? `$${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M` : n >= 1_000 ? `$${Math.round(n / 1_000)}K` : `$${Math.round(n)}`;
const month = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" });
const day = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

function Sale({ sale, rank }: { sale: Comparable; rank: number }) {
  const condo = sale.propertyClass === "299";
  const facts = [
    sale.filedUnits && !condo ? `County says ${sale.units} ${sale.units === 1 ? "unit" : "units"}, filing says ${sale.filedUnits}` : sale.units && sale.units > 1 && !condo ? `${sale.units} units${sale.buildings && sale.buildings > 1 ? ` in ${sale.buildings} buildings` : ""}` : null,
    sale.sqft && `${sale.sqft.toLocaleString("en-US")} sq ft`, sale.beds != null && `${sale.beds} bed`,
    sale.fullBaths != null && `${sale.fullBaths}${sale.halfBaths ? ".5" : ""} bath`,
  ].filter(Boolean);
  // Work after the sale is the new owner's, and says nothing about what the buyer paid for.
  const permits = (sale.permits ?? []).slice(0, 3);
  return <div className="cmp-card" data-testid={`card-comp-${rank}`}>
    <div className="cmp-crow">
      <span className="cmp-rk">{rank}</span>
      <div className="cmp-bd">
        <div className="cmp-addr">{sale.address
          ? <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${sale.address}, Chicago, IL`)}`} target="_blank" rel="noopener noreferrer" data-testid={`text-comp-address-${rank}`}>{sale.address}</a>
          : `PIN ${sale.pin}`}</div>
        <div className="cmp-meta"><span>Sold {month(sale.saleDate)}</span><span>{sale.distanceMiles < 0.1 ? "Under 0.1 mi" : `${sale.distanceMiles} mi`}</span>{facts.length > 0 && <span>{facts.join(" · ")}</span>}</div>
      </div>
      <div className="cmp-right">
        <div className="cmp-price" data-testid={`text-comp-price-${rank}`}>{money(sale.salePrice)}</div>
        {sale.pricePerSqft ? <div className="cmp-ppsf">${sale.pricePerSqft} / sq ft</div> : null}
        {sale.pricePerUnit ? <div className="cmp-ppsf">{money(sale.pricePerUnit)} / unit</div> : null}
      </div>
    </div>
    <div className="cmp-notes">
      {(sale.kind || sale.advertised === false || sale.work) && <div className="cmp-chips">
        {sale.kind && <span className="cmp-chip warn">{sale.kind}, Not Counted</span>}
        {sale.advertised === false && <span className="cmp-chip">Not Advertised for Sale</span>}
        {sale.work && <span className="cmp-chip">{sale.work}, per Filing</span>}
      </div>}
      {sale.other && <div>Price includes {money(sale.other.amount)} for {sale.other.items || "equipment or other items"}</div>}
      {permits.map((p, i) => <div key={i}>{p.type} permit{condo ? " on the building" : ""}, {month(p.date)}, {p.date <= sale.saleDate.slice(0, 10) ? "before" : "after"} the sale{p.cost ? `, ${money(p.cost)} reported cost` : ""}</div>)}
      {sale.permits === null && <div>City permits could not be checked</div>}
      <div className="cmp-links">
        {sale.address && <a href={listingSearch(sale.address, "sold")} target="_blank" rel="noopener noreferrer">Find the listing</a>}
        {sale.recordUrl && <a href={sale.recordUrl} target="_blank" rel="noopener noreferrer">State filing</a>}
        <a href={`https://www.cookcountyassessor.com/pin/${sale.pin.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" data-testid={`link-comp-assessor-${rank}`}>Assessor record</a>
      </div>
    </div>
  </div>;
}

const Tile = ({ l, n, s }: { l: string; n: string; s: string }) => <div className="kyp-cxtile"><div className="l">{l}</div><div className="n">{n}</div><div className="s">{s}</div></div>;

export function ComparableSalesView({ compsData, isLoading }: { compsData: CompsData | null | undefined; isLoading: boolean }) {
  const [all, setAll] = useState(false);
  if (isLoading) return <div className="space-y-2 pt-2" aria-label="Loading nearby sales"><Skeleton className="h-24 w-full rounded-lg" /><Skeleton className="h-16 w-full rounded-lg" /><Skeleton className="h-16 w-full rounded-lg" /></div>;
  if (!compsData) return null;

  const { comparables, marketAnalysis: m, searchParams: { radiusMiles, monthsBack, propertyClass }, subject, error } = compsData;
  const units = subject?.units, sales = (n: number) => `${n} sale${n === 1 ? "" : "s"}`;
  const what = m.basis === "units" ? (units! <= 6 ? `of ${units}-unit properties` : "of buildings with a similar number of units")
    : m.basis === "size" ? "within 25% of this property's size" : "of the same property type, any size";
  return <div className="kyp-comps-view" data-testid="comparable-sales-view">
    {m.priceRange && <>
      <div className="kyp-cxtiles">
        {m.medianSalePrice != null && <Tile l="Typical Sale Price" n={money(m.medianSalePrice)} s="half sold for more, half for less" />}
        <Tile l="Price Range" n={`${money(m.priceRange.low)} to ${money(m.priceRange.high)}`} s={m.priceRange.middleHalf ? "the middle half of these sales" : "lowest to highest"} />
        {m.medianPricePerSqft != null && <Tile l="Typical per Sq Ft" n={`$${Math.round(m.medianPricePerSqft)}`} s="building size from the Assessor" />}
        {m.medianPricePerUnit != null && <Tile l="Typical per Unit" n={money(m.medianPricePerUnit)} s="price divided by homes" />}
      </div>
      <p className="cmp-basis" data-testid="text-comps-basis">From <b>{sales(m.basedOnComps)}</b> {what}, within {radiusMiles} miles in the last {monthsBack} months.
        {m.notCounted ? ` Another ${sales(m.notCounted)} by a bank, court, government or auction ${m.notCounted === 1 ? "is" : "are"} left out of these figures.` : ""} Condition is not known.</p>
    </>}
    {error ? <p className="kyp-emptypanel">{error}</p>
      : comparables.length === 0 ? <p className="kyp-emptypanel">No market sales of the same property class ({propertyClass}) were recorded within {radiusMiles} miles in the last {monthsBack} months. Recent deeds can take several weeks to appear.</p>
      : radiusMiles > 0.75 && <p className="cmp-basis">No sales were found within 0.75 miles, so this looks out to {radiusMiles} miles.</p>}

    {comparables.map((sale, i) => <div key={sale.pin + sale.saleDate} className={!all && i >= 5 ? "hidden print:block" : undefined}><Sale sale={sale} rank={i + 1} /></div>)}
    {comparables.length > 5 && <button type="button" className="kyp-morelink" aria-expanded={all} onClick={() => setAll(!all)} data-testid="btn-comps-show-all">{all ? "Show fewer" : `Show all ${comparables.length}`}</button>}

    <div className="kyp-src">Public records do not say what condition a property was in, so permits are shown as a clue: City renovation and new-construction permits since five years before the search period. {comparables.length > 0 && `The closest matches come first, by ${units && units >= 2 ? "number of units (when the county and the sale filing agree)" : "size"}, then distance, size and date. `}Several properties sold at one price are left out, and so are transfers between relatives. Not an appraisal. {compsData.source === "county"
      ? "The state's sale filings could not be read, so these come from the county's sale file, which is slower and does not mark bank-owned sales. Source: Cook County Assessor sales."
      : <>Sources: <a href="https://data.illinois.gov/d/it54-y4c6" target="_blank" rel="noopener noreferrer">Illinois transfer filings</a>{compsData.through ? ` recorded through ${day(compsData.through)}` : ""}; Cook County Assessor for type, size and units; City of Chicago permits.</>}</div>
  </div>;
}
