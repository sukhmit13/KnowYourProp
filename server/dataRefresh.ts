import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { refreshZoningCases, refreshZoningCasesSoon } from "./zoningCases/refresh";
import { latestACSYear, warmOfficialZIPs } from "./officialDemographics";
import { refreshIECAM } from "./iecamRefresh";
import { refreshCCAP } from "./ccapRefresh";
import { refreshSeniorCommunities } from "./seniorCommunityRefresh";
import { refreshSeniorZIPs } from "./officialSeniors";
import { refreshEVRegistrations } from './evRegistrations';
import { CITY_LISTS } from './cityLists';
import { keepCurrent } from './keptLists';
import { hmdaLists } from './hmda';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(__dirname, 'data');

const CHECK_MS = 6 * 60 * 60 * 1000; // check every 6 hours

// ── Global singleton guard (survives tsx hot-reloads) ──────────────────────
const g = global as any;

// ── Helpers ────────────────────────────────────────────────────────────────
function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)); }

// ── Cache-clear callbacks (registered by routes.ts) ────────────────────────
const callbacks: Record<string, Array<() => void>> = { capacity: [], zba: [] };
export function onRefresh(key: 'capacity' | 'zba', cb: () => void) {
  callbacks[key]?.push(cb);
}
function fire(key: string) { (callbacks[key] ?? []).forEach(cb => { try { cb(); } catch {} }); }

// Citywide lists: businesses, groceries, chargers, alderpeople, mortgage records and the rest of CITY_LISTS.
// Each decides for itself whether it is due, from the date inside the list (see keptLists.ts).
let listsPending: Promise<void> | null = null;
export function refreshLists(): Promise<void> {
  return listsPending ??= (async () => {
    for (const list of [...CITY_LISTS, ...hmdaLists()]) await keepCurrent(list).catch(e => console.error(`[lists] ${list.key}:`, e.message));
  })().finally(() => { listsPending = null; });
}

// ══════════════════════════════════════════════════════════════════════════
//  MAIN SCHEDULER
// ══════════════════════════════════════════════════════════════════════════
// ── ZBA resolution index (zba_cases table) ─────────────────────────────────
// Rebuilt monthly from every dated resolution PDF currently linked by
// chicago.gov. Attorney rankings still use a five-year query window, while
// property zoning history can use the complete indexed timeline. The script
// does an atomic swap with a sanity floor, so a failed scrape never wipes the
// existing index.
const ZBA_REFRESH_DAYS = 30;

// Staleness lives in the DB (zba_index_runs), not a file
async function zbaIndexStale(): Promise<boolean> {
  const { db } = await import('./db');
  const { zbaIndexRuns } = await import('../shared/schema');
  const { desc, eq } = await import('drizzle-orm');
  const [last] = await db.select().from(zbaIndexRuns)
    .where(eq(zbaIndexRuns.status, 'completed'))
    .orderBy(desc(zbaIndexRuns.completedAt))
    .limit(1);
  const ageDays = last?.completedAt
    ? (Date.now() - last.completedAt.getTime()) / 86_400_000
    : Infinity;
  return ageDays > ZBA_REFRESH_DAYS;
}

// Production import path: autoscale deployments can't run the hour-long scrape
// (instances are throttled/killed between requests — spawned builds die silently
// and leave 'processing' rows stuck forever). Instead, dev rebuilds write
// server/data/zba_snapshot.json, which ships with each publish; production
// imports it here in seconds, atomically.
export async function importZbaSnapshot(): Promise<boolean> {
  const snapPath = path.join(DATA, 'zba_snapshot.json');
  if (!fs.existsSync(snapPath)) {
    console.log('[data-refresh] No ZBA snapshot file — skipping import');
    return false;
  }
  const snap = JSON.parse(fs.readFileSync(snapPath, 'utf-8')) as {
    builtAt: string; pdfsProcessed: number;
    cases: Array<Record<string, any>>;
  };
  if (!snap.builtAt || !Array.isArray(snap.cases) || snap.cases.length < 200) {
    console.error('[data-refresh] ZBA snapshot malformed or too small — skipping import');
    return false;
  }

  const { db } = await import('./db');
  const { zbaCases, zbaIndexRuns } = await import('../shared/schema');
  const { eq, and, lt, sql } = await import('drizzle-orm');

  // Clean up runs stuck in 'processing' (dead spawned builds from old deploys)
  await db.update(zbaIndexRuns)
    .set({ status: 'failed', errorMessage: 'stale processing run (process died)', completedAt: new Date() })
    .where(and(eq(zbaIndexRuns.status, 'processing'),
               lt(zbaIndexRuns.createdAt, new Date(Date.now() - 6 * 3600_000))));

  // Already imported this exact snapshot? (marker stored on the run row)
  const marker = `snapshot:${snap.builtAt}`;
  const [existing] = await db.select({ id: zbaIndexRuns.id }).from(zbaIndexRuns)
    .where(and(eq(zbaIndexRuns.status, 'completed'), eq(zbaIndexRuns.errorMessage, marker)))
    .limit(1);
  if (existing) return false;

  console.log(`[data-refresh] Importing ZBA snapshot (${snap.cases.length} cases, built ${snap.builtAt})`);
  const rows = snap.cases.map(c => ({
    ...c,
    decisionDate: c.decisionDate ? new Date(c.decisionDate) : null,
  }));
  await db.transaction(async (tx) => {
    await tx.delete(zbaCases);
    const BATCH = 500;
    for (let i = 0; i < rows.length; i += BATCH) {
      await tx.insert(zbaCases).values(rows.slice(i, i + BATCH) as any);
    }
  });
  await db.insert(zbaIndexRuns).values({
    status: 'completed',
    pdfsProcessed: snap.pdfsProcessed ?? 0,
    casesExtracted: rows.length,
    errorMessage: marker,
    completedAt: new Date(),
  } as any);
  console.log('[data-refresh] ZBA snapshot imported');
  fire('zba');
  return true;
}

async function refreshZbaIndex(): Promise<void> {
  // Production never scrapes — it only imports the bundled snapshot (idempotent, fast)
  if (process.env.NODE_ENV === 'production') {
    await importZbaSnapshot();
    return;
  }

  if (!(await zbaIndexStale())) return;

  console.log('[data-refresh] ZBA attorney index stale — rebuilding (this can take over an hour)');
  // spawn (not exec): the build logs heavily and would overflow exec's maxBuffer,
  // which kills the child mid-run. Keep only a small tail of stderr for errors.
  const { spawn } = await import('child_process');
  await new Promise<void>((resolve, reject) => {
    const child = spawn('npx', ['tsx', 'scripts/build_zba_index.ts'], {
      cwd: path.join(__dirname, '..'),
    });
    let stderrTail = '';
    child.stdout.resume(); // drain and discard
    child.stderr.on('data', (d: Buffer) => {
      stderrTail = (stderrTail + d.toString()).slice(-2000);
    });
    const timer = setTimeout(() => { child.kill('SIGKILL'); }, 3 * 60 * 60 * 1000);
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) return resolve();
      reject(new Error(`build_zba_index exited with code ${code}: ${stderrTail.slice(-300)}`));
    });
  });
  console.log('[data-refresh] ZBA attorney index rebuilt');
  fire('zba');
}

async function refreshDemographicSources(): Promise<void> {
  await Promise.all([
    latestACSYear().then(() => warmOfficialZIPs()).catch(() => console.warn("[demographics-refresh] Census update unavailable; verified snapshots retained")),
    refreshIECAM().catch(() => console.warn("[demographics-refresh] IECAM update unavailable; verified snapshots retained")),
    refreshCCAP().catch(() => console.warn("[demographics-refresh] CCAP update unavailable; verified snapshots retained")),
    refreshSeniorCommunities().catch(() => console.warn("[demographics-refresh] CMAP senior update unavailable; verified snapshots retained")),
    refreshSeniorZIPs().catch(() => console.warn("[demographics-refresh] Census senior update unavailable; verified snapshots retained")),
  ]);
}

async function runAllRefreshes(): Promise<void> {
  void refreshLists();
  await refreshZoningCases().catch(e => console.error('[zoning-cases] refresh:', e.message));
  if (g.__dataRefreshing) return;
  g.__dataRefreshing = true;
  try {
    await refreshDemographicSources();
    // Its own calendar schedule is independent of other datasets' age thresholds.
    await refreshEVRegistrations().catch(e => console.error('[ev-refresh]', e.message));
    // Monthly ZBA attorney index rebuild (5-year ZBA resolutions)
    await refreshZbaIndex().catch(e => console.error('[data-refresh] zba-index error:', e.message));

    console.log('[data-refresh] Cycle complete');
  } finally {
    g.__dataRefreshing = false;
  }
}

// DB-backed staleness (ZBA index) is async, so it gets its own trigger path
function maybeRefreshForZba(): void {
  // Production: import the bundled snapshot directly (cheap + idempotent) so a
  // republish with fresher data takes effect even if the last import was recent
  if (process.env.NODE_ENV === 'production') {
    importZbaSnapshot().catch(e => console.error('[data-refresh] zba snapshot import error:', e.message));
    return;
  }
  zbaIndexStale().then(stale => {
    if (stale && !g.__dataRefreshing) {
      console.log('[data-refresh] ZBA attorney index stale — starting refresh cycle');
      runAllRefreshes();
    }
  }).catch(e => console.error('[data-refresh] zba staleness check error:', e.message));
}

export function scheduleDataRefresh(): void {
  // Its own timers decide what is due, so this is a no-op when nothing is.
  setTimeout(refreshZoningCasesSoon, 60_000).unref();
  void refreshLists();
  void refreshDemographicSources();
  // Also catch a due monthly check on startup/hot reload when other files are fresh.
  void refreshEVRegistrations().catch(e => console.error('[ev-refresh]', e.message));
  if (g.__dataRefreshScheduled) {
    if (!g.__dataRefreshing) {
      maybeRefreshForZba();
    }
    return;
  }
  g.__dataRefreshScheduled = true;

  maybeRefreshForZba();

  setInterval(() => {
    if (!g.__dataRefreshing) runAllRefreshes();
  }, CHECK_MS);
}
