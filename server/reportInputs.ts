import { officialUse, useCategory } from '@shared/projectUses';
import type { Run } from '@shared/schema';
import { permitsAt } from '@shared/permitUnits';
import { countyUnits, listingUnits, propertyUnits, filedUnits } from '@shared/propertyUnits';

/** The same endpoint the report page uses, so an answer never depends on who asked. */
export async function localApi<T = any>(pathname: string, body?: unknown): Promise<T | null> {
  const port = process.env.PORT || 5000;
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`, body === undefined
    ? undefined
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) return null;
  return res.json() as Promise<T>;
}

/** Whether the site's own address lookup turns this address away as outside Chicago. A lookup that fails says nothing. */
export async function localLookupIsOutside(address: string): Promise<boolean> {
  const res = await fetch(`http://127.0.0.1:${process.env.PORT || 5000}/api/geocoding/lookup`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ address }), signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  return res?.status === 422 && (await res.json().catch(() => null))?.message === 'OUTSIDE_CHICAGO';
}

/** The same count of homes the report page uses. */
export const reportUnits = (run: { address: string; listingData?: unknown; manualUnits?: number | null }, d: { tax?: any; pinDetail?: any; listing?: any; permits?: any }) => propertyUnits({
  chosen: run.manualUnits,
  county: countyUnits(d.tax, d.pinDetail),
  sale: filedUnits(d.pinDetail?.saleHistory),
  listing: listingUnits(d.listing, run.listingData),
  permits: permitsAt([run.address, d.pinDetail?.source === 'address_matcher' ? d.pinDetail.filedAs : null], d.permits),
});

/** The project and property details every incentive check uses: page, PDF and Insight Report. */
export function incentiveContext(run: Pick<Run, 'address' | 'lastProjectType' | 'lastRole' | 'lastTransactionType' | 'lastEntityType' | 'listingData'> & { manualUnits?: number | null }, d: { tax?: any; pinDetail?: any; listing?: any; permits?: any }) {
  const use = officialUse(run.lastProjectType);
  const propertyClass = d.tax?.propertyClass ?? d.pinDetail?.characteristicsData?.propertyClass ?? null;
  return {
    role: run.lastRole ?? null, transactionType: run.lastTransactionType ?? null, entityType: run.lastEntityType ?? null, projectType: use,
    projectCategory: useCategory(use), propertyClass,
    unitCount: reportUnits(run, d).count,
    isCondo: d.pinDetail?.characteristicsData?.isCondo === true || /^299$/.test(String(propertyClass ?? '').replace(/\D/g, '')),
  };
}
