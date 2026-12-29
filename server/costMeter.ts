import { appendFileSync } from "fs";

/**
 * Counts paid requests while the site runs in the Replit preview, so one report's cost can be measured (`scripts/report_cost_test.ts`).
 * Off on the live site. It keeps the service, the kind of request, and token counts: never an address, a key or an answer.
 * Requests made by separate browser programs, such as the tax bill reader, are not seen here.
 */
export const METER_FILE = "/tmp/kyp-cost-meter.jsonl";
const PAID = ["anthropic.com", "rentcast.io", "apify.com", "scrapingbee.com", "firecrawl.dev", "mistral.ai", "googleapis.com", "mapbox.com", "2captcha.com"];
export interface MeterLine { at: number; service: string; what: string; ok: boolean; ms: number; model?: string; input?: number; output?: number; cachedWrite?: number; cachedRead?: number; searches?: number }

/** The path, with any part that could name a place or a record taken out. */
export const kindOf = (path: string) => path.split("/").map((part) => (!part || (/^[a-z][a-z0-9_.:~-]{0,59}$/i.test(part) && !/\d{3}/.test(part)) ? part : "*")).join("/");
/** Streamed answers repeat their counts as they grow, so the largest is the final one. */
export function usageIn(text: string): Partial<MeterLine> {
  const most = (key: string) => Math.max(0, ...Array.from(text.matchAll(new RegExp(`"${key}"\\s*:\\s*(\\d+)`, "g"))).map((m) => Number(m[1])));
  return { model: text.match(/"model"\s*:\s*"([^"]+)"/)?.[1], input: most("input_tokens"), output: most("output_tokens"), cachedWrite: most("cache_creation_input_tokens"), cachedRead: most("cache_read_input_tokens"), searches: most("web_search_requests") };
}

export function metered(real: typeof fetch, write: (line: MeterLine) => void): typeof fetch {
  return async (input, init) => {
    let url: URL | null = null;
    try { url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url); } catch { /* the real fetch reports it */ }
    const host = url?.hostname ?? "";
    if (!url || !PAID.some((name) => host === name || host.endsWith(`.${name}`))) return real(input, init);
    const at = Date.now(), res = await real(input, init);
    const line: MeterLine = { at, service: host, what: kindOf(url.pathname), ok: res.ok, ms: Date.now() - at };
    if (host.endsWith("anthropic.com") && res.ok) void res.clone().text().then((text) => write({ ...line, ms: Date.now() - at, ...usageIn(text) })).catch(() => write(line));
    else write(line);
    return res;
  };
}

if (process.env.NODE_ENV === "development") {
  globalThis.fetch = metered(globalThis.fetch, (line) => { try { appendFileSync(METER_FILE, `${JSON.stringify(line)}\n`); } catch { /* measuring never stops the site */ } });
}
