import type { ReportRecord } from "./reportRecord";
import { listingForAddress } from "./listingLookup";
import { headerListing, marketStatus } from "../shared/marketStatus";
import { localApi } from "./reportInputs";
import { getZoningHistory } from "./zoningHistory";
import { getRentcastMarket, getRentcastRadius } from "./rentcast";
import { rollUp } from "../shared/professionalRollUp";
import type { FiledPlans } from "../shared/filedPlan";
import { filedPlansSoon } from "./filedPlans";
import { getCachedDebtSnapshot } from "./debtSnapshot";
import { addressUnit, withoutAddressUnit } from "../shared/addressUnit";
import { askingPriceComparison, condoPurchasePolicy, questionnaireEvidence, taxExemptionEvidence } from "./insightReportPolicy";
import { compareRentalBenchmarks, selectLocalRentalComps } from "./rentalComparables";
import { mortgagePurchaseBenchmarks } from "./mortgageRate";
import { pool } from "./db";
import { pinCacheKey } from "./pinCacheKey";
import { fetchAppealHistory, fetchAssessorAppeals, fetchExemptionHistory } from "./pinResolver";
import { homeInsurance } from "./homeInsurance";
import { primaryResidencePlanningScenario } from "./insightReportFinancials";
import type { CompsResult } from "./comparableSales";
import { additionEvidence, type AdditionCheck } from "../shared/additionCheck";
import { nearbySalesEvidence, renovatedNearby, renovatedNearbyEvidence } from "./renovatedNearby";
import { filedUnits } from "../shared/propertyUnits";

const failedListingAttempts = new Map<string, number>();

/** Preserve previously verified unit identity through an outage, never through
 * an explicit ambiguity or mismatch. This does not claim fresh county delivery. */
export async function cachedInsightParcel(address: string, currentError?: string) {
  if (!/verification is unavailable/i.test(currentError ?? "")) return null;
  const result = await pool.query(
    "SELECT pin,normalized_address,confidence,source,property_type,cached_at FROM pin_lookup_cache WHERE address_hash=$1 LIMIT 1",
    [pinCacheKey(address)],
  );
  const row = result.rows[0];
  if (!row || row.confidence !== "high" || !/^\d{14}$/.test(row.pin ?? "")
    || addressUnit(row.normalized_address) !== addressUnit(address)
    || !/condominium|condo/i.test(row.property_type ?? "")) return null;
  const [appealHistory, assessorAppeals, exemptionHistory] = await Promise.all([
    fetchAppealHistory(row.pin), fetchAssessorAppeals(row.pin), fetchExemptionHistory(row.pin),
  ]);
  return {
    pin: row.pin, propertyType: row.property_type, matchedUnit: addressUnit(address),
    appealHistory, assessorAppeals: assessorAppeals ?? undefined, exemptionHistory,
    identityEvidence: `Previously verified exact condo unit/PIN cached ${row.cached_at}; live county unit verification unavailable.`,
  };
}

/** A saved listing check is what the property report already shows, so generation
 * reuses it. Only a property with no saved check is looked up. */
export async function insightListing(run: any, refresh: boolean, save: (id: number, snapshot: any) => Promise<unknown>) {
  const saved = run.listingSnapshot;
  if (!refresh || saved) return { snapshot: saved ?? null, error: null };
  const key = run.address.trim().toUpperCase();
  if (Date.now() - (failedListingAttempts.get(key) ?? 0) < 10 * 60 * 1000) {
    return { snapshot: null, error: "Listing lookup recently failed." };
  }
  try {
    const snapshot = await listingForAddress(run.address);
    await save(run.id, snapshot);
    return { snapshot, error: null };
  } catch (error) {
    failedListingAttempts.set(key, Date.now());
    return { snapshot: null, error: "Current listing retrieval failed." };
  }
}

/** The sources that need only the address, so they need not wait for the parcel, tax or title lookups. */
export function startInsightSources({ run, geo, record }: { run: any; geo: any; record: ReportRecord }) {
  const building = withoutAddressUnit(run.address);
  const latitude = Number(geo?.lat), longitude = Number(geo?.lon);
  const locationKnown = geo?.lat != null && geo?.lon != null && Number.isFinite(latitude) && Number.isFinite(longitude);
  return Promise.allSettled([
    // The report page's own permit search, which also covers other addresses on the parcel.
    record.use<any>("/api/permits-violations-combined", { primaryAddress: run.address }, async () => {
      const found = await localApi("/api/permits-violations-combined", { primaryAddress: run.address });
      if (!found) throw new Error("Permit search did not answer");
      return found;
    }).then((found) => found.permits),
    record.use<any>("/api/zoning-history", { address: run.address }, () => getZoningHistory({ address: building, lat: locationKnown ? latitude : null, lon: locationKnown ? longitude : null })),
    locationKnown ? record.use("/api/rentcast/radius", { lat: latitude, lng: longitude }, () => getRentcastRadius(latitude, longitude, geo?.zipCode, 0.75)) : Promise.resolve(null),
    geo?.zipCode ? record.use("/api/rentcast", { zipCode: geo.zipCode }, () => getRentcastMarket(geo.zipCode)) : Promise.resolve(null),
    record.find<FiledPlans>("/api/filed-plans", { address: run.address }) ?? filedPlansSoon(run.address),
  ] as const);
}

/** The report's own Nearby Sales. Looked up only if nobody has opened that section, with the same request the page makes. */
export async function insightNearbySales({ run, geo, parcel, record }: { run: any; geo: any; parcel: any; record: ReportRecord }): Promise<CompsResult | null> {
  const lat = Number(geo?.lat), lng = Number(geo?.lon);
  const facts = parcel?.characteristicsData;
  const propertyClass = facts?.propertyClass ?? record.find("/api/property-tax", { pin: parcel?.pin })?.propertyClass;
  if (geo?.lat == null || geo?.lon == null || !propertyClass) return null;
  const shown = record.find<CompsResult>("/api/comparable-sales", { lat, lng });
  // Reports saved before permits were added to the sales are looked up again.
  if (shown && !shown.error && shown.marketAnalysis && shown.comparables?.every((c) => "permits" in c)) return shown;
  const { getComparableSales } = await import("./comparableSales");
  return getComparableSales(lat, lng, String(propertyClass), {
    sqft: facts?.isCondo ? facts.unitSf : facts?.buildingSf, beds: facts?.bedrooms, baths: facts?.fullBaths,
    units: facts?.isCondo ? null : run.manualUnits ?? parcel?.units?.dwellings ?? filedUnits(parcel?.saleHistory)?.count, buildings: facts?.buildingCount, pin: parcel?.pin,
  });
}

export async function insightReportSources(input: {
  addition?: AdditionCheck | null;
  run: any; parcel: any; geo: any; tax: any; lien: any; listingError?: string | null; comps?: CompsResult | null;
  started: Awaited<ReturnType<typeof startInsightSources>>;
}) {
  const { run, parcel, tax, lien } = input;
  const building = withoutAddressUnit(run.address);
  const recordedSales = parcel?.saleHistory?.length ? parcel.saleHistory
    : (lien?.documents ?? []).filter((row: any) => row.category === "deed")
      .map((row: any) => ({ salePrice: row.amount, saleDate: row.recordedDate }));
  const priorSale = [...recordedSales].filter(row => row.salePrice > 100)
    .sort((a, b) => Date.parse(b.saleDate) - Date.parse(a.saleDate))[0];
  const [debtResult, rateResult] = await Promise.allSettled([
    parcel?.pin ? getCachedDebtSnapshot(parcel.pin) : Promise.resolve(null),
    mortgagePurchaseBenchmarks(priorSale?.saleDate),
  ]);
  const [permitsResult, zoningResult, rentalsResult, marketResult, filedResult] = input.started;
  const permits = permitsResult.status === "fulfilled" ? permitsResult.value : null;
  const zoning = zoningResult.status === "fulfilled" ? zoningResult.value : null;
  const rentals = rentalsResult.status === "fulfilled" ? rentalsResult.value : null;
  const filed = filedResult.status === "fulfilled" ? filedResult.value : null;
  const debt = debtResult.status === "fulfilled" ? debtResult.value : null;
  // Building permit/entitlement professionals may have worked elsewhere in the
  // building. Tax-appeal and mortgage records below are scoped to the subject PIN.
  const buildingPros = rollUp({ permitData: permits, zoningHistoryData: zoning, surveys: filed && { status: filed.checked ? "available" : "unavailable", drawings: filed.drawings } });
  const unitPros = rollUp({
    taxAppealData: parcel?.appealHistory ?? null, assessorAppeals: parcel?.assessorAppeals ?? null, lienData: lien,
    debtSnapshot: debt?.snap ?? null,
  });
  const professionals = [
    ...buildingPros.groups.map(group => ({ ...group, scope: "building record; not necessarily this unit" })),
    ...unitPros.groups.map(group => ({ ...group, scope: "subject unit PIN" })),
  ];
  const snapshot = run.listingSnapshot;
  const comparable = selectLocalRentalComps(rentals?.listings ?? [], {
    bedrooms: snapshot?.bedrooms, bathrooms: snapshot?.bathrooms,
    squareFeet: snapshot?.squareFeet, propertyType: snapshot?.propertyType,
  });
  const benchmarkComparison = compareRentalBenchmarks(comparable.listings, snapshot?.bedrooms,
    marketResult.status === "fulfilled" ? marketResult.value : null);
  const policy = condoPurchasePolicy(run, parcel);
  const taxAttorneyNames = unitPros.groups.filter(group => group.key === "taxAttorneys")
    .flatMap(group => group.entries.map(entry => entry.name));
  const professionalNames = professionals.flatMap(group => group.entries.map(entry => entry.name));
  const taxEvidence = taxExemptionEvidence(tax, parcel?.exemptionHistory);
  const rates = rateResult.status === "fulfilled" ? rateResult.value : null;
  const insured = homeInsurance(input.geo?.zipCode);
  const premium = policy.condoUnitPurchase ? insured?.condo : insured?.building;
  const insurance = premium ? { annual: premium.now, source: `${policy.condoUnitPurchase
    ? `The middle premium Chicago condo owners reported to the Census in ${premium.year}`
    : `The average policy in ZIP ${insured!.zip} in ${premium.year}, from insurers' records published by the U.S. Treasury`} ($${premium.recorded}), raised by the federal price index for homeowner's insurance to ${insured!.pricesAsOf}.` } : null;
  const planningScenario = !input.listingError
    ? primaryResidencePlanningScenario({ run, taxYears: taxEvidence.years, comparableListings: comparable.listings, rates, insurance }) : null;
  const rentalEvidence = {
    source: "RentCast radius listings", maximumRadiusMiles: 0.75,
    fetchedAt: rentals?.fetchedAt ?? null, stale: rentals?.isStale ?? false,
    refreshError: rentals?.refreshError ?? null,
    comparableListings: comparable.listings, comparableScreening: comparable.basis,
    zipCrossCheck: benchmarkComparison,
    // Explicitly distinguish local aggregates from property-matched comparables.
    nearbyBedroomContext: rentals?.byBedroom ?? [],
    qualification: rentals?.listings
      ? "Radius is an outer limit, not proof of comparable micro-location, condition, or amenities. Do not silently widen it."
      : "Individual radius listing attributes unavailable in the current cache; bedroom aggregates do not support a subject rent or carrying-cost coverage estimate. The ZIP benchmark does not replace missing local comparables.",
  };
  const twin = renovatedNearby({
    comps: input.comps, permits, propertyClass: String(tax?.propertyClass ?? parcel?.characteristicsData?.propertyClass ?? ""),
    buyerPrice: Number(run.reportContext?.valuation?.purchasePrice) || null, listing: input.listingError ? null : snapshot,
  });
  const nearbySales = input.comps ? nearbySalesEvidence(input.comps) : null;
  const listingAge = Date.now() - Date.parse(snapshot?.checkedAt ?? "");
  const listingIsRecent = listingAge >= 0 && listingAge < 24 * 60 * 60 * 1000;
  const blocks = [
    "\nPROPERTY PURCHASE SCOPE:\n" + JSON.stringify(policy),
    "\nSAVED QUESTIONNAIRE AND REFERRAL REQUESTS:\n" + JSON.stringify(questionnaireEvidence(run)),
    "\nSUBJECT LISTING SNAPSHOT (listing claims, not county facts):\n" + JSON.stringify({
      marketStatus: marketStatus(snapshot, parcel?.saleHistory),
      notFullyConfirmed: headerListing(snapshot, parcel?.saleHistory).why,
      snapshot: snapshot ?? null, refreshError: input.listingError ?? null,
      currentAskingPrice: !input.listingError && listingIsRecent && ["active", "pending"].includes(snapshot?.status) ? snapshot.listPrice : null,
      dateRule: listingIsRecent ? null : "This listing check is over a day old. State its checkedAt date with any price or status; do not call it current.",
      askingVersusPriorSale: input.listingError ? null : askingPriceComparison(snapshot, recordedSales),
    }),
    "\nPROPERTY TAX BILL AND EXEMPTION BASIS:\n" + JSON.stringify(taxEvidence),
    "\nPARCEL IDENTITY EVIDENCE:\n" + JSON.stringify(parcel?.identityEvidence ?? { pin: parcel?.pin ?? null, matchedUnit: parcel?.matchedUnit ?? null }),
    "\nRECORDED PROPERTY PROFESSIONALS:\n" + JSON.stringify({
      groups: professionals,
      sourceCoverage: { building: buildingPros.sourceCoverage, unit: unitPros.sourceCoverage },
      rules: "Include recorded names and dated roles. Historical involvement is not endorsement, availability, a personal success rate, or proof of work on the subject unit. Prior recorded lenders are not recommendations.",
    }),
    "\nDOCUMENTED WORK TIMELINE (building scope, not proof of unit renovation/completion):\n" + JSON.stringify(permits),
    "\nRENTAL MARKET DATA (local comparables first, ZIP same-bedroom cross-check second):\n" + JSON.stringify(rentalEvidence),
    "\nSAVED FINANCIAL SCENARIO (user assumptions and calculator results; not verified records):\n" + JSON.stringify(run.reportContext?.valuation ?? null),
    "\nDATED MORTGAGE MARKET BENCHMARKS:\n" + JSON.stringify(rateResult.status === "fulfilled" ? rateResult.value : { unavailable: true }),
    "\nILLUSTRATIVE RENT-OUT PLANNING SCENARIO (same website calculator engine, explicit defaults):\n" + JSON.stringify(planningScenario),
    ...(nearbySales ? [nearbySales] : []), ...(twin ? [renovatedNearbyEvidence(twin)] : []),
    ...(input.addition ? [additionEvidence(input.addition)] : []),
  ];
  return { blocks, renovatedNearby: twin, planningScenario, policy: { ...policy, taxAttorneyNames, professionalNames, rentalBenchmarkComparisonAvailable: !!benchmarkComparison } };
}
