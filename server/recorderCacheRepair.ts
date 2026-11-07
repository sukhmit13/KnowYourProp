import { pool } from "./db";

// A one-time provenance boundary, not a rolling expiry. New verified empty
// owner searches after this release keep their normal TTL.
export const RECORDER_ACCESS_REPAIR_BEFORE = "2026-11-07T19:49:27Z";
let repair: Promise<void> | undefined;

export function resetFailedRecorderCaches() {
  if (!repair) repair = (async () => {
    const result = await pool.query(`
      UPDATE lien_cache SET
        scraped_at = CASE WHEN documents_json IS NULL OR documents_json = '[]'::jsonb THEN NULL ELSE scraped_at END,
        owner_lien_scraped_at = CASE
          WHEN (owner_liens_json IS NULL OR owner_liens_json = '[]'::jsonb)
            AND owner_lien_scraped_at < $1::timestamp THEN NULL
          ELSE owner_lien_scraped_at END
      WHERE ((documents_json IS NULL OR documents_json = '[]'::jsonb) AND scraped_at IS NOT NULL)
        OR ((owner_liens_json IS NULL OR owner_liens_json = '[]'::jsonb) AND owner_lien_scraped_at < $1::timestamp)
      RETURNING id`, [RECORDER_ACCESS_REPAIR_BEFORE]);
    console.log(`[recorder-cache] Invalidated ${result.rowCount} legacy failed/unproven cache states; instruments and document extractions retained.`);
  })().catch(error => { repair = undefined; throw error; });
  return repair;
}
