import type { QueryClient } from "@tanstack/react-query";

/** Measures how long a report takes to fill in: when each lookup last brought back something new. */
const QUIET_MS = 60_000;
export type ReportTiming = { lastAt: number; waiting: string[]; finished: boolean; slowest: { name: string; at: number }[]; lookups: number };

const NOT_REPORT = /^(?:auth|chat|stripe|billing|subscription|plaid)\b/;
export function lookupName(key: readonly unknown[]): string {
  const words = key.filter((k): k is string => typeof k === "string").join("/").split(/[/?]/)
    .filter((w) => /^[a-z][a-z-]+$/i.test(w) && !["api", "runs"].includes(w));
  return words.slice(0, 2).join(" ").replace(/-/g, " ") || "saved report";
}

export function watchReport(client: QueryClient, onChange: (timing: ReportTiming) => void, now: () => number = Date.now) {
  const started = now(), seen = new Map<string, { name: string; at: number; data: unknown }>();
  const queries = client.getQueryCache(), lookups = client.getMutationCache();
  const counts = (key: readonly unknown[]) => !NOT_REPORT.test(lookupName(key));
  // What was already on hand when the report opened took no time.
  for (const q of queries.getAll()) if (q.state.data !== undefined) seen.set(q.queryHash, { name: lookupName(q.queryKey), at: 0, data: q.state.data });
  const report = () => {
    const all = Array.from(seen.values()), lastAt = all.reduce((max, one) => Math.max(max, one.at), 0);
    const waiting = queries.getAll().filter((q) => counts(q.queryKey) && q.state.status === "pending" && q.state.fetchStatus === "fetching").map((q) => lookupName(q.queryKey));
    const running = lookups.getAll().some((m) => m.state.status === "pending");
    onChange({ lastAt, waiting, lookups: all.length, slowest: all.filter((one) => one.at > 0).sort((a, b) => b.at - a.at).slice(0, 6).map(({ name, at }) => ({ name, at })),
      finished: all.length > 0 && !waiting.length && !running && now() - started - lastAt >= QUIET_MS });
  };
  const stop = queries.subscribe(({ query, type }) => {
    if (type !== "updated" || !counts(query.queryKey) || query.state.status === "pending") return;
    const before = seen.get(query.queryHash), data = query.state.data ?? "failed";
    // A repeat check that brings back the same answer, or fails again, is not new.
    if (!before || before.data !== data) seen.set(query.queryHash, { name: lookupName(query.queryKey), at: now() - started, data });
  });
  const timer = setInterval(report, 1_000);
  return () => { stop(); clearInterval(timer); };
}
