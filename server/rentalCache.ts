import { pool } from "./db";
import type { PoolClient } from "pg";

export const RENTAL_LISTINGS_TTL_MS = 14 * 24 * 60 * 60 * 1000;
/** Commercial space turns over slowly, and the report prints the date it was checked. */
export const COMMERCIAL_LISTINGS_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const RENTAL_MARKET_TTL_MS = 30 * 24 * 60 * 60 * 1000;

let tableReady: Promise<void> | undefined;
export function ensureRentalCacheTable(): Promise<void> {
  if (!tableReady) tableReady = (async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('rental:cache-schema', 0))");
      await client.query(`CREATE TABLE IF NOT EXISTS rentcast_cache (
        cache_key text PRIMARY KEY,
        cache_type text NOT NULL,
        data jsonb NOT NULL,
        fetched_at bigint NOT NULL
      )`);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally { client.release(); }
  })().catch(error => { tableReady = undefined; throw error; });
  return tableReady;
}

export function rentalCacheIsFresh(type: string, fetchedAt: number, now = Date.now()) {
  const ttl = type === "market" ? RENTAL_MARKET_TTL_MS : type === "commercial" ? COMMERCIAL_LISTINGS_TTL_MS : RENTAL_LISTINGS_TTL_MS;
  return Number.isFinite(fetchedAt) && fetchedAt > 0 && fetchedAt <= now && now - fetchedAt < ttl;
}

export async function allowRentalProviderAttempt(client: PoolClient, key: string): Promise<boolean> {
  const previous = await readRentalSource<{ retryAt: number }>(client, `retry:${key}`, "rental-retry");
  if ((previous?.retryAt || 0) > Date.now()) return false;
  await writeRentalSource(client, `retry:${key}`, "rental-retry", { retryAt: Date.now() + 5 * 60 * 1000 });
  return true;
}

/** Shared database lock: duplicate requests, even on separate app instances,
 * must recheck the saved cache before starting another paid provider request.
 */
export async function withRentalCacheLock<T>(
  key: string,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  await ensureRentalCacheTable();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '25s'");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`rental:${key}`]);
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

// Reuse the existing persistent rental cache; no new database or schema needed.
export async function readRentalSource<T>(client: PoolClient, key: string, type: string): Promise<T | null> {
  const result = await client.query("SELECT data FROM rentcast_cache WHERE cache_key = $1 AND cache_type = $2 LIMIT 1", [key, type]);
  const data = result.rows[0]?.data;
  return data == null ? null : typeof data === "string" ? JSON.parse(data) : data;
}

export async function writeRentalSource(client: PoolClient, key: string, type: string, data: unknown) {
  await client.query(
    `INSERT INTO rentcast_cache (cache_key, cache_type, data, fetched_at) VALUES ($1, $2, $3::jsonb, $4)
     ON CONFLICT (cache_key) DO UPDATE SET cache_type = EXCLUDED.cache_type, data = EXCLUDED.data, fetched_at = EXCLUDED.fetched_at`,
    [key, type, JSON.stringify(data), Date.now()],
  );
}
