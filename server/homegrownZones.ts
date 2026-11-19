export const HOMEGROWN_ZONE_LAYER = "https://services7.arcgis.com/A03QrhyHnDaUmK0W/arcgis/rest/services/Targeted_Areas_Census_Tracts_Home_Grown_Poly_view/FeatureServer/0";
export const HOMEGROWN_ZONE_MAP = "https://chicago.maps.arcgis.com/apps/instant/lookup/index.html?appid=f7b2382970c2412686a7dcab6a9c908c";

export type HomegrownZoneResult =
  | { status: "matched"; zone: "A" | "B" }
  | { status: "outside" | "unavailable"; zone?: never };

export function parseHomegrownZoneResponse(data: any): HomegrownZoneResult {
  if (data?.error || data?.exceededTransferLimit || !Array.isArray(data?.features)) return { status: "unavailable" };
  if (!data.features.length) return { status: "outside" };
  const labels = data.features.map((feature: any) => feature?.attributes?.Area);
  // Boundary overlaps and unexpected labels must never silently default to Zone A.
  if (labels.some((label: unknown) => label !== "Zone A" && label !== "Zone B")) return { status: "unavailable" };
  const unique = new Set(labels);
  if (unique.size !== 1) return { status: "unavailable" };
  return { status: "matched", zone: labels[0] === "Zone A" ? "A" : "B" };
}

export function createHomegrownZoneLookup(fetcher: typeof fetch = (...args) => fetch(...args)) {
  const cache = new Map<string, { value: HomegrownZoneResult; expires: number }>();
  const pending = new Map<string, Promise<HomegrownZoneResult>>();
  return async (lat: number, lon: number): Promise<HomegrownZoneResult> => {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return { status: "unavailable" };
    }
    const key = `${lat},${lon}`;
    const cached = cache.get(key);
    if (cached && cached.expires > Date.now()) return cached.value;
    if (pending.has(key)) return pending.get(key)!;
    const job = (async (): Promise<HomegrownZoneResult> => {
      let value: HomegrownZoneResult;
      try {
        const url = new URL(`${HOMEGROWN_ZONE_LAYER}/query`);
        url.search = new URLSearchParams({
          f: "json", geometry: `${lon},${lat}`, inSR: "4326",
          geometryType: "esriGeometryPoint", spatialRel: "esriSpatialRelIntersects",
          outFields: "Area", returnGeometry: "false",
        }).toString();
        const response = await fetcher(url, { signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        value = parseHomegrownZoneResponse(await response.json());
      } catch (error) {
        console.warn("[HomeGrown] Official zone lookup unavailable:", error instanceof Error ? error.message : "Invalid response");
        value = { status: "unavailable" };
      }
      // Reuse across users; short negative caching prevents repeated failed requests.
      if (cache.size >= 5000) cache.delete(cache.keys().next().value!);
      cache.set(key, { value, expires: Date.now() + (value.status === "unavailable" ? 60000 : 86400000) });
      return value;
    })();
    pending.set(key, job);
    try { return await job; } finally { pending.delete(key); }
  };
}

export const lookupHomegrownZone = createHomegrownZoneLookup();

// City's 2026 AMI chart, effective May 1, 2026. It publishes 100% and 120%;
// 150% is explicitly calculated from the published 100% column, not called a published column.
const BASE_100_AMI = [85100, 97200, 109400, 121500, 131300, 141000, 150700, 160400];
// Published 80% figures use HUD's limits, not a naive 0.8 × 100% calculation.
const PUBLISHED_80_AMI = [68050, 77800, 87500, 97200, 105000, 112800, 120550, 128350];
export function homegrown2026IncomeLimits(zone: "A" | "B") {
  return BASE_100_AMI.map((base, i) => ({
    householdSize: i + 1, ami80Published: PUBLISHED_80_AMI[i], ami100Published: base,
    programIncomeCap: Math.round(base * (zone === "A" ? 1.2 : 1.5)),
  }));
}
export function homegrownIncomeColumn(zone: "A" | "B") {
  const percent = zone === "A" ? 120 : 150;
  return {
    head: `2026 Zone ${zone} household income caps · ${percent}% AMI`,
    items: BASE_100_AMI.map((base, i) =>
      `${i + 1} ${i === 0 ? "person" : "persons"}: $${Math.round(base * percent / 100).toLocaleString("en-US")}`),
  };
}

export const homegrownRecaptureColumn = {
  head: "Common questions",
  items: [
    "Is there a cap on assistance? Zone A offers up to $70,000 and Zone B up to $50,000, with lower awards at higher income tiers. The grant also cannot exceed 25% of the purchase price. For example, a $200,000 purchase has a $50,000 price-based cap even in Zone A.",
    "Does the program expire or run out of money? Current published guidance does not state a fixed application end date, but funding is limited and first-come, first-served. Only a complete application with all supporting documents enters the processing queue. Applicants may be waitlisted if funds run out; availability is not guaranteed.",
    "How long do I have to close after approval? The administrator states 90 days from approval. One 30-day extension may be granted, but is not guaranteed. Confirm your commitment letter's deadline and any extension with your administrator.",
    "Can I rent? You must occupy the home for five years. Moving out or leasing the home/unit you are required to occupy before then triggers repayment of the unforgiven grant balance—even if you keep ownership. After five compliant years, the HomeGrown occupancy period ends; mortgage and condo-association rental restrictions may still apply. For a two-unit property, confirm separate rental-unit rules with the administrator.",
    "What happens to my down payment assistance if I sell before the five years are up? You repay the remaining, prorated grant balance—not automatically the original full grant. Each compliant month forgives 1/60 of the original grant over 60 months.",
    "Example: a $60,000 grant has approximately $36,000 left to repay after 24 compliant months, or $12,000 after 48 months.",
    "After 60 compliant months the grant is fully forgiven. Ownership transfers and cash-out refinancing also trigger repayment; the administrator lists HELOCs among restricted transactions. Your signed recapture agreement controls the exact balance, dates and terms.",
  ],
};
