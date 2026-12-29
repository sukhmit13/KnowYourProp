import crypto from "crypto";
import fs from "fs";
import { AsyncLocalStorage } from "async_hooks";
import axios from "axios";
import type { NextFunction, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "./db";
import { isFinished, type RecordParams } from "./reportRecord";

/**
 * Public facts looked up once and reused for everyone: a ZIP, tract, neighborhood
 * or property that somebody already ran is not fetched again until it expires.
 *
 * Only public lookups belong here. Nothing says who asked, and a user's own list of
 * addresses, notes and reports never comes from here. Never add an endpoint whose
 * answer depends on who is signed in.
 *
 * Kept elsewhere with their own timers: rents and commercial listings
 * (rentalCache.ts), taxes, title records, and business open/closed status.
 */
export const DEFAULT_DAYS = 14;
export const MONTHLY_DAYS = 30;

// Airbnb figures are saved by airbnbStats.ts itself, which looks for a new file every day.
const AREA = ["/api/census-acs", "/api/crime-tract-ranking"];
const PROPERTY = [
  "/api/geocoding/lookup", "/api/pins/resolve", "/api/condo-units", "/api/related-parcels", "/api/surroundings",
  "/api/permits-violations-combined", "/api/zoning-history", "/api/landmark-status",
  "/api/nmtc/check", "/api/hubzone/check", "/api/qct/check", "/api/location-incentives/check", "/api/mmrp/check",
  "/api/cha-opportunity/check", "/api/crime-stats", "/api/schools-nearby", "/api/traffic-count", "/api/comparable-sales",
  "/api/business-license-history", "/api/new-construction-nearby", "/api/sidewalk-cafe",
  "/api/short-term-rental-rules", "/api/lot-area", "/api/environment-history", "/api/getting-around",
];
export const SHARED_PATHS: ReadonlySet<string> = new Set([...AREA, ...PROPERTY]);

/** Extra checks for answers that can come back looking fine with a piece missing. */
const COMPLETE: Record<string, (body: any) => boolean> = {
  "/api/geocoding/lookup": (b) => !!b.zoning && !/unavailable/i.test(b.zoning) && !!b.officialAreas?.lot,
  "/api/pins/resolve": (b) => !!b.pin && !b.error,
  "/api/business-license-history": (b) => Array.isArray(b.businesses) && !b.missedAddresses?.length,
  "/api/environment-history": (b) => Array.isArray(b.missed) && !b.missed.length,
  "/api/getting-around": (b) => Array.isArray(b.missed) && !b.missed.length,
  "/api/permits-violations-combined": (b) => !!b.hearings && !!b.scofflaw
    && [b.permits, b.violations].every((p) => !!p && !p.apiError && !p.parseError && !p.missedAddresses?.length),
};
export const isComplete = (path: string, body: any) => isFinished(body) && !body.error && (COMPLETE[path]?.(body) ?? true)
  && !/"status":"(unknown|unavailable|error|pending)"/.test(JSON.stringify(body));

// ── Failed lookups inside a request ──────────────────────────────────
// Many lookups turn a source's error into an empty list. Watching the requests
// themselves is the only reliable way to tell "nothing found" from "source was down".
const lookups = new AsyncLocalStorage<{ failed: boolean }>();
const fetchOriginal = globalThis.fetch;
globalThis.fetch = async (...args: Parameters<typeof fetch>) => {
  const watch = lookups.getStore();
  if (!watch) return fetchOriginal(...args);
  const guard = async <T>(work: Promise<T>) => {
    try { return await work; } catch (e) { watch.failed = true; throw e; }
  };
  const res = await guard(fetchOriginal(...args));
  if (!res.ok) watch.failed = true;
  for (const read of ["json", "text", "arrayBuffer"] as const) {
    const original = res[read].bind(res) as () => Promise<any>;
    (res as any)[read] = () => guard(original());
  }
  return res;
};
axios.interceptors.response.use(undefined, (error) => {
  const watch = lookups.getStore();
  if (watch) watch.failed = true;
  return Promise.reject(error);
});

/** Runs a lookup and says whether every source it asked actually answered. */
export async function watched<T>(work: () => Promise<T>): Promise<{ value: T; allAnswered: boolean }> {
  const watch = { failed: false };
  const value = await lookups.run(watch, work);
  return { value, allAnswered: !watch.failed };
}

/** Starts a lookup that will soon be needed. Its failures never count against the answer being worked out now. */
export function getAhead(work: () => Promise<unknown>): void {
  watched(work).catch((err) => console.warn("[ahead]", err?.message));
}

const RECENT_MS = 10 * 60 * 1000;
const recents = new Map<string, { at: number; work: Promise<{ value: any; allAnswered: boolean }> }>();
/** One lookup for everyone who needs it within ten minutes. Whoever joins also learns that a source failed, and a failed one is asked again. */
export async function recent<T>(key: unknown, work: () => Promise<T>): Promise<T> {
  const id = JSON.stringify(key);
  let entry = recents.get(id);
  if (!entry || Date.now() - entry.at >= RECENT_MS) {
    const started = { at: Date.now(), work: watched(work) };
    const forget = () => { if (recents.get(id) === started) recents.delete(id); };
    started.work.then(({ allAnswered }) => { if (!allAnswered) forget(); }, forget);
    recents.set(id, entry = started);
    if (recents.size > 500) recents.delete(recents.keys().next().value!);
  }
  const outer = lookups.getStore();
  try {
    const { value, allAnswered } = await entry.work;
    if (outer && !allAnswered) outer.failed = true;
    return value;
  } catch (err) {
    if (outer) outer.failed = true;
    throw err;
  }
}

/** For work with its own backup source: a first try that failed only counts if the backup failed too. */
export async function withBackup<T>(work: () => Promise<T>, answered: (value: T) => boolean): Promise<T> {
  const outer = lookups.getStore();
  const { value } = await watched(work);
  if (outer && !answered(value)) outer.failed = true;
  return value;
}

// ── Storage ─────────────────────────────────────────────────────────
let tableReady: Promise<unknown> | null = null;
function ensureTable(): Promise<unknown> {
  tableReady ??= (async () => {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS shared_cache (
      cache_key text PRIMARY KEY, kind text NOT NULL, body text NOT NULL, fetched_at timestamptz NOT NULL DEFAULT now())`);
    await db.execute(sql`DELETE FROM shared_cache WHERE fetched_at < now() - interval '60 days'`);
  })().catch((e) => { tableReady = null; throw e; });
  return tableReady;
}

const MAX_BYTES = 12_000_000;
const hash = (value: unknown) => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function getShared<T = any>(kind: string, key: unknown, days: number): Promise<{ body: T; fetchedAt: string } | null> {
  try {
    await ensureTable();
    const r: any = await db.execute(sql`SELECT body, fetched_at FROM shared_cache
      WHERE cache_key = ${`${kind}:${hash(key)}`} AND fetched_at > now() - make_interval(days => ${days}::int)`);
    const row = r.rows?.[0];
    return row ? { body: JSON.parse(row.body), fetchedAt: new Date(row.fetched_at).toISOString() } : null;
  } catch (err) {
    console.error("[sharedCache] Could not read:", (err as Error).message);
    return null;
  }
}

export async function putShared(kind: string, key: unknown, body: unknown): Promise<void> {
  try {
    const json = JSON.stringify(body);
    if (!json || json.length > MAX_BYTES) return;
    await ensureTable();
    await db.execute(sql`INSERT INTO shared_cache (cache_key, kind, body, fetched_at) VALUES (${`${kind}:${hash(key)}`}, ${kind}, ${json}, now())
      ON CONFLICT (cache_key) DO UPDATE SET body = EXCLUDED.body, fetched_at = now()`);
  } catch (err) {
    console.error("[sharedCache] Could not save:", (err as Error).message);
  }
}

const running = new Map<string, Promise<any>>();
/** The saved answer, else one lookup that everyone asking at the same moment shares. Null is never saved. */
export async function remember<T>(kind: string, key: unknown, days: number, live: () => Promise<T>, keep: (value: T) => boolean = () => true): Promise<T> {
  const id = `${kind}:${hash(key)}`;
  const current = running.get(id);
  if (current) return current;
  const work = (async () => {
    const saved = await getShared<T>(kind, key, days);
    if (saved) return saved.body;
    const value = await live();
    if (value != null && keep(value)) await putShared(kind, key, value);
    return value;
  })().finally(() => running.delete(id));
  running.set(id, work);
  return work;
}

// ── Endpoint answers ─────────────────────────────────────────────────
// Saved answers were worked out by this version of the site. A publish that changes
// the server starts fresh, so a correction shows up at once instead of two weeks later.
const VERSION = (() => {
  if (process.env.NODE_ENV !== "production") return `dev-${Date.now()}`;
  try { return crypto.createHash("sha256").update(fs.readFileSync(process.argv[1])).digest("hex").slice(0, 16); }
  catch { return `start-${Date.now()}`; }
})();

function answerKey(path: string, params: RecordParams): unknown {
  const clean = Object.entries(params).filter(([, v]) => v != null && v !== "")
    .map(([k, v]) => [k, typeof v === "string" ? v.trim().toLowerCase().replace(/\s+/g, " ") : typeof v === "number" ? String(v) : v] as const)
    .sort(([a], [b]) => a.localeCompare(b));
  return [VERSION, path, clean];
}

/** Marks when the data behind an answer was really collected, so a report never dates reused data as today's. */
export const COLLECTED_HEADER = "X-Data-Collected";

const inFlight = new Map<string, Promise<{ body: unknown; fetchedAt: string } | null>>();

/** Must be registered after captureReportData, so reused answers are saved with the report too. */
export function shareAnswers() {
  return async (req: Request, res: Response, next: NextFunction) => {
    const path = req.originalUrl.split("?")[0].toLowerCase();
    if (!SHARED_PATHS.has(path) || !["GET", "POST"].includes(req.method)) return next();
    const { refresh, ...params } = { ...(req.query as RecordParams), ...(req.method === "POST" && req.body ? req.body : {}) } as RecordParams;
    const key = answerKey(path, params);
    if (!refresh) {
      const saved = await getShared("answer", key, DEFAULT_DAYS);
      if (saved) {
        res.setHeader(COLLECTED_HEADER, saved.fetchedAt);
        return res.json(saved.body);
      }
    }
    // The same question may already be on its way, often because the server started it early. Only a full answer
    // is passed on; after anything less, this request looks for itself.
    const id = hash(key);
    const joined = refresh ? null : await inFlight.get(id);
    if (joined) {
      res.setHeader(COLLECTED_HEADER, joined.fetchedAt);
      return res.json(joined.body);
    }
    let settle!: (answer: { body: unknown; fetchedAt: string } | null) => void;
    const work = new Promise<{ body: unknown; fetchedAt: string } | null>((resolve) => { settle = resolve; });
    inFlight.set(id, work);
    const finish = (answer: { body: unknown; fetchedAt: string } | null) => {
      settle(answer);
      if (inFlight.get(id) === work) inFlight.delete(id);
    };
    res.once("close", () => finish(null)); // no answer was sent
    const watch = { failed: false };
    const send = res.json.bind(res);
    res.json = (body: unknown) => {
      const whole = res.statusCode === 200 && !watch.failed && isComplete(path, body);
      if (whole) void putShared("answer", key, body);
      else if (res.statusCode === 200) console.log(`[sharedCache] Not kept, a source did not fully answer: ${path}`);
      finish(whole ? { body, fetchedAt: new Date().toISOString() } : null);
      return send(body);
    };
    lookups.run(watch, next);
  };
}
