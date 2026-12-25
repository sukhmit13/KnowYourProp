/** The SBA's public HUBZone map. This is the lookup its own page makes when a point is clicked. */
export const SBA_HUBZONE_MAP = "https://maps.certify.sba.gov/hubzone/map";
const SOURCE = "SBA HUBZone map";

export interface HubZoneResult {
  eligible: boolean;
  status: "yes" | "no" | "unknown";
  zoneName: string | null;
  detail?: string | null;
  source: string;
  lastChecked: string;
}

const cache = new Map<string, { result: HubZoneResult; cachedAt: number }>();
const CACHE_MS = 24 * 60 * 60 * 1000;

/**
 * The reply is a script that carries the answer as JSON. Anything that does not
 * clearly answer for the point we asked about throws, so it is never read as "no".
 */
export function parseHubZoneReply(body: string, latlng: string): Pick<HubZoneResult, "eligible" | "status" | "zoneName" | "detail"> {
  const raw = body.match(/var response = JSON\.parse\('((?:\\[\s\S]|[^'\\])*)'\)/)?.[1];
  if (!raw) throw new Error("Unexpected reply");
  const data = JSON.parse(raw.replace(/\\([\s\S])/g, (_, c) => (c === "n" ? "\n" : c)));
  if (!Array.isArray(data.hubzone) || data.search_latlng !== latlng) throw new Error("Unexpected reply");
  const zones = data.hubzone.filter((z: any) => /^(qualified|redesignated)/i.test(String(z.current_status ?? "")));
  // A zone with a status we do not know needs a person to read it.
  if (!zones.length && data.hubzone.length) throw new Error(`Unknown zone status ${data.hubzone[0]?.current_status}`);
  const zone = zones[0];
  return {
    eligible: !!zone, status: zone ? "yes" : "no",
    zoneName: zone?.tract_fips ? `Census tract ${zone.tract_fips}` : null,
    detail: zone?.redesignated ? "This tract is redesignated, so its status is temporary. Check the end date on the SBA map." : null,
  };
}

export async function checkHubZoneEligibility(lat: number, lon: number): Promise<HubZoneResult> {
  const latlng = `${lat.toFixed(6)},${lon.toFixed(6)}`;
  const hit = cache.get(latlng);
  if (hit && Date.now() - hit.cachedAt < CACHE_MS) return hit.result;
  const base = { source: SOURCE, lastChecked: new Date().toISOString() };
  try {
    const res = await fetch(`${SBA_HUBZONE_MAP}/search?latlng=${latlng}&locale=en`, {
      headers: { "X-Requested-With": "XMLHttpRequest", Accept: "text/javascript, */*" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const result: HubZoneResult = { ...base, ...parseHubZoneReply(await res.text(), latlng) };
    if (cache.size > 5_000) cache.clear();
    cache.set(latlng, { result, cachedAt: Date.now() });
    return result;
  } catch (err) {
    console.error("[HUBZone] Lookup failed:", (err as Error).message);
    return { ...base, eligible: false, status: "unknown", zoneName: null };
  }
}
