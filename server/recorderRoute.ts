/**
 * Which way into the Recorder's site is working. Every Recorder step tries direct access
 * first and falls back to the hosted browser. When direct access has just failed, trying it
 * again at each step costs up to 30 seconds a time, so it rests for half an hour.
 */
const REST_MS = 30 * 60_000;
let directFailedAt = 0;

export function noteRecorderRoute(event: { source: string; method: string; outcome: string }, now = Date.now()): void {
  if (event.source !== "recorder") return;
  if (event.method === "direct") directFailedAt = event.outcome === "failure" ? now : 0;
  // With the hosted browser failing too, direct access is worth another try.
  else if (event.outcome === "failure") directFailedAt = 0;
}

export const directRecorderResting = (now = Date.now()) => directFailedAt > 0 && now - directFailedAt < REST_MS;
