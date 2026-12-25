import * as turf from "@turf/turf";
import type { FeatureCollection, Polygon, MultiPolygon } from "geojson";
import type { CheckResult, IncentivesCheckInput } from "./incentivesChecker";
import { addressIncentiveCatalog } from "./addressIncentiveCatalog";
import { INCENTIVE_RULES, ruleOut } from "../shared/incentiveRules";

type Layer = FeatureCollection<Polygon | MultiPolygon>;
export interface AddressLayers {
  ssa: Layer | null;
  ccsa: Layer | null;
  chicago: Layer | null;
}
export const CCSA_BOUNDARIES = "https://services7.arcgis.com/A03QrhyHnDaUmK0W/arcgis/rest/services/CCSA_Comprehensive_Corridors_FINAL_01JUL2026_view/FeatureServer/0/query?where=1%3D1&outFields=*&returnGeometry=true&outSR=4326&f=geojson";
export const CHICAGO_BOUNDARY = "https://gisapps.chicago.gov/arcgis/rest/services/ExternalApps/operational/MapServer/119/query?where=1%3D1&outFields=NAME&returnGeometry=true&outSR=4326&f=geojson";

// Reuse complete source layers across every address and concurrent report.
// A short cached failure prevents a source outage from causing request floods.
const cache = new Map<string, { expires: number; promise: Promise<Layer | null> }>();
function layer(url: string, minimum: number): Promise<Layer | null> {
  const existing = cache.get(url);
  if (existing && existing.expires > Date.now()) return existing.promise;
  const entry = { expires: Date.now() + 24 * 60 * 60_000, promise: Promise.resolve<Layer | null>(null) };
  entry.promise = (async () => {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data.type !== "FeatureCollection" || data.features?.length < minimum ||
          !Array.isArray(data.features) || data.exceededTransferLimit ||
          data.properties?.exceededTransferLimit ||
          data.features.some((f: any) => !["Polygon", "MultiPolygon"].includes(f.geometry?.type))) {
        throw new Error("Incomplete or invalid official boundary layer");
      }
      return data as Layer;
    } catch (error) {
      entry.expires = Date.now() + 5 * 60_000;
      console.warn("[addressIncentives] Official boundary lookup unavailable:", String(error));
      return null;
    }
  })();
  cache.set(url, entry);
  return entry.promise;
}

function matches(layer: Layer | null, lat: number, lon: number) {
  if (!layer || !layer.features.length) return null;
  try {
    const point = turf.point([lon, lat]);
    // Border coordinates are ambiguous at parcel scale: require an interior match.
    return layer.features.filter(f => turf.booleanPointInPolygon(point, f, { ignoreBoundary: true }));
  } catch {
    return null;
  }
}

function ssaNumber(properties: Record<string, any> | null): number | null {
  const value = properties?.ref_no ?? properties?.REF_NO;
  const match = String(value ?? "").match(/^(?:SSA\s*#?\s*)?(\d+)(?:[-\s].*)?$/i);
  return match ? Number(match[1]) : null;
}

function pending(key: string, name: string, statement: string): CheckResult {
  return { key, name, category: "Grant / Rebate", status: "data_pending", statement, automatic: false, actionRequired: false };
}

/** Pure screening, exported so geography and project gates can be regression-tested. */
export function screenAddressIncentives(input: IncentivesCheckInput, layers: AddressLayers): CheckResult[] {
  if (!Number.isFinite(input.lat) || !Number.isFinite(input.lon) ||
      Math.abs(input.lat) > 90 || Math.abs(input.lon) > 180) return [];
  const ssaMatches = matches(layers.ssa, input.lat, input.lon)?.filter(f =>
    !f.properties?.status || /^active$/i.test(f.properties.status)) ?? null;
  const ccsaMatches = matches(layers.ccsa, input.lat, input.lon);
  const chicagoMatches = matches(layers.chicago, input.lat, input.lon);
  const ssaIds = ssaMatches?.map(f => ssaNumber(f.properties));
  const ssaKnown = ssaIds !== undefined && !ssaIds.includes(null);
  const results: CheckResult[] = [];
  if (!ssaKnown) results.push(pending("local_grants_lookup", "Local SSA grant coverage",
    "The official SSA boundary coverage could not be verified. No West Town, Lakeview or Wrigleyville grant eligibility has been assumed from a neighborhood name."));
  if (ccsaMatches === null) results.push(pending("ccsa_storefront", "Commercial Corridor Storefront Activation (CCSA)",
    "The City's official corridor coverage could not be verified. No CCSA geographic eligibility has been assumed."));
  if (chicagoMatches === null) results.push(pending("multifamily_energy", "Multifamily energy assistance coverage",
    "Chicago location could not be verified against the official boundary. No utility or building eligibility has been assumed."));

  const primaryPurchase = input.role === "owner_primary" &&
    (input.transactionType == null || input.transactionType === "purchasing");
  const category = input.projectCategory ?? "";
  const use = input.projectType ?? "";
  const residentialOnly = /residential/i.test(category) && !/mixed[\s-]?use/i.test(category + " " + use);
  const hasUse = Boolean(category && use);
  const units = input.unitCount;
  const knownUnits = typeof units === "number" && Number.isFinite(units) && units > 0;

  for (const program of addressIncentiveCatalog) {
    if (program.scope === "ssa" && (!ssaKnown || !ssaIds!.includes(program.ssa!))) continue;
    if (program.scope === "ccsa" && !ccsaMatches?.length) continue;
    if (program.scope === "multifamily" && !chicagoMatches?.length) continue;

    // A shop or plant with no apartments on record is not a multifamily building.
    const ruled = !(knownUnits && units >= 3) ? ruleOut(program.key, input) : undefined;
    if (ruled) {
      results.push({
        key: program.key, name: program.name, category: "Clean Energy / Rebate", grantType: "Rebate / Energy Assistance",
        status: "not_applicable", statement: ruled.note, automatic: false, actionRequired: false,
        learnMoreUrl: program.learnMoreUrl, source: INCENTIVE_RULES[program.key].source,
      });
      continue;
    }
    let status: CheckResult["status"] = "potentially_eligible";
    let explanation = program.scope === "ssa"
      ? `The searched location is inside the City's SSA #${program.ssa} boundary. `
      : program.scope === "ccsa"
        ? `The searched location is inside the City's CCSA corridor: ${ccsaMatches![0].properties?.Corridors ?? "designated corridor"}. `
        : "The searched location is inside Chicago. ";
    if (program.commercialOnly && (!hasUse || residentialOnly)) {
      status = residentialOnly ? "not_applicable" : "manual_check";
      explanation += residentialOnly
        ? "The selected residential-only project is not a qualifying commercial storefront improvement. "
        : "Select and confirm a qualifying commercial/storefront project use; zoning alone does not establish business eligibility. ";
    }
    if (program.scope === "ccsa") {
      if (/\b(hotel|motel|gas station|place of worship|pawn shop|currency exchange|firearm|smoke shop|tobacco|k-12|elementary school|high school|private club|storage warehouse)\b/i.test(use)) {
        status = "not_applicable";
        explanation += "The selected business use is on the published CCSA exclusion list. ";
      } else if (/\b(bar|tavern|liquor)\b/i.test(use)) {
        status = "manual_check";
        explanation += "Confirm at least two years of operation under the current owners and administrator approval. ";
      }
    }
    if (program.artOnly) {
      status = "manual_check";
      explanation += "A specific public-facing art proposal is required; an ordinary commercial or residential project does not establish eligibility. ";
    }
    if (program.scope === "multifamily") {
      // A selected condo unit's count cannot stand in for its whole building.
      status = !input.isCondo && knownUnits && units < 3 ? "not_applicable" : "manual_check";
      explanation += input.isCondo
        ? "Confirm the whole building has at least three dwelling units and apply through the appropriate owner/association; individual-unit selection does not establish building eligibility. "
        : knownUnits && units < 3
          ? `The supplied dwelling-unit count (${units}) is below the three-unit minimum. `
          : knownUnits
            ? `The supplied dwelling-unit count (${units}) meets the minimum, but participating utility service and the work scope still need confirmation. `
            : "A building with at least three dwelling units and participating utility service must be confirmed; no unit count has been inferred from zoning. ";
    }
    if (primaryPurchase && status !== "not_applicable") {
      status = "manual_check";
      explanation += "Not assistance for buying a primary residence. Separate qualifying improvement work may make this relevant. ";
    }
    results.push({
      key: program.key, name: program.name,
      category: program.scope === "multifamily" ? "Clean Energy / Rebate" : "Grant / Rebate",
      grantType: program.scope === "multifamily" ? "Rebate / Energy Assistance" : "Grant / Rebate",
      status, statement: explanation + program.benefit + " Current funding and approval must be confirmed.",
      automatic: false, actionRequired: status !== "not_applicable",
      applicationDates: program.scope === "ccsa"
        ? "Rolling submissions; published quarterly evaluation cutoff: November 20, 2026, 5 p.m. Chicago time. Verify the current schedule."
        : undefined,
      learnMoreUrl: program.learnMoreUrl, additionalLinks: program.additionalLinks,
      detailColumns: [
        { head: "Eligibility and project rules", items: program.requirements },
        { head: "Availability and evidence", items: [
          "Program information reviewed November 9, 2026. A geographic match is not an award or a funding reservation.",
          "Confirm current intake, remaining funds and approval before committing to work. No unannounced reopening date is assumed.",
        ] },
      ],
    });
  }
  return results;
}

export async function checkAddressIncentives(input: IncentivesCheckInput, loadSsa: () => Promise<Layer>): Promise<CheckResult[]> {
  const [ssa, ccsa, chicago] = await Promise.all([
    loadSsa().catch(() => null),
    layer(CCSA_BOUNDARIES, 12),
    layer(CHICAGO_BOUNDARY, 1),
  ]);
  return screenAddressIncentives(input, { ssa, ccsa, chicago });
}
