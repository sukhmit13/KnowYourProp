import { BUSINESS_USES } from '@shared/businessUses';
import type { Run } from '@shared/schema';

/** The same endpoint the report page uses, so an answer never depends on who asked. */
export async function localApi<T = any>(pathname: string, body?: unknown): Promise<T | null> {
  const port = process.env.PORT || 5000;
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`, body === undefined
    ? undefined
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) return null;
  return res.json() as Promise<T>;
}

/** The project and property details every incentive check uses: page, PDF and Insight Report. */
export function incentiveContext(run: Pick<Run, 'lastProjectType' | 'lastRole' | 'lastTransactionType' | 'listingData'>, d: { tax?: any; pinDetail?: any }) {
  const use = run.lastProjectType ?? null;
  const propertyClass = d.tax?.propertyClass ?? d.pinDetail?.characteristicsData?.propertyClass ?? null;
  const units = parseInt(String((run.listingData as any)?.unitCount ?? d.tax?.apartments ?? ''), 10);
  return {
    role: run.lastRole ?? null, transactionType: run.lastTransactionType ?? null, projectType: use,
    projectCategory: BUSINESS_USES.find((b) => b.name === use)?.category ?? null, propertyClass,
    unitCount: Number.isFinite(units) ? units : null,
    isCondo: d.pinDetail?.characteristicsData?.isCondo === true || /^299$/.test(String(propertyClass ?? '').replace(/\D/g, '')),
  };
}
