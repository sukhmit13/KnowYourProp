interface TransitStop {
  lat: number;
  lon: number;
  agency: string;
  routeType: number;
  routes: string[];
}

export function usableTransitFeed(stops: unknown, agency: "CTA" | "Metra"): boolean {
  if (!Array.isArray(stops) || !stops.length) return false;
  if (!stops.every((s: TransitStop) => s && s.agency === agency
    && Number.isFinite(s.lat) && Number.isFinite(s.lon) && Array.isArray(s.routes))) return false;
  if (agency === "Metra") return stops.some((s: TransitStop) => s.routes.length > 0);
  return stops.some((s: TransitStop) => s.routeType === 1 && s.routes.length > 0)
    && stops.some((s: TransitStop) => s.routeType === 3 && s.routes.length > 0);
}

export function mergeTransitFeeds<T>(previous: { cta: T[]; metra: T[] }, next: { cta: T[]; metra: T[] }) {
  const cta = next.cta.length ? next.cta : previous.cta;
  const metra = next.metra.length ? next.metra : previous.metra;
  return { cta, metra, ready: cta.length > 0 && metra.length > 0,
    completeRefresh: next.cta.length > 0 && next.metra.length > 0 };
}

export function skipTransitRefresh(ready: boolean, lastRefresh: number, now: number, ttl: number, retryCount: number) {
  return retryCount === 0 && ready && now - lastRefresh < ttl;
}
