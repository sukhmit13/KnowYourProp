import { randomUUID } from "node:crypto";

const operationId = randomUUID();
export const RETRIEVAL_EVENT_PREFIX = "[retrieval-attempt] ";

export function failureCategory(error) {
  const message = String(error?.message || "");
  if (/403|blocked|cloudflare|access.denied/i.test(message)) return "blocked";
  if (/407|proxy.*auth/i.test(message)) return "proxy_authentication";
  if (/429|rate.limit/i.test(message)) return "rate_limited";
  if (/timeout|timed.out|expired/i.test(message)) return "timeout";
  if (/captcha|results.page|bill|tax.year/i.test(message)) return "bill_not_verified";
  if (/not recognized|redirected|unverified/i.test(message)) return "page_not_verified";
  return "connection_or_source_error";
}

// Do not include URLs, session tokens, names, PINs, or raw provider errors.
export function emitRetrievalAttempt(event) {
  process.stderr.write(RETRIEVAL_EVENT_PREFIX + JSON.stringify({ ...event, operationId }) + "\n");
}
