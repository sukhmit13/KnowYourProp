import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { MONTHLY_DAYS, getShared, putShared } from './sharedCache';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const RAIL_DATASET = 't2rn-p8d7';
const BUS_DATASET  = 'bynn-gwxy';
const BASE_URL     = 'https://data.cityofchicago.org/resource';
const PAGE_SIZE    = 50000;

export const RAIL_FILE = path.join(__dirname, 'data', 'cta_ridership.json');
export const BUS_FILE  = path.join(__dirname, 'data', 'cta_bus_ridership.json');

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours — safe for 32-bit setInterval

// Callbacks registered by routes.ts so cache can be cleared after refresh
const onRefreshComplete: Array<() => void> = [];
export function onRidershipRefresh(cb: () => void) {
  onRefreshComplete.push(cb);
}

// Use process-level flag so hot-reloads don't create duplicate schedulers
const g = global as any;

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function fetchAll(dataset: string, order: string): Promise<any[]> {
  const rows: any[] = [];
  let offset = 0;
  while (true) {
    const params = new URLSearchParams({
      '$limit':  String(PAGE_SIZE),
      '$offset': String(offset),
      '$order':  order,
    });
    const resp = await fetch(`${BASE_URL}/${dataset}.json?${params}`, { signal: AbortSignal.timeout(60000) });
    if (!resp.ok) throw new Error(`HTTP ${resp.status} from ${dataset}`);
    const page: any[] = await resp.json();
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
    await sleep(500);
  }
  return rows;
}

function toMonthKey(s: string) { return s.substring(0, 7); }

async function fetchRailRidership(): Promise<Record<string, any>> {
  console.log('[ridership-refresh] Fetching CTA rail ridership...');
  const rows = await fetchAll(RAIL_DATASET, 'station_id,month_beginning');
  const out: Record<string, any> = {};
  for (const r of rows) {
    const id = r.station_id; if (!id) continue;
    if (!out[id]) out[id] = { name: r.stationame || '', stationId: id, months: {} };
    const m = toMonthKey(r.month_beginning || ''); if (!m) continue;
    out[id].months[m] = {
      weekday:  Math.round(parseFloat(r.avg_weekday_rides || '0') * 10) / 10,
      saturday: Math.round(parseFloat(r.avg_saturday_rides || '0') * 10) / 10,
      sunday:   Math.round(parseFloat(r.avg_sunday_holiday_rides || '0') * 10) / 10,
      total:    parseInt(r.monthtotal || '0', 10),
    };
  }
  console.log(`[ridership-refresh] Rail done — ${Object.keys(out).length} stations, ${rows.length} rows`);
  return out;
}

async function fetchBusRidership(): Promise<Record<string, any>> {
  console.log('[ridership-refresh] Fetching CTA bus ridership...');
  const rows = await fetchAll(BUS_DATASET, 'route,month_beginning');
  const out: Record<string, any> = {};
  for (const r of rows) {
    const route = r.route; if (!route) continue;
    if (!out[route]) out[route] = { route, routeName: r.routename || '', months: {} };
    const m = toMonthKey(r.month_beginning || ''); if (!m) continue;
    out[route].months[m] = {
      weekday:  Math.round(parseFloat(r.avg_weekday_rides || '0') * 10) / 10,
      saturday: Math.round(parseFloat(r.avg_saturday_rides || '0') * 10) / 10,
      sunday:   Math.round(parseFloat(r.avg_sunday_holiday_rides || '0') * 10) / 10,
      total:    parseInt(r.monthtotal || '0', 10),
    };
  }
  console.log(`[ridership-refresh] Bus done — ${Object.keys(out).length} routes, ${rows.length} rows`);
  return out;
}

// CTA posts new ridership once a month, so each set is downloaded monthly. The date lives in
// the database: file dates on the server reset with every publish and say nothing about age.
const SETS = [
  { key: 'cta-rail', file: RAIL_FILE, fetch: fetchRailRidership },
  { key: 'cta-bus', file: BUS_FILE, fetch: fetchBusRidership },
];
const applied: Record<string, string> = {};

async function runRefresh(): Promise<void> {
  if (g.__ridershipRefreshing) return;
  g.__ridershipRefreshing = true;
  let changed = false;
  try {
    for (const set of SETS) {
      try {
        let saved = await getShared('ridership', set.key, MONTHLY_DAYS);
        if (!saved) {
          const body = await set.fetch();
          if (!Object.keys(body).length) throw new Error('the City returned no rows');
          await putShared('ridership', set.key, body);
          saved = { body, fetchedAt: new Date().toISOString() };
        }
        if (applied[set.key] === saved.fetchedAt) continue;
        fs.writeFileSync(set.file, JSON.stringify(saved.body), 'utf-8');
        applied[set.key] = saved.fetchedAt;
        changed = true;
        console.log(`[ridership-refresh] ${set.key} collected ${saved.fetchedAt.slice(0, 10)}, next download after ${MONTHLY_DAYS} days`);
      } catch (err: any) {
        console.error(`[ridership-refresh] ${set.key} kept as it was:`, err.message);
      }
    }
    if (changed) onRefreshComplete.forEach(cb => { try { cb(); } catch {} });
  } finally {
    g.__ridershipRefreshing = false;
  }
}

export function scheduleRidershipRefresh(): void {
  void runRefresh();
  if (g.__ridershipScheduled) return; // one timer across hot reloads
  g.__ridershipScheduled = true;
  setInterval(() => void runRefresh(), CHECK_INTERVAL_MS);
}
