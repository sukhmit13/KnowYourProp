import type { NmtcEligibilityResult } from "@shared/schema";
import { findNmtcTract, getNmtcDataset, NMTC_VIEWER_URL } from "./nmtcData";

const SOURCE = "CDFI Fund official NMTC 2016–2020 ACS qualification dataset; Census 2020 tract boundaries";
const cache = new Map<string, { result: NmtcEligibilityResult; cachedAt: number }>();
const CACHE_MS = 24 * 60 * 60 * 1000;

// Dependencies are injectable so failure cases can be tested without live government services.
export function createNmtcChecker(
  resolveTract = findNmtcTract,
  loadDataset = getNmtcDataset,
  results = cache,
) {
  return async (lat: number, lon: number): Promise<NmtcEligibilityResult> => {
    const key = `${lat},${lon}`;
    const cached = results.get(key);
    if (cached && Date.now() - cached.cachedAt < CACHE_MS) return cached.result;
    try {
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
        throw new Error("Invalid NMTC coordinates");
      }
      const fips = await resolveTract(lat, lon);
      const data = await loadDataset();
      const tract = data.tracts.get(fips);
      if (!tract) throw new Error("Census tract missing from official NMTC qualification data");
      const result: NmtcEligibilityResult = {
        eligible: tract.eligible,
        status: tract.eligible ? "qualified" : "not_qualified",
        statusLabel: tract.eligible ? "Located in NMTC Qualified Census Tract" : "Not in NMTC Qualified Census Tract",
        distressLevel: tract.distressLevel, distressLabel: tract.distressLabel,
        distressDetails: tract.details, source: SOURCE, sourceDataUrl: data.sourceUrl,
        verificationUrl: NMTC_VIEWER_URL, lastChecked: new Date().toISOString(),
      };
      if (results.size >= 5000) results.delete(results.keys().next().value!);
      results.set(key, { result, cachedAt: Date.now() });
      return result;
    } catch (error) {
      console.error("NMTC eligibility check error:", error);
      // Unknown is not cached; a recovered source must be able to verify the next request.
      return {
        eligible: false, status: "unknown", statusLabel: "Unable to verify NMTC tract qualification",
        distressLevel: "unknown", distressLabel: "Unknown", distressDetails: null,
        source: SOURCE, verificationUrl: NMTC_VIEWER_URL, lastChecked: new Date().toISOString(),
      };
    }
  };
}

export const checkNmtcEligibility = createNmtcChecker();
