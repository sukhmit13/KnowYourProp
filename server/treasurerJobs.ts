import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "./db";

/**
 * One Treasurer lookup per property, tracked in the database.
 *
 * The site can run as several servers, and any of them can be shut down while a
 * lookup is running. Kept in one server's memory, a lookup was invisible to the
 * others, which started a second one or reported a failure, and was lost for good
 * when its server stopped.
 */
export const HEARTBEAT_MS = 15_000;
/** Several missed heartbeats mean the server doing the lookup has gone. */
const LOST_SECONDS = 60;
const RETRY_AFTER_MINUTES = 60;
/** A lookup whose server keeps stopping counts as failed, never an endless restart. */
const MAX_LOST = 2;

export type LookupState = "running" | "failed" | "idle";

let tableReady: Promise<unknown> | null = null;
function ensureTable() {
  tableReady ??= db.execute(sql`CREATE TABLE IF NOT EXISTS treasurer_lookups (
    pin text PRIMARY KEY, owner text, started_at timestamptz NOT NULL DEFAULT now(),
    heartbeat_at timestamptz NOT NULL DEFAULT now(), failed_at timestamptz, lost int NOT NULL DEFAULT 0)`)
    // Two servers creating the table at once: the loser finds it on its next try.
    .catch(() => db.execute(sql`SELECT 1 FROM treasurer_lookups LIMIT 1`))
    .catch(error => { tableReady = null; throw error; });
  return tableReady;
}

export async function lookupState(pin: string): Promise<LookupState> {
  await ensureTable();
  const result: any = await db.execute(sql`SELECT
    owner IS NOT NULL AND heartbeat_at > now() - make_interval(secs => ${LOST_SECONDS}) AS running,
    (failed_at IS NOT NULL AND failed_at > now() - make_interval(mins => ${RETRY_AFTER_MINUTES}))
      OR (owner IS NOT NULL AND lost >= ${MAX_LOST} AND heartbeat_at > now() - make_interval(mins => ${RETRY_AFTER_MINUTES})) AS failed
    FROM treasurer_lookups WHERE pin = ${pin}`);
  const row = result.rows?.[0];
  return row?.running ? "running" : row?.failed ? "failed" : "idle";
}

/**
 * Starts `work` unless this property is already being looked up anywhere.
 * Resolves as soon as that is decided; the work continues in the background.
 * `finished` is for tests and callers that need the end of the work.
 */
export async function startLookup(pin: string, work: () => Promise<void>): Promise<{ started: boolean; finished: Promise<void> }> {
  await ensureTable();
  const owner = randomUUID();
  const claimed: any = await db.execute(sql`INSERT INTO treasurer_lookups (pin, owner) VALUES (${pin}, ${owner})
    ON CONFLICT (pin) DO UPDATE SET owner = EXCLUDED.owner, started_at = now(), heartbeat_at = now(), failed_at = NULL,
      lost = CASE WHEN treasurer_lookups.owner IS NOT NULL
        AND treasurer_lookups.heartbeat_at > now() - make_interval(mins => ${RETRY_AFTER_MINUTES}) THEN treasurer_lookups.lost + 1 ELSE 0 END
    WHERE treasurer_lookups.owner IS NULL
      OR treasurer_lookups.heartbeat_at <= now() - make_interval(secs => ${LOST_SECONDS})
    RETURNING pin`);
  if (!claimed.rows?.length) return { started: false, finished: Promise.resolve() };

  const heartbeat = setInterval(() => {
    db.execute(sql`UPDATE treasurer_lookups SET heartbeat_at = now() WHERE pin = ${pin} AND owner = ${owner}`).catch(() => {});
  }, HEARTBEAT_MS);
  heartbeat.unref();
  const finished = (async () => {
    let failed = false;
    try { await work(); }
    catch (error) {
      failed = true;
      console.error(`[TREASURER] Lookup failed for ${pin}:`, (error as Error).message);
    } finally { clearInterval(heartbeat); }
    await db.execute(sql`UPDATE treasurer_lookups SET owner = NULL, lost = 0, failed_at = ${failed ? sql`now()` : sql`NULL`}
      WHERE pin = ${pin} AND owner = ${owner}`)
      .catch(error => console.error(`[TREASURER] Could not record the result for ${pin}:`, error.message));
  })();
  return { started: true, finished };
}
