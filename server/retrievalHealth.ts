import { ReplitConnectors } from "@replit/connectors-sdk";
import type { Readable } from "node:stream";
import { pool } from "./db";
import { ALERT_RECIPIENT } from "./loginAlerts";
import { noteRecorderRoute } from "./recorderRoute";
import { isRetrievalAttempt, updateMethodHealth, type RetrievalAttempt, type MethodHealth } from "./retrievalHealthPolicy";

export async function sendRetrievalHealthEmail(subject: string, text: string, idempotencyKey?: string) {
  const service = new ReplitConnectors();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const request = service.proxy("resend", "/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}) },
    body: JSON.stringify({
      from: process.env.RETRIEVAL_ALERT_FROM || "KnowYourProp <onboarding@resend.dev>",
      to: [ALERT_RECIPIENT], subject: subject.slice(0, 200), text,
    }),
  });
  const response = await Promise.race([request, new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Alert email acknowledgment timed out")), 15_000);
  })]).finally(() => { if (timer) clearTimeout(timer); });
  if (!response.ok) throw new Error(`Alert email was rejected (HTTP ${response.status})`);
  const result = await response.json();
  if (!result.id) throw new Error("Alert email provider did not acknowledge a message ID");
  return result.id as string;
}

export async function recordRetrievalAttempt(event: RetrievalAttempt) {
  if (!isRetrievalAttempt(event)) return;
  noteRecorderRoute(event);
  const now = new Date();
  const key = `${now.toISOString().slice(0, 10)}:${event.source}:${event.method}:${event.scope}`;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '25s'");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`retrieval-health:${key}`]);
    const previous = await client.query("SELECT data FROM retrieval_method_health WHERE key=$1", [key]);
    const { data, notice } = updateMethodHealth(previous.rows[0]?.data ?? null, event, now);
    if (notice && process.env.NODE_ENV === "production") {
      try {
        const title = notice === "recovered" ? "Retrieved using Firecrawl"
          : notice === "repeated-failure" ? "Repeated retrieval-method failures"
          : event.method === "direct" ? "Primary retrieval method failed" : "Backup retrieval method failed";
        const peers = await client.query("SELECT data FROM retrieval_method_health WHERE key LIKE $1", [
          `${data.day}:${event.source}:%:${event.scope}`,
        ]);
        const comparison = (peers.rows.map(row => row.data as MethodHealth)
          .filter(row => row.method !== data.method).concat(data))
          .map(row => `${row.method}: ${row.successes} succeeded, ${row.failures} failed; average successful attempt ${
            row.successes ? Math.round(row.successMs / row.successes / 1000) + "s" : "not yet measured"
          }; average failed attempt ${row.failures ? Math.round(row.failureMs / row.failures / 1000) + "s" : "not yet measured"}.`).join("\n");
        await sendRetrievalHealthEmail(`[KnowYourProp] ${title}: ${event.source} / ${event.scope}`,
          `${title}\nSource: ${event.source}\nStep: ${event.scope}\nMethod: ${event.method}\nTime: ${now.toISOString()}\n` +
          (notice === "recovered"
            ? "The backup retrieved a verified source result. This does not make the direct method healthy.\n"
            : `Failure category: ${data.lastReason}\n${event.method === "direct" ? "Firecrawl is being attempted; its outcome is recorded separately." : "The backup failed too; the result must remain unavailable or retain dated verified data."}\n`) +
          `\nToday's method measurements (UTC):\n${comparison}\n` +
          (notice === "repeated-failure" ? "\nAt least five failures occurred today. Review the method ordering against the success and duration measurements; no automatic method switch has been made.\n" : "") +
          "\nAlerts are grouped by source, step and method: first failure, five-failure escalation, and first verified Firecrawl recovery each day. A cache hit is not a retrieval attempt.",
          `retrieval-health:${key}:${notice}`);
        if (notice === "first-failure") data.alertSentAt = now.toISOString();
        else if (notice === "repeated-failure") data.repeatAlertSentAt = now.toISOString();
        else data.recoverySentAt = now.toISOString();
        delete data.retryAlertAfter;
      } catch (error) {
        // Preserve attempt measurements and retry delivery on a later attempt.
        data.retryAlertAfter = Date.now() + 5 * 60_000;
        console.error("[retrieval-health] Email not delivered:", error instanceof Error ? error.message : "unknown failure");
      }
    }
    await client.query(
      "INSERT INTO retrieval_method_health(key,data,updated_at) VALUES($1,$2::jsonb,$3) ON CONFLICT(key) DO UPDATE SET data=EXCLUDED.data,updated_at=EXCLUDED.updated_at",
      [key, JSON.stringify(data), now],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { client.release(); }
}

/** Stream structured events immediately, rather than waiting for a slow scrape
 * to finish. A failure here must not interrupt the user's fallback retrieval.
 */
export function observeRetrievalEvents(stream: Readable) {
  let buffer = "";
  let pending = Promise.resolve();
  stream.on("data", chunk => {
    buffer += chunk.toString();
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    if (buffer.length > 8192) buffer = "";
    for (const line of lines) {
      if (!line.startsWith("[retrieval-attempt] ")) continue;
      try {
        const event = JSON.parse(line.slice("[retrieval-attempt] ".length));
        if (!isRetrievalAttempt(event)) continue;
        pending = pending.then(() => recordRetrievalAttempt(event)).catch(() => {
          console.error("[retrieval-health] Could not persist source-method health; operator alerts are unavailable for this event.");
        });
      } catch { /* Unstructured child output is not a health event. */ }
    }
  });
  return () => pending;
}
