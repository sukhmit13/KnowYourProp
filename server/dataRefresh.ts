import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';
import { refreshZoningCases, refreshZoningCasesSoon } from "./zoningCases/refresh";
import { latestACSYear, warmOfficialZIPs } from "./officialDemographics";
import { refreshIECAM } from "./iecamRefresh";
import { refreshCCAP } from "./ccapRefresh";
import { refreshSeniorCommunities } from "./seniorCommunityRefresh";
import { refreshSeniorZIPs } from "./officialSeniors";
import { refreshEVRegistrations } from './evRegistrations';
import { CITY_LISTS } from './cityLists';
import { keepCurrent } from './keptLists';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(__dirname, 'data');

const CHECK_MS = 6 * 60 * 60 * 1000; // check every 6 hours

// ── Global singleton guard (survives tsx hot-reloads) ──────────────────────
const g = global as any;

// ── Helpers ────────────────────────────────────────────────────────────────
function fileAgeDays(filePath: string): number {
  try { return (Date.now() - fs.statSync(filePath).mtimeMs) / 86_400_000; }
  catch { return Infinity; }
}

function needsRefresh(filePath: string, thresholdDays: number): boolean {
  return fileAgeDays(filePath) > thresholdDays;
}

function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)); }

// ── Cache-clear callbacks (registered by routes.ts) ────────────────────────
const callbacks: Record<string, Array<() => void>> = { capacity: [], zba: [] };
export function onRefresh(key: 'capacity' | 'zba', cb: () => void) {
  callbacks[key]?.push(cb);
}
function fire(key: string) { (callbacks[key] ?? []).forEach(cb => { try { cb(); } catch {} }); }

// Citywide lists: businesses, groceries, dispensaries, chargers, alderpeople, Metra totals, SBA links.
// Each decides for itself whether it is due, from the date inside the list (see keptLists.ts).
let listsPending: Promise<void> | null = null;
export function refreshLists(): Promise<void> {
  return listsPending ??= (async () => {
    for (const list of CITY_LISTS) await keepCurrent(list).catch(e => console.error(`[lists] ${list.key}:`, e.message));
  })().finally(() => { listsPending = null; });
}

// ══════════════════════════════════════════════════════════════════════════
//  ANNUAL: HMDA LAR data (CFPB releases previous year's data each March)
//  Schedule: check in March or later each year; retry every 30 days until
//  the new year's dataset is published (1-year lag: 2025 data → March 2026)
// ══════════════════════════════════════════════════════════════════════════
const HMDA_STATE_FILE = path.join(DATA, 'hmda_refresh_state.json');
const HMDA_RETRY_DAYS = 30;

function hmdaTargetYear(): number {
  // CFPB releases year N-1 data each March; before March we still target N-2
  const now = new Date();
  const month = now.getMonth(); // 0 = Jan, 2 = March
  const year  = now.getFullYear();
  return month >= 2 ? year - 1 : year - 2;
}

function hmdaHasData(year: number): boolean {
  const suffix = year === 2024 ? '' : `_${year}`;
  return fs.existsSync(path.join(DATA, `hmda_by_tract${suffix}.json`));
}

function hmdaReadState(): { lastAttempt: string | null; lastSuccess: string | null; latestYear: number | null } {
  try {
    if (fs.existsSync(HMDA_STATE_FILE)) return JSON.parse(fs.readFileSync(HMDA_STATE_FILE, 'utf-8'));
  } catch {}
  return { lastAttempt: null, lastSuccess: null, latestYear: null };
}

function hmdaWriteState(state: { lastAttempt: string; lastSuccess: string | null; latestYear: number | null }): void {
  try { fs.writeFileSync(HMDA_STATE_FILE, JSON.stringify(state, null, 2)); } catch {}
}

async function refreshHmda(): Promise<void> {
  const targetYear = hmdaTargetYear();
  const now = new Date();

  // Before March: target data year isn't out yet
  if (now.getMonth() < 2) {
    console.log(`[hmda-refresh] Before March — ${targetYear} data not expected yet, skipping`);
    return;
  }

  // Already have this year's data
  if (hmdaHasData(targetYear)) {
    console.log(`[hmda-refresh] ${targetYear} data already present — no refresh needed`);
    return;
  }

  // Check retry throttle (don't hammer CFPB more than once every 30 days)
  const state = hmdaReadState();
  if (state.lastAttempt) {
    const daysSince = (Date.now() - new Date(state.lastAttempt).getTime()) / 86_400_000;
    if (daysSince < HMDA_RETRY_DAYS) {
      const daysLeft = Math.ceil(HMDA_RETRY_DAYS - daysSince);
      console.log(`[hmda-refresh] Last attempt was ${Math.floor(daysSince)}d ago — retry in ~${daysLeft}d`);
      return;
    }
  }

  console.log(`[hmda-refresh] Attempting to download ${targetYear} HMDA Cook County data...`);
  hmdaWriteState({ ...state, lastAttempt: now.toISOString() });

  try {
    const scriptPath = path.join(__dirname, '..', 'script', 'build_hmda_2025.mjs');
    execSync(`node "${scriptPath}" ${targetYear}`, { stdio: 'inherit', timeout: 300_000 });

    // Verify the file was actually written
    if (!hmdaHasData(targetYear)) {
      console.warn(`[hmda-refresh] Script completed but output file missing — will retry in ${HMDA_RETRY_DAYS}d`);
      return;
    }

    hmdaWriteState({ lastAttempt: now.toISOString(), lastSuccess: now.toISOString(), latestYear: targetYear });
    console.log(`[hmda-refresh] ${targetYear} HMDA data successfully downloaded and processed`);
  } catch (err: any) {
    // Exit code 2 from the script = data not published yet
    const notYet = err?.status === 2 || err?.message?.includes('exit code 2');
    if (notYet) {
      console.log(`[hmda-refresh] ${targetYear} HMDA data not yet published — will retry in ${HMDA_RETRY_DAYS}d`);
    } else {
      console.warn(`[hmda-refresh] Download failed: ${err.message} — will retry in ${HMDA_RETRY_DAYS}d`);
    }
  }
}

// ══════════════════════════════════════════════════════════════════════════
//  MAIN SCHEDULER
// ══════════════════════════════════════════════════════════════════════════
// ── Contractor rankings (server/data/contractors/rankings.json) ────────────
// Rebuilt monthly by re-running the build script (fetches 5 years of permits
// from the Chicago Data Portal). Runs async so the event loop is not blocked.
const CONTRACTOR_RANKINGS = path.join(DATA, 'contractors', 'rankings.json');
const CONTRACTOR_REFRESH_DAYS = 30;

async function refreshContractorRankings(): Promise<void> {
  if (!needsRefresh(CONTRACTOR_RANKINGS, CONTRACTOR_REFRESH_DAYS)) return;
  console.log('[data-refresh] Contractor rankings stale — rebuilding (this takes a few minutes)');
  const { exec } = await import('child_process');
  await new Promise<void>((resolve, reject) => {
    exec('npx tsx scripts/build_contractor_index.ts', {
      cwd: path.join(__dirname, '..'),
      timeout: 30 * 60 * 1000,
      maxBuffer: 32 * 1024 * 1024,
    }, (err, _stdout, stderr) => {
      if (err) return reject(new Error(`build_contractor_index failed: ${err.message} ${String(stderr).slice(0, 300)}`));
      resolve();
    });
  });
  console.log('[data-refresh] Contractor rankings rebuilt');
}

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
    // Annual HMDA (March+, retries every 30 days until published)
    await refreshHmda().catch(e => console.error('[hmda-refresh] error:', e.message));

    // Monthly contractor rankings rebuild (5-year permit index)
    await refreshContractorRankings().catch(e => console.error('[data-refresh] contractor-rankings error:', e.message));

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
      const needsNow = needsRefresh(CONTRACTOR_RANKINGS, CONTRACTOR_REFRESH_DAYS);
      if (needsNow) {
        console.log('[data-refresh] Hot-reload: stale files detected — refreshing');
        runAllRefreshes();
      } else {
        maybeRefreshForZba();
      }
    }
    return;
  }
  g.__dataRefreshScheduled = true;

  const needsContractors = needsRefresh(CONTRACTOR_RANKINGS, CONTRACTOR_REFRESH_DAYS);

  // Log HMDA status on startup
  const hmdaTarget = hmdaTargetYear();
  if (hmdaHasData(hmdaTarget)) {
    console.log(`[hmda-refresh] ${hmdaTarget} data present — next check March ${hmdaTarget + 2}`);
  } else if (new Date().getMonth() < 2) {
    console.log(`[hmda-refresh] Before March — ${hmdaTarget} data not expected yet`);
  } else {
    const hmdaState = hmdaReadState();
    const daysSince = hmdaState.lastAttempt
      ? (Date.now() - new Date(hmdaState.lastAttempt).getTime()) / 86_400_000
      : Infinity;
    const daysLeft = Math.max(0, Math.ceil(HMDA_RETRY_DAYS - daysSince));
    console.log(`[hmda-refresh] ${hmdaTarget} data missing — will attempt in ~${daysLeft}d`);
  }

  if (needsContractors) {
    console.log('[data-refresh] Stale datasets found — starting refresh cycle');
    runAllRefreshes();
  } else {
    maybeRefreshForZba();
  }

  setInterval(() => {
    if (!g.__dataRefreshing) runAllRefreshes();
  }, CHECK_MS);
}
