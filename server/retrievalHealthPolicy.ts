export type RetrievalAttempt = {
  source: "recorder" | "property-tax";
  scope: "parcel-search" | "owner-search" | "document-session" | "bill";
  method: "direct" | "firecrawl";
  outcome: "success" | "failure";
  elapsedMs: number;
  reason?: string;
  operationId?: string;
};

export type MethodHealth = {
  source: string; scope: string; method: string; day: string;
  attempts: number; failures: number; successes: number;
  failureMs: number; successMs: number; lastAttemptAt: string;
  lastReason?: string; alertSentAt?: string; repeatAlertSentAt?: string;
  recoverySentAt?: string; retryAlertAfter?: number;
};

export function isRetrievalAttempt(value: any): value is RetrievalAttempt {
  return !!value && ["recorder", "property-tax"].includes(value.source)
    && ["parcel-search", "owner-search", "document-session", "bill"].includes(value.scope)
    && ["direct", "firecrawl"].includes(value.method)
    && ["success", "failure"].includes(value.outcome)
    && Number.isFinite(value.elapsedMs) && value.elapsedMs >= 0 && value.elapsedMs <= 600_000;
}

export function updateMethodHealth(previous: MethodHealth | null, event: RetrievalAttempt, now = new Date()) {
  const data: MethodHealth = {
    source: event.source, scope: event.scope, method: event.method, day: now.toISOString().slice(0, 10),
    attempts: 0, failures: 0, successes: 0, failureMs: 0, successMs: 0,
    ...previous, lastAttemptAt: now.toISOString(),
  };
  data.attempts++;
  if (event.outcome === "failure") {
    data.failures++; data.failureMs += event.elapsedMs;
    // Store classifications, never arbitrary strings from child/provider errors.
    data.lastReason = ["blocked", "proxy_authentication", "rate_limited", "timeout",
      "bill_not_verified", "page_not_verified", "connection_or_source_error"].includes(event.reason || "")
      ? event.reason : "connection_or_source_error";
  } else { data.successes++; data.successMs += event.elapsedMs; }
  const retryReady = !data.retryAlertAfter || data.retryAlertAfter <= now.getTime();
  const notice = !retryReady ? null
    : event.outcome === "failure" && !data.alertSentAt ? "first-failure"
    : event.outcome === "failure" && data.failures >= 5 && !data.repeatAlertSentAt ? "repeated-failure"
    : event.method === "firecrawl" && event.outcome === "success" && !data.recoverySentAt ? "recovered" : null;
  return { data, notice };
}
