import { BUSINESS_USES } from '@shared/businessUses';
import type { Run } from '@shared/schema';
import { permitsAt } from '@shared/permitUnits';
import { countyUnits, listingUnits, propertyUnits } from '@shared/propertyUnits';

/** The same endpoint the report page uses, so an answer never depends on who asked. */
export async function localApi<T = any>(pathname: string, body?: unknown): Promise<T | null> {
  const port = process.env.PORT || 5000;
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`, body === undefined
    ? undefined
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) return null;
  return res.json() as Promise<T>;
}

/** The same count of homes the report page uses. */
export const reportUnits = (run: { address: string; listingData?: unknown; manualUnits?: number | null }, d: { tax?: any; pinDetail?: any; listing?: any; permits?: any }) => propertyUnits({
  chosen: run.manualUnits,
  // A nearest-parcel match describes someone else's building.
  county: d.pinDetail?.source === 'geo_fallback' || d.pinDetail?.source === 'address_neighbor' ? null : countyUnits(d.tax, d.pinDetail),
  listing: listingUnits(d.listing, run.listingData),
  permits: permitsAt([run.address, d.pinDetail?.source === 'address_matcher' ? d.pinDetail.filedAs : null], d.permits),
});

/** The project and property details every incentive check uses: page, PDF and Insight Report. */
export function incentiveContext(run: Pick<Run, 'address' | 'lastProjectType' | 'lastRole' | 'lastTransactionType' | 'listingData'> & { manualUnits?: number | null }, d: { tax?: any; pinDetail?: any; listing?: any; permits?: any }) {
  const use = run.lastProjectType ?? null;
  const propertyClass = d.tax?.propertyClass ?? d.pinDetail?.characteristicsData?.propertyClass ?? null;
  return {
    role: run.lastRole ?? null, transactionType: run.lastTransactionType ?? null, projectType: use,
    projectCategory: BUSINESS_USES.find((b) => b.name === use)?.category ?? null, propertyClass,
    unitCount: reportUnits(run, d).count,
    isCondo: d.pinDetail?.characteristicsData?.isCondo === true || /^299$/.test(String(propertyClass ?? '').replace(/\D/g, '')),
  };
}
