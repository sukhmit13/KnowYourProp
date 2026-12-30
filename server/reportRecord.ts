import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "./db";

/**
 * THE REPORT RECORD: the saved copy of what a report showed, and the single
 * source of truth for everything made from it (Insight Report, PDF, chatbot).
 *
 * The owner's open report page sends its report number with each data request
 * (client/src/lib/reportScope.ts). The server then keeps its own copy of the
 * answer it sends. Nothing the browser says about the data itself is stored.
 *
 * New consumers must read through `ReportRecord.use`, never fetch on their own.
 */
const SECTIONS: Record<string, string> = {
  "/api/geocoding/lookup": "Location, zoning district, ward and official areas",
  "/api/pins/resolve": "County record: parcel, characteristics, sales, assessments, appeals and exemptions",
  "/api/property-tax": "Property taxes and building facts",
  "/api/lien-search": "Ownership, recorded deeds, mortgages and liens",
  "/api/debt-snapshot": "Recorded debt",
  "/api/related-parcels": "Related parcels",
  "/api/permits-violations-combined": "Building permits and violations",
  "/api/places-nearby": "Closest places",
  "/api/surroundings": "Surroundings",
  "/api/vacant-buildings": "Vacant buildings nearby",
  "/api/getting-around": "Rides without a transfer, Divvy, street direction and permit parking",
  "/api/service-requests": "311 reports nearby: water, sewers, rats and dumping",
  "/api/zoning-history": "Zoning and land-use history",
  "/api/zoning": "Zoning rules",
  "/api/zoning/check-compatibility": "Zoning compatibility with the selected use",
  "/api/zba-approvals": "Zoning Board approvals",
  "/api/commercial-zoning-nearby": "Commercial zoning next to the lot",
  "/api/zoning-cases/ward": "Who has filed zoning cases in the ward",
  "/api/zoning-cases/similar": "Zoning Board decisions on the same kind of use",
  "/api/landmark-status": "Landmark and historic status",
  "/api/landmarks-designated/nearby": "Designated landmarks nearby",
  "/api/incentives": "Incentives: every program and its status",
  "/api/sbif/check": "Small Business Improvement Fund",
  "/api/nmtc/check": "New Markets Tax Credit",
  "/api/mmrp/check": "Micro-Market Recovery Program",
  "/api/hubzone/check": "HUBZone",
  "/api/qct/check": "Qualified Census Tract",
  "/api/cha-opportunity/check": "CHA opportunity area",
  "/api/location-incentives/check": "Location incentive areas",
  "/api/tod/status": "Transit-oriented development",
  "/api/transit/nearby": "Transit nearby",
  "/api/traffic-count": "Traffic counts",
  "/api/crime-stats": "Crime near the property",
  "/api/crime-tract-ranking": "Crime ranking by community area",
  "/api/schools-nearby": "Schools nearby",
  "/api/childcare": "Childcare access",
  "/api/childcare-capacity": "Childcare capacity",
  "/api/childcare-capacity-zip": "Childcare capacity by ZIP",
  "/api/childcare-enhanced": "Childcare demand",
  "/api/childcare-enhanced-zip": "Childcare demand by ZIP",
  "/api/day-care/nearby": "Licensed day cares nearby",
  "/api/daycare-prices": "Prices nearby daycare centers post on their own websites",
  "/api/grocery": "Grocery access",
  "/api/google-places": "Nearby businesses on Google Maps",
  "/api/open-status": "Open or closed status of licensed businesses on Google Maps",
  "/api/hotels/nearby": "Licensed hotels nearby",
  "/api/restaurants/nearby": "Licensed restaurants nearby",
  "/api/coffee-shops/nearby": "Licensed coffee shops nearby",
  "/api/bars/nearby": "Licensed bars nearby",
  "/api/gas-stations/nearby": "Filling stations nearby",
  "/api/ev-stations/nearby": "EV charging nearby",
  "/api/cannabis-dispensaries/by-zip": "Cannabis dispensaries",
  "/api/new-businesses": "New businesses nearby",
  "/api/business-license-history": "Business license history at the address",
  "/api/rentcast": "Rental market: ZIP, radius and property history",
  "/api/fmr": "HUD Fair Market Rents",
  "/api/airbnb-stats": "Short-term rentals",
  "/api/short-term-rental-rules": "Whether short-term rentals are allowed here",
  "/api/appeal-comps": "Property tax appeal comps: similar homes nearby and their County values",
  "/api/environment-history": "Environmental history: tanks, cleanup letters, past uses and tickets",
  "/api/block-facts": "The block: homes on each lot and extra homes the City approved this year",
  "/api/lot-layout": "Lot, building outline and setbacks measured from City and County maps",
  "/api/filed-plans": "Survey or site plan filed with the City for a rezoning",
  "/api/foundation-costs": "What underpinning alone has cost on recent City permits",
  "/api/lot-area": "Lot size measured from the City parcel map",
  "/api/loopnet": "Commercial space for lease",
  "/api/loopnet-property": "Whether this property is listed on LoopNet",
  "/api/comparable-sales": "Comparable sales",
  "/api/transaction-trends": "Sale trends",
  "/api/hmda-stats": "Mortgage lending",
  "/api/sba-loans": "SBA loans",
  "/api/sba-rates": "SBA rates",
  "/api/mortgage-rate": "Mortgage rate",
  "/api/nearby-projects": "Nearby construction",
  "/api/new-construction-nearby": "New construction nearby",
  "/api/census-acs": "Demographics",
  "/api/languages": "Languages",
  "/api/languages-zip": "Languages by ZIP",
  "/api/seniors": "Senior population",
  "/api/seniors-zip": "Senior population by ZIP",
  "/api/lodes": "Jobs and commuting",
  "/api/vehicle-ownership": "Vehicle ownership",
  "/api/elections": "Elections",
  "/api/news-nearby": "In the News",
  "/api/project-news": "Nearby construction in the news",
};
/** Google does not allow this content to be stored. It is looked up live and never written to a report's record. */
export const NEVER_STORED: ReadonlySet<string> = new Set(["/api/google-places", "/api/open-status"]);

const MAX_BYTES = 3_000_000;
const MAX_ENTRIES = 250;

export type RecordParams = Record<string, unknown>;
export interface RecordEntry { path: string; params: RecordParams; body: any; fetchedAt: string }

const known = (path: string, prefix: string) => path === prefix || path.startsWith(prefix + "/");
export function sectionTitle(path: string): string | null {
  const prefix = Object.keys(SECTIONS).filter((p) => known(path, p)).sort((a, b) => b.length - a.length)[0];
  return prefix ? SECTIONS[prefix] : null;
}

/** Unfinished or failed answers never replace a good one. */
export function isFinished(body: any): boolean {
  if (body == null) return false;
  if (typeof body !== "object" || Array.isArray(body)) return true;
  // Older reports saved the nearest parcel as if it were the property. Never read that again.
  if (body.source === "geo_fallback" || body.source === "address_neighbor") return false;
  // Reports saved before December 2026 hold hand-typed voting, language and vehicle figures. Those are looked up again.
  if ("avg_dem_margin" in body || "linguisticDiversity" in body || "autoDependencyLevel" in body) return false;
  // Reports saved before then also hold retired school ratings with shortened lists, or none of the State's ratings, and childcare bands nobody publishes.
  if (("elementary" in body && !("ratingYear" in body)) || ("centerSlots" in body && !("olderOnlySlots" in body))) return false;
  // And childcare by community area from before daycare prices were added.
  if ("communityArea" in body && "olderOnlySlots" in body && !("prices" in body)) return false;
  // And crime counts limited to the ten commonest types, which left out homicides and robberies, with last calendar year's ranking.
  if ("cityMedianCount" in body || "crimesByType" in (body.quarterMile ?? {})) return false;
  // And closest places from before Metra and freight tracks were measured.
  if (Array.isArray(body.places) && "unread" in body && !("rail" in body)) return false;
  // And a hand-typed James Beard list without the Best Chef awards or the date it was checked.
  if ("citywideTotal" in body && "restaurants" in body && body.citywideTotal === 11 && !("latestAward" in body)) return false;
  // And license histories matched on the exact street number only, which missed businesses filed under a range of numbers.
  if (Array.isArray(body.records) && "found" in body && "totalCount" in body) return false;
  // In the News, or the prices daycares post, before anyone has opened it or while its searches are still running.
  if ((body.status === "off" || body.status === "working") && ("searches" in body || "centers" in body || "ads" in body)) return false;
  const failed = (part: any) => part && (part.apiError === true || part.searchFailed === true);
  return !(failed(body) || failed(body.permitsData) || failed(body.violationsData) || failed(body.nearby) || failed(body.quarterMile)
    || body.status === "pending" || body.status === "error" || body.status === "unknown" || body.treasurerLookupStatus === "pending"
    || body.treasurerLookupStatus === "failed" || body.buildingFactsPending === true);
}

const digits = (v: unknown) => String(v).replace(/\D/g, "");
function same(key: string, a: unknown, b: unknown): boolean {
  if (a == null || a === "") return b == null || b === "";
  if (b == null || b === "") return false;
  if (/^(lat|lon|lng)$/.test(key)) return Math.abs(Number(a) - Number(b)) < 0.0003;
  if (key === "pin") return digits(a) === digits(b);
  return String(a).trim().toLowerCase().replace(/\s+/g, " ") === String(b).trim().toLowerCase().replace(/\s+/g, " ");
}

export class ReportRecord {
  /** How many answers came from the report, and how many had to be looked up. */
  reused = 0;
  lookedUp: string[] = [];
  constructor(readonly runId: number | null, readonly entries: RecordEntry[]) {}

  /** The newest saved answer whose request agrees with every value in `wanted`. */
  find<T = any>(path: string, wanted: RecordParams = {}): T | undefined {
    return this.entries.find((e) => e.path.toLowerCase() === path.toLowerCase() && isFinished(e.body)
      && Object.entries(wanted).every(([k, v]) => same(k, v, e.params[k])))?.body;
  }

  /**
   * What the report showed or, only if the report has no answer, a fresh lookup.
   * The lookup is saved, so every other consumer then sees the same thing.
   * `live` must return the same shape as the endpoint.
   */
  async use<T>(path: string, wanted: RecordParams, live: () => Promise<T>): Promise<T> {
    const saved = this.find<T>(path, wanted);
    if (saved !== undefined) { this.reused++; return saved; }
    const started = Date.now();
    const body = await live();
    this.lookedUp.push(`${path} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    if (isFinished(body)) {
      this.entries.unshift({ path, params: wanted, body: body as any, fetchedAt: new Date().toISOString() });
      if (this.runId != null) save(this.runId, path, wanted, body).catch(logSaveError);
    }
    return body;
  }

  /** When the data was collected, for printing next to it. */
  collected(): { from: string; to: string } | null {
    const times = this.entries.map((e) => e.fetchedAt).sort();
    return times.length ? { from: times[0], to: times[times.length - 1] } : null;
  }

  /** One titled section per part of the report, for the chatbot. */
  sections(): Record<string, unknown> {
    const out: Record<string, unknown[]> = {};
    for (const e of this.entries) {
      const title = sectionTitle(e.path);
      if (title) (out[title] ??= []).push({ collected: e.fetchedAt, request: e.params, data: e.body });
    }
    return out;
  }
}

let tableReady: Promise<unknown> | null = null;
function ensureTable(): Promise<unknown> {
  tableReady ??= db.execute(sql`CREATE TABLE IF NOT EXISTS report_records (
    run_id integer NOT NULL, request_key text NOT NULL, path text NOT NULL,
    params jsonb NOT NULL, body jsonb NOT NULL, fetched_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (run_id, request_key)
  )`).catch((e) => { tableReady = null; throw e; });
  return tableReady;
}

const logSaveError = (err: Error) => console.error("[reportRecord] Could not save:", err.message);

async function save(runId: number, path: string, params: RecordParams, body: unknown, collected = new Date().toISOString()): Promise<void> {
  if (NEVER_STORED.has(path.toLowerCase())) return;
  // Postgres JSON cannot hold NUL characters, which some scraped text contains.
  const json = JSON.stringify(body)?.replace(/\\u0000/g, "");
  if (!json || json.length > MAX_BYTES) return;
  await ensureTable();
  const sorted = Object.fromEntries(Object.entries(params).filter(([, v]) => v != null && v !== "").sort(([a], [b]) => a.localeCompare(b)));
  const key = crypto.createHash("sha1").update(`${path.toLowerCase()} ${JSON.stringify(sorted).toLowerCase()}`).digest("hex");
  // The report must still exist: a late answer must not outlive a deleted report.
  await db.execute(sql`INSERT INTO report_records (run_id, request_key, path, params, body, fetched_at)
    SELECT ${runId}::int, ${key}::text, ${path}::text, ${JSON.stringify(sorted)}::jsonb, ${json}::jsonb, ${collected}::timestamptz
    WHERE EXISTS (SELECT 1 FROM runs WHERE id = ${runId}::int)
    ON CONFLICT (run_id, request_key) DO UPDATE SET body = EXCLUDED.body, fetched_at = EXCLUDED.fetched_at`);
}

export async function loadReportRecord(runId: number): Promise<ReportRecord> {
  try {
    await ensureTable();
    const r: any = await db.execute(sql`SELECT path, params, body, fetched_at FROM report_records
      WHERE run_id = ${runId} ORDER BY fetched_at DESC LIMIT ${MAX_ENTRIES}`);
    return new ReportRecord(runId, (r.rows ?? []).map((row: any) => ({
      path: row.path, params: row.params ?? {}, body: row.body, fetchedAt: new Date(row.fetched_at).toISOString(),
    })));
  } catch (err) {
    console.error("[reportRecord] Could not load:", (err as Error).message);
    return new ReportRecord(runId, []);
  }
}

export async function deleteReportRecords(runIds: number[]): Promise<void> {
  if (!runIds.length) return;
  await ensureTable();
  await db.execute(sql`DELETE FROM report_records WHERE run_id IN (${sql.join(runIds.map((id) => sql`${id}`), sql`, `)})`);
}

/** Keeps a copy of each data answer sent to the owner's open report page. Never delays or changes the answer. */
export function captureReportData(emailOf: (req: Request) => Promise<string | null>, ownerOf: (runId: number) => Promise<string | null>) {
  const allowed = new Map<string, { until: number; ok: Promise<boolean> }>();
  const owns = (req: Request, runId: number, who: string) => {
    const key = `${runId}|${who}`;
    const hit = allowed.get(key);
    if (hit && hit.until > Date.now()) return hit.ok;
    if (allowed.size > 5_000) allowed.clear();
    const ok = Promise.all([emailOf(req), ownerOf(runId)])
      .then(([email, owner]) => !!email && !!owner && email.toLowerCase() === owner.toLowerCase()).catch(() => false);
    allowed.set(key, { until: Date.now() + 60_000, ok });
    return ok;
  };
  return (req: Request, res: Response, next: NextFunction) => {
    const runId = Number(req.headers["x-report-id"]);
    const path = safeDecode(req.originalUrl.split("?")[0]);
    if (!Number.isInteger(runId) || runId <= 0 || !["GET", "POST"].includes(req.method) || !sectionTitle(path)) return next();
    const who = String((req as any).user?.email ?? req.headers.authorization ?? "");
    if (!who) return next();
    const { refresh: _refresh, ...params } = { ...(req.query as RecordParams), ...(req.method === "POST" && req.body ? req.body : {}) };
    const send = res.json.bind(res);
    res.json = (body: unknown) => {
      // Reused shared answers say when they were really collected (sharedCache.ts).
      const collected = res.getHeader("X-Data-Collected");
      if (res.statusCode === 200 && isFinished(body)) {
        void owns(req, runId, who).then((ok) => (ok ? save(runId, path, params, body, collected ? String(collected) : undefined) : undefined)).catch(logSaveError);
      }
      return send(body);
    };
    next();
  };
}

function safeDecode(path: string): string {
  try { return decodeURIComponent(path); } catch { return path; }
}
