import { countyUnits, listingUnits, propertyUnits } from "@shared/propertyUnits";
import { permitsAt } from "@shared/permitUnits";
import { AssessorAppeals } from "@/components/report/AssessorAppeals";
import { ASSESSOR_APPEALS_SINCE, ASSESSOR_APPEALS_URL, assessorOutcome, assessorReducedYears } from "@shared/assessorAppeals";
import React, { useEffect, useLayoutEffect, useState, useCallback, useRef, memo, useMemo, useContext, Fragment } from "react";
import ReactDOM from "react-dom";
import TaxMailingDetails from "@/components/TaxMailingDetails";
import { EXEMPTION_TYPES, exemptionReceived, noneOnBill, formatExemptionValue, exemptionAmountSummary } from "@shared/exemptions";
import { useRoute, useLocation } from "wouter";
import { buildScanSections } from "@/components/report/scanBuilder";
import { REPORT_SECTION_TITLES } from "@/components/report/sectionRegistry";
import { AccordionSection, buildSubsectionNumbers, KypSubhead, SectionNumberContext } from "@/components/report/AccordionSection";
import { NewBusinessLicensesSection } from "@/components/report/NewBusinessLicensesSection";
import { DevelopmentSection } from "@/components/report/DevelopmentSection";
import { ProfessionalRecordSection } from "@/components/report/ProfessionalRecordSection";
import type { ProfessionalRecord } from "@shared/professionalRecord";
import { OwnershipTitleSection, deriveSaleHistory } from "@/components/report/OwnershipTitleSection";
import { isCurrentDebtSnapshot } from "@shared/debtSnapshotVersion";
import { debtTimelineAttemptKey } from "@/lib/debtTimelineState";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { formatNewsDate } from "@/lib/newsDate";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { levelRating, closestSchool, ratingScore, ratingTier } from "@/lib/schoolsDisplay";
import { useListingSnapshot, useGenerateListingSnapshot, listingSnapshotAuthHeaders, useUpdateRunLabel, useRun, usePublicRun, useGeocodeLookup, useZoningInfo, useBusinessUses, useZoningCompatibility, useChildcareAccess, useCommunityAreaChildcareAccess, useGroceryAccess, useCommunityAreaGroceryAccess, useSbifEligibility, useNmtcEligibility, useMmrpEligibility, useHubZoneEligibility, useQctEligibility, useChaOpportunityArea, useTransitProximity, useTODStatus, useEvStations, useGasStations, useHotels, useRestaurants, useCoffeeShops, useBars, useNearbyDayCares, usePropertyTax, useRefreshPropertyTax, useLienSearch, usePinLookup, useProximityData, useMichelinNearby, useMuralsNearby, useDesignatedLandmarksNearby, useEVRegistrations, useCannabisDispensariesByZip, useUpdateProjectType, useUpdateFunnelAnswers, useUpdateManualProperty, useCensusACS, useCombinedPermitViolations, useCrimeStats, useCrimeTractRanking, useCrimeTakeaway, useGenerateCrimeTakeaway, useHmdaTakeaway, useGenerateHmdaTakeaway, useNewsTakeaway, useGenerateNewsTakeaway, useNeighborhoodNewsTakeaway, useGenerateNeighborhoodNewsTakeaway, useTransitTakeaway, useGenerateTransitTakeaway, useElectionData, useVehicleOwnership, useSeniorsData, useSeniorsZipData, useLanguageData, useLanguageZipData, useChildcareEnhancedData, useChildcareEnhancedZipData, useLandmarkStatus, useChildcareCapacity, useChildcareCapacityZip, useFairMarketRent, useCtaRidership, useCtaBusRidership, useMetraRidership, useMetraLineRidership, useNewConstruction, useNearbyNewConstruction, useNearbyBusinessLicenses, useNearbyArtGalleries, useAddressNews, useNeighborhoodNews, useCorridorNews, useVacantBuildingsNearby, useMortgageRate, useToggleFavorite, useHmdaStats, useUpcomingDevelopments, useComparableSales, useSBALoans, useSchoolsNearby, useAirbnbStats, useRentcast, useRentcastRadius, useRentcastHistory, useJBANearby, useLocationIncentives, useZbaApprovals, useRelatedParcels, useLoopNet, useZoningHistory, useTransactionTrends, useSidewalkCafe, useBusinessLicenseHistory, useGooglePlaces, useTrafficCount, useLodesData, useListingData, useIncentivesCheck, useSbaRates, useDebtSnapshot, useBuildDebtSnapshot } from "@/hooks/use-runs";
import { buildDebtCardModel } from "@shared/debtCardModel";
import { incentivePurposeAdjustment } from "@shared/incentivePurpose";
import { visibleIncentives, MMRP_INTAKE_NOTICE } from "@shared/incentiveLifecycle";
import { nmtcPresentation } from "@shared/nmtcPresentation";
import { withoutRepeatedNews } from "@/components/report/newsArticleDedup";
import { classifyArticle } from "@shared/articleSubject";
import { detectAssemblage, buildAssemblageTakeaway } from "@shared/assemblage";
import { resolveDistress } from "@shared/lienDistress";
import { countOpenPropertyLiens, isOpenClaim, mergePropertyClaims } from "@shared/recorderFilingDetails";
import { buildListingChecks, classifyDisclosures, daysOnMarketVerdict, hasValidatedArmLengthSaleAfterFinding, listingClaimLabel } from "@shared/listingChecks";
import { Leaf, Printer, Menu, X, Search, ClipboardList } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { zoningHistoryStatus } from "@/lib/zoningHistoryStatus";
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Cell, ReferenceLine } from 'recharts';
import { Sidebar } from "@/components/Sidebar";
import { FunnelModal, ROLES, TRANSACTION_TYPES, REFERRAL_OPTIONS, type FunnelAnswers } from "@/components/FunnelModal";
import { PrintSettingsDialog, type PrintSection } from "@/components/PrintSettingsDialog";
import { ReportChat } from "@/components/ReportChat";
import { PropertyMap } from "@/components/PropertyMap";
import { HMDAFinancingStats, HMDABuyerProfile, HMDALenders, HMDAMarketMixPanel } from "@/components/HMDAStats";
import { ComparableSalesView } from "@/components/ComparableSalesView";
import { IncentiveCheckerCards, checkerAvail, checkerTypeGroup } from "@/components/IncentivesCheckerSection";
import { INC_STATE, IncentiveTypeLabel, IncentiveTifChip as SectionDetailChip } from "@/components/incentivePrimitives";
import { IncentiveCard } from "@/components/IncentiveCard";
import { ChildcareDemandMeter } from "@/components/ChildcareDemandMeter";
import { SBALoansView, SBAKpiStrip } from "@/components/SBALoansView";
import CorridorIntelligenceView, { type CorridorCardData } from "@/components/CorridorIntelligenceView";
import { ProjectTypeCombobox } from "@/components/ProjectTypeCombobox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { PropertyTaxStatusBadges } from "@/components/PropertyTaxStatusBadges";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MapPin, Building2, Ruler, Map as MapIcon, Layers, CheckCircle2, XCircle, Home, Store, Factory, AlertTriangle, ClipboardCheck, Baby, Info, DollarSign, ExternalLink, User, Vote, Train, Bus, RefreshCw, Receipt, Zap, Fuel, Hotel, Utensils, Coffee, Wine, ShoppingCart, Mail, Eye, Globe, Briefcase, TrendingUp, TrendingDown, Star, Users, ChevronDown, ChevronUp, ChevronRight, Landmark, Building, Award, Calculator, TreePine, Pencil, Plus, History, FileText, Scale, Waves, Bike, Plane, BarChart3, HardHat, Navigation, Palette, Newspaper, GraduationCap, Link2, CreditCard, Lock, Mic, Gavel, Car, Tag, Copy, BookOpen, EyeOff, Calendar } from "lucide-react";
import { yearsTile } from "@/lib/wardZoningDisplay";
import { applySpecialDistricts } from "@shared/specialDistricts";
import { ZoningSection } from "@/components/report/ZoningSection";
import { useSimilarCases, useWardFilings } from "@/components/report/ZoningFilings";
import { CHICAGO_ZONING_DATA, heightText } from "@shared/zoningData";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { motion } from "framer-motion";
import { formatAddress } from "@/lib/formatAddress";
import { savedReportAddress } from "@shared/addressUnit";
import { CondoUnitNotice } from "@/components/report/CondoUnitNotice";
import { derivePlacesSearchTerm } from "@shared/placesSearch";
import { groupLicenseEstablishments, licenseEstablishmentKey, titleCaseBusiness as titleCaseBiz } from "@shared/businessLicenses";
import { computeValuationMetrics, computeNoiModel, computeDscrLoanRatio, isSbaRealEstateDominant, type ValuationSnapshot } from "@/lib/valuation";
import StatTile from "@/components/StatTile";
import InsightReportSection from "@/components/InsightReportSection";
import { CountyRecordSection } from "@/components/report/CountyRecordSection";
import { CountyLookupStatus } from "@/components/report/CountyLookupStatus";
import { useReportCountyRecords } from "@/hooks/use-runs";
import { useAutoListingCheck } from "@/hooks/use-auto-listing-check";
import { listingNeedsRecheck, marketStatus } from "@shared/marketStatus";
import { DaycareAnalysis } from "@/components/report/DaycareAnalysis";
import { ProjectUseAreaControl, LicensedBusinessList, OpenStatusContext, ProjectUseCountBlocks, ProjectUseGoogleMaps } from "@/components/report/ProjectUseAnalysisSpine";
import { EVChargingTable, EVRegistrationTrends, FoodAccessPanel, GroceryLicenseList, getEVChargingSiteCount, HotelShortTermRentalGroup, LicensedBusinessPanel, SeniorPopulationPanel, VehicleOwnershipPanel } from "@/components/report/ProjectUseDomainPanels";
import { trackEvent } from "@/lib/analytics";
import { setReportScope } from "@/lib/reportScope";
import { fallbackSummaryBadge, headerBadgeNumber, headerCountyRecordBadge, headerFarCeilingBadge, type HeaderBadgeState } from "@/lib/sectionHeaderBadges";
import { lastFullBill, nextChicagoReassessment, taxBillRows } from "@shared/taxBillTable";
import { hasTaxBillEvidence } from "@shared/countyRecordEvidence";
import { ZeroTaxExemptionReview } from "@/components/report/ZeroTaxExemptionReview";
import { ValuationCalculator } from "@/components/report/ValuationCalculator";
import { activeListingMonthlyHoa } from "@shared/listingHoa";
import { questionnaireContext, reportAssistantSections } from "@shared/reportAssistantContext";
import type { CalculatorChatController } from "@shared/calculatorChat";

function proRoleIcon(role: string) {
  const r = (role || '').toLowerCase();
  const common = { viewBox: '0 0 24 24', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  if (/architect|engineer|design/.test(r)) return <svg {...common}><circle cx="12" cy="12" r="9"/><polygon points="16.5 7.5 13.7 13.7 7.5 16.5 10.3 10.3"/></svg>;
  if (/general/.test(r)) return <svg {...common}><path d="M2 18a1 1 0 0 0 1 1h18a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1z"/><path d="M10 10V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5"/><path d="M4 15v-3a6 6 0 0 1 6-6"/><path d="M14 6a6 6 0 0 1 6 6v3"/></svg>;
  if (/electric/.test(r)) return <svg {...common}><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/></svg>;
  if (/mason/.test(r)) return <svg {...common}><rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 9.3h18"/><path d="M3 14.6h18"/><path d="M9 4v5.3"/><path d="M15 9.3v5.3"/><path d="M9 14.6V20"/></svg>;
  if (/sign/.test(r)) return <svg {...common}><rect x="3" y="4" width="18" height="10" rx="1.5"/><path d="M12 14v6"/><path d="M8 20h8"/><path d="M7 9h10"/></svg>;
  if (/expedit/.test(r)) return <svg {...common}><rect x="4" y="4" width="16" height="18" rx="2"/><path d="M9 2h6a1 1 0 0 1 1 1v2H8V3a1 1 0 0 1 1-1z"/><path d="M8.5 12h7"/><path d="M8.5 16h4.5"/></svg>;
  if (/plumb/.test(r)) return <svg {...common}><path d="M12 2.7S6 9 6 14a6 6 0 0 0 12 0c0-5-6-11.3-6-11.3z"/></svg>;
  return <svg {...common}><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.7 2.7-2-2 2.7-2.7z"/></svg>;
}


function formatNumberWithCommas(value: string): string {
  // Remove non-numeric chars except decimal point
  const numericValue = value.replace(/[^\d.]/g, '');
  if (!numericValue) return '';

  // Split on decimal if present
  const parts = numericValue.split('.');
  // Add commas to integer part
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.join('.');
}

// Helper to parse comma-formatted string to number
function parseFormattedNumber(value: string): number {
  return parseFloat(value.replace(/,/g, '')) || 0;
}

function formatSignedValue(value: number): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toLocaleString("en-US")}`;
}

function buildValuationRentalSources(snapshot: any, radiusRentcast: any, rentcast: any, fmr: any, units: number) {
  const sources: Array<{ key: string; label: string; annualRent: number; source: string; basis: "actual" | "market" | "manual" }> = [];
  const expectedUnits = Number(snapshot?.unitCount) || units;
  const seenUnits = new Set<string>();
  const rentRoll = (Array.isArray(snapshot?.rentRoll) ? snapshot.rentRoll : []).filter((row: any) => {
    if (!(Number(row.monthlyRent) > 0)) return false;
    const unit = row.unit ? String(row.unit).trim().toLowerCase() : "";
    if (unit && seenUnits.has(unit)) return false;
    if (unit) seenUnits.add(unit);
    return true;
  });
  const rollAnnual = Math.round(rentRoll.reduce((sum: number, row: any) => sum + Number(row.monthlyRent), 0) * 12);
  if (rollAnnual > 0 && rentRoll.length >= expectedUnits) {
    sources.push({ key: "listing_rentroll", label: `Listing rent roll · ${rentRoll.length} units · ${rollAnnual.toLocaleString()}/yr`, annualRent: rollAnnual, source: "Listing rent roll", basis: "actual" });
  }
  if (Number(snapshot?.grossAnnualIncome) > 0) {
    sources.push({ key: "listing_gross", label: `Listing stated gross income · ${Number(snapshot.grossAnnualIncome).toLocaleString()}/yr`, annualRent: Math.round(Number(snapshot.grossAnnualIncome)), source: "Listing stated income", basis: "actual" });
  }
  const bedroomRents = radiusRentcast?.byBedroom?.length ? radiusRentcast.byBedroom : rentcast?.byBedroom ?? [];
  for (const row of bedroomRents) {
    if (Number(row.medianRent) > 0) {
      const bedrooms = Number(row.bedrooms);
      sources.push({
        key: `rentcast_${bedrooms}`, label: `RentCast · ${bedrooms === 0 ? "studio" : `${bedrooms}BR`} × ${units} unit${units === 1 ? "" : "s"}`,
        annualRent: Math.round(Number(row.medianRent) * units * 12), source: "RentCast market estimate", basis: "market",
      });
    }
  }
  const fmrBeds: Array<[string, number]> = [
    ["efficiency", 0], ["oneBed", 1], ["twoBed", 2], ["threeBed", 3], ["fourBed", 4],
  ];
  for (const [key, bedrooms] of fmrBeds) {
    const monthly = Number(fmr?.rents?.[key]);
    if (monthly > 0) {
      sources.push({
        key: `fmr_${bedrooms}`, label: `HUD Fair Market Rent · ${bedrooms === 0 ? "efficiency" : `${bedrooms}BR`} × ${units} unit${units === 1 ? "" : "s"}`,
        annualRent: Math.round(monthly * units * 12), source: "HUD FMR estimate", basis: "market",
      });
    }
  }
  if (rollAnnual > 0 && rentRoll.length < expectedUnits) {
    sources.push({
      key: "listing_rentroll_partial",
      label: `Partial listing rent roll · ${rentRoll.length} of ${expectedUnits} units · not extrapolated`,
      annualRent: rollAnnual, source: `Partial listing rent roll (${rentRoll.length} of ${expectedUnits}; not extrapolated)`, basis: "actual",
    });
  }
  return sources;
}

function zoningHistoryDateLabel(value: unknown): string | null {
  if (!value) return null;
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function zoningHistoryDate(value: unknown, short = false): string {
  if (!value) return 'Not in the record';
  // The docket gives only a case year for older Board cases.
  if (/^\d{4}$/.test(String(value))) return String(value);
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return 'Not in the record';
  return date.toLocaleDateString('en-US', short
    ? { month: 'short', day: 'numeric', year: 'numeric' }
    : { month: 'long', day: 'numeric', year: 'numeric' });
}

function normalizedZoningAddress(value: string | undefined | null): string {
  return String(value || '')
    .toUpperCase()
    .replace(/\b(NORTH)\b/g, 'N')
    .replace(/\b(SOUTH)\b/g, 'S')
    .replace(/\b(EAST)\b/g, 'E')
    .replace(/\b(WEST)\b/g, 'W')
    .replace(/\b(AVENUE|AVE|STREET|ST|ROAD|RD|BOULEVARD|BLVD|DRIVE|DR|PLACE|PL|COURT|CT|LANE|LN|WAY|PARKWAY|PKWY)\.?\b/g, '')
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseZoningNumber(value: string): number | null {
  const words: Record<string, number> = {
    one: 1, two: 2, three: 3, four: 4, five: 5,
    six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  };
  const normalized = value.toLowerCase().trim();
  if (words[normalized] != null) return words[normalized];
  const number = Number(normalized);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function parseBoardUnitEvidence(description: string | null | undefined): {
  count: number | null;
  breakdown: { front?: number; rear?: number } | null;
} {
  const text = String(description || '');
  const matches = Array.from(text.matchAll(/\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+dwelling\s+units?\b/gi));
  if (!matches.length) return { count: null, breakdown: null };
  const counts = matches
    .map((match) => parseZoningNumber(match[1]))
    .filter((count): count is number => count != null);
  if (!counts.length) return { count: null, breakdown: null };
  const breakdown: { front?: number; rear?: number } = {};
  for (const match of matches) {
    const count = parseZoningNumber(match[1]);
    if (count == null || match.index == null) continue;
    const context = text.slice(Math.max(0, match.index - 80), match.index + match[0].length + 100);
    if (/\bfront\b/i.test(context) && breakdown.front == null) breakdown.front = count;
    else if (/\brear\b/i.test(context) && breakdown.rear == null) breakdown.rear = count;
  }
  return {
    count: counts.reduce((sum, count) => sum + count, 0),
    breakdown: breakdown.front != null || breakdown.rear != null ? breakdown : null,
  };
}

function buildZoningHistoryView(
  items: any[] | undefined,
  currentZone: string | null | undefined,
  subjectAddress: string | undefined,
  coverage?: any,
) {
  const rawItems = Array.isArray(items) ? items : [];
  const councilItems = rawItems.filter((item) => item.type === 'legistar');
  const zbaItems = rawItems.filter((item) => item.type === 'zba');
  const priority: Record<string, number> = { Approved: 4, Denied: 4, Withdrawn: 3, Continued: 1, Recorded: 2 };
  const zbaByCase = new Map<string, any[]>();
  for (const item of zbaItems) {
    // Every item here already matched this property, so the case number alone joins its hearings.
    const key = item.ordinanceId || `${item.title}|${normalizedZoningAddress(item.matchedAddress)}`;
    zbaByCase.set(key, [...(zbaByCase.get(key) || []), item]);
  }
  const caseRows = Array.from(zbaByCase.values()).map((hearings) => {
    const ordered = [...hearings].sort((a, b) =>
      ((priority[b.decision] || 0) - (priority[a.decision] || 0))
      || String(b.date || '').localeCompare(String(a.date || '')),
    );
    const final = { ...ordered[0] };
    const prior = hearings
      .filter((item) => item !== ordered[0] && item.date)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
    final.hearingDates = prior.map((item) => item.date);
    return final;
  });
  const rows = [...councilItems, ...caseRows].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const isMapAmendment = (item: any) =>
    !!(item.fromZone || item.toZone || /reclassif|map amendment|rezon/i.test(item.title || ''));
  const isEnacted = (item: any) =>
    !!item.passedDate && !/\b(withdrawn|failed|denied|not passed|tabled)\b/i.test(String(item.status || ''));
  // A Council filing records an application, not an actual district change,
  // until the City record supplies a passage date.
  const rezoning = councilItems.find((item) => isMapAmendment(item) && isEnacted(item));
  // A description can be copied across a continuation, denial, or withdrawal.
  // Only a final approved case can support wording about what the Board ordered.
  const boardConfiguration = caseRows.find((item) =>
    item.decision === 'Approved'
    && /front building.*rear building/i.test(item.description || ''),
  );
  const boardUnitEvidence = parseBoardUnitEvidence(boardConfiguration?.description);
  const developmentAddress = rezoning?.developmentAddress;
  const developmentElsewhere = !!developmentAddress
    && normalizedZoningAddress(developmentAddress) !== normalizedZoningAddress(subjectAddress);
  const subjectYear = Number(String(boardConfiguration?.date || rezoning?.passedDate || rezoning?.date || '').slice(0, 4));
  const yearsAgo = subjectYear ? Math.max(0, new Date().getFullYear() - subjectYear) : null;
  const approvedCase = caseRows.find((item) => item.decision === 'Approved' || item.decision === 'Denied');
  let takeaway = zoningHistoryStatus(coverage, rows.length).summary;
  if (boardConfiguration) {
    takeaway = boardUnitEvidence.count != null
      ? `Subdivided in ${String(boardConfiguration.date).slice(0, 4)} — the Board's order kept ${boardUnitEvidence.count} dwelling units across the front and rear buildings.`
      : `Subdivided in ${String(boardConfiguration.date).slice(0, 4)} — the Board's order addressed the existing front and rear buildings.`;
  } else if (developmentElsewhere && rezoning) {
    takeaway = `Split from ${developmentAddress}’s zoning lot in ${String(rezoning.passedDate || rezoning.date).slice(0, 4)} — the filing names development on the other parcel.`;
  } else if (rezoning?.toZone) {
    takeaway = `Rezoned to ${rezoning.toZone} in ${String(rezoning.passedDate || rezoning.date).slice(0, 4)}${yearsAgo ? ` — ${yearsAgo} year${yearsAgo === 1 ? '' : 's'} ago` : ''}.`;
  } else if (approvedCase) {
    takeaway = `${approvedCase.decision} at the Zoning Board — ${approvedCase.ordinanceId || 'recorded case'} in ${String(approvedCase.date).slice(0, 4)}.`;
  }

  const matterGroups = new Map<string, { key: string; rows: any[] }>();
  const groupForKey = (key: string) => {
    if (!matterGroups.has(key)) matterGroups.set(key, { key, rows: [] });
    return matterGroups.get(key)!;
  };
  // Final ZBA decisions on the same date share a hearing track. Council actions
  // remain independent unless the source data eventually supplies a durable
  // cross-record identifier; temporal proximity is not evidence of one matter.
  for (const item of caseRows) {
    const date = String(item.date || '').slice(0, 10) || 'undated';
    groupForKey(`zba:${date}`).rows.push(item);
  }
  for (let index = 0; index < councilItems.length; index++) {
    const item = councilItems[index];
    groupForKey(`council:${item.ordinanceId || item.id || index}`).rows.push(item);
  }
  const matters = Array.from(matterGroups.values())
    .map((matter) => {
      const orderedRows = [...matter.rows].sort((a, b) =>
        String(b.passedDate || b.date || '').localeCompare(String(a.passedDate || a.date || '')),
      );
      const text = orderedRows.map((item) => `${item.description || ''} ${item.title || ''}`).join(' ');
      const label = /subdivid|lot split|two zoning lots|divide the lot/i.test(text)
        ? 'the subdivision'
        : /lot area per dwelling unit/i.test(text) && /setback|parking/i.test(text)
          ? 'the new building'
          : null;
      const decidedDate = orderedRows
        .map((item) => String(item.passedDate || item.date || '').slice(0, 10))
        .filter(Boolean)
        .sort()
        .pop() || null;
      return {
        key: matter.key,
        label,
        track: `${orderedRows.length} action${orderedRows.length === 1 ? '' : 's'}${decidedDate ? ` · decided ${zoningHistoryDate(decidedDate, true)}` : ''}`,
        rows: orderedRows,
      };
    })
    .sort((a, b) => {
      const dateA = a.rows.map((item) => String(item.passedDate || item.date || '')).filter(Boolean).sort().pop() || '';
      const dateB = b.rows.map((item) => String(item.passedDate || item.date || '')).filter(Boolean).sort().pop() || '';
      return dateB.localeCompare(dateA);
    });

  return {
    rawItems,
    rows,
    matters,
    caseRows,
    rawHearingCount: zbaItems.length,
    actionCount: councilItems.length + caseRows.length,
    councilItems,
    zbaItems,
    rezoning,
    hasUnenactedMapFiling: councilItems.some((item) => isMapAmendment(item) && !isEnacted(item)),
    boardConfiguration,
    developmentAddress,
    developmentElsewhere,
    boardUnitCount: boardUnitEvidence.count,
    boardUnitBreakdown: boardUnitEvidence.breakdown,
    takeaway,
  };
}

/** Ordinance O2025-0014498: the Council reverses a Type 1 rezoning whose 2 years ran out. */
const TYPE1_LAPSE_EXAMPLE = 'https://chicityclerkelms.chicago.gov/Matter/?matterId=CDC59299-5CBE-EF11-B8E9-001DD8306DF0';

function zoningCouncilActionLabel(item: any): string {
  if (item.fromZone || item.toZone || /reclassif|map amendment|rezon/i.test(item.title || '')) {
    return 'City Council map amendment';
  }
  return item.actionType ? `City Council ${String(item.actionType).toLowerCase()}` : 'City Council zoning action';
}

function zoningHistoryCoverageText(coverage: any): string | null {
  if (!coverage) return null;
  const city = coverage.cityCouncil?.note;
  const zba = coverage.zba?.note;
  const parts = [city ? `City Council: ${city}` : null, zba ? `ZBA: ${zba}` : null].filter(Boolean);
  return parts.length ? parts.join(' ') : null;
}

function LocationFactCard({ label, value, icon: Icon, loading = false, highlight = false }: any) {
  return (
    <Card className={`border border-border ${highlight ? 'border-foreground' : ''}`}>
      <CardContent className="p-4 flex flex-col h-full justify-between">
        <div className="flex items-center gap-2 text-muted-foreground mb-2">
          <Icon className="w-4 h-4" />
          <span className="font-jbmono text-xs font-bold uppercase tracking-wider">{label}</span>
        </div>
        {loading ? (
          <Skeleton className="h-8 w-3/4" />
        ) : (
          <div className="font-jbmono font-bold text-lg md:text-xl truncate" title={value || "N/A"}>
            {value || "N/A"}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ValuationMetricBridge({
  runId,
  metric,
  onMetric,
}: {
  runId: number | null;
  metric: string | undefined;
  onMetric: (runId: number | null, metric: string | undefined) => void;
}) {
  useEffect(() => {
    onMetric(runId, metric);
    return () => onMetric(runId, undefined);
  }, [runId, metric, onMetric]);
  return null;
}

// Incentive sub-section IDs that have an eligibility gate — used in handlePrint to exclude non-eligible ones
const INCENTIVE_SUBSECTION_IDS = ['tod', 'sbif', 'nmtc', 'mmrp', 'enterprise-zone', 'nof', 'invest-sw', 'hubzone', 'qct', 'cha-opportunity', 'class6b', 'class7', 'cdg', 'adu'] as const;

// SBIF ineligible business uses (SomerCor / Chicago DPD): national chains, liquor stores, gas stations,
// employment agencies, hotels/motels, places of worship, currency exchanges, adult uses, smoke shops,
// loan stores, private clubs, tobacco dealers, pawn shops, wagering facilities, storage warehouses,
// fortune telling, K-12 schools, start-up bars/taverns, branch banks, firearms dealers, start-up banquet halls.
// Mapped to this app's project-type names:
const SBIF_INELIGIBLE_PROJECT_TYPES = [
  'Liquor Store (Package Goods)',
  'Gas Station',
  'Hotel / Motel',
  'Religious Assembly (Church, Temple, Mosque)',
  'Currency Exchange',
  'Adult Entertainment',
  'Payday / Consumer Loan',
  'Pawn Shop',
  'Self-Storage Facility',
  'Warehouse / Distribution',
  'Outdoor Storage (Accessory)',
  'School (Private K-12)',
  'Tavern / Bar',
  'Bank / Credit Union',
];

// ── Insight-report print injection ──────────────────────────────────────────
// The insight report is a standalone HTML document with its own global CSS
// (*, body, :root, @page). To print it inside this page without clobbering the
// app's styles, every selector is scoped under #insight-print-root.
function scopeInsightCss(raw: string): string {
  let css = raw
    // drop @media print blocks (they only restyle the standalone body)
    .replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
    // drop @page — the app's own @page rules govern the combined print
    .replace(/@page\s*\{[^}]*\}/g, '');
  return css.replace(/(^|\})([^{}@]+)\{/g, (_m, brace, selList) => {
    const scoped = selList
      .split(',')
      .map((s: string) => {
        const sel = s.trim();
        if (!sel) return '';
        if (sel === ':root' || sel === 'body' || sel === 'html') return '#insight-print-root';
        if (sel === '*') return '#insight-print-root *';
        return `#insight-print-root ${sel}`;
      })
      .filter(Boolean)
      .join(',');
    return `${brace}\n${scoped}{`;
  });
}

// Print-time overrides: the report's fixed 816×1056px pages must reflow to the
// app's printable width instead of overflowing the 0.6in page margins.
const INSIGHT_PRINT_OVERRIDES = `
#insight-print-root { display: none; }
@media print {
  #insight-print-root { display: block !important; background: #fff !important; }
  #insight-print-root .page {
    width: 100% !important;
    height: auto !important;
    min-height: 0 !important;
    overflow: visible !important;
    padding: 0 0 10pt 0 !important;
    page-break-after: always;
  }
}`;

// Builds and prepends a hidden, print-only container holding the insight
// report. Returns the element so the caller can remove it after printing.
function injectInsightForPrint(insightHtml: string): HTMLElement {
  // Idempotency: never allow two injected roots (e.g. after an aborted print)
  document.getElementById('insight-print-root')?.remove();

  const doc = new DOMParser().parseFromString(insightHtml, 'text/html');
  // Sanitize: the HTML is generated by our own server template, but defend the
  // DOM boundary anyway — strip active content and event handlers.
  doc.querySelectorAll('script, iframe, object, embed, form, link, meta').forEach(s => s.remove());
  doc.body.querySelectorAll('*').forEach(el => {
    for (const attr of Array.from(el.attributes)) {
      const n = attr.name.toLowerCase();
      const v = attr.value.trim().toLowerCase();
      if (n.startsWith('on')) el.removeAttribute(attr.name);
      else if ((n === 'href' || n === 'src' || n === 'xlink:href') && (v.startsWith('javascript:') || v.startsWith('data:text/html'))) {
        el.removeAttribute(attr.name);
      }
    }
  });
  const css = Array.from(doc.querySelectorAll('style')).map(s => s.textContent || '').join('\n');

  // The report uses Instrument Serif, which the app itself doesn't load
  if (!document.querySelector('link[href*="Instrument+Serif"]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Instrument+Serif&display=swap';
    document.head.appendChild(link);
  }

  const root = document.createElement('div');
  root.id = 'insight-print-root';
  const styleEl = document.createElement('style');
  styleEl.textContent = scopeInsightCss(css) + INSIGHT_PRINT_OVERRIDES;
  root.appendChild(styleEl);
  const content = document.createElement('div');
  content.innerHTML = doc.body.innerHTML;
  root.appendChild(content);
  document.body.prepend(root);
  return root;
}

const PRINT_SECTIONS: PrintSection[] = [
  // Location & Overview
  { id: 'location-facts', label: 'Location Facts (Header)', defaultChecked: true, group: 'Location & Overview' },
  { id: 'map', label: 'Location Map', defaultChecked: true, group: 'Location & Overview' },
  { id: 'listing-snapshot', label: 'Active Listing Snapshot', defaultChecked: true, group: 'Location & Overview' },

  // Project Use & Zoning
  { id: 'project-type', label: REPORT_SECTION_TITLES.zoning, defaultChecked: true, group: 'Project Use & Zoning' },
  { id: 'ward', label: 'Ward & Alderperson', defaultChecked: true, level: 1, group: 'Project Use & Zoning' },
  { id: 'zoning-details', label: 'Zoning District Details', defaultChecked: true, level: 1, group: 'Project Use & Zoning' },
  { id: 'zoning-history', label: REPORT_SECTION_TITLES.zoningHistory, defaultChecked: true, level: 1, group: 'Project Use & Zoning' },

  // Project Use Analysis (project-type-specific sections)
  { id: 'childcare', label: 'Childcare Access', defaultChecked: true, group: 'Project Use Analysis', requiresProjectType: ['Day Care Center', 'School (Private)'] },
  { id: 'childcare-demographics', label: 'Childcare Demographics', defaultChecked: true, level: 1, group: 'Project Use Analysis', requiresProjectType: ['Day Care Center', 'School (Private)'] },
  { id: 'parents-labor', label: 'Parents in Labor Force', defaultChecked: true, level: 1, group: 'Project Use Analysis', requiresProjectType: ['Day Care Center', 'School (Private)'] },
  { id: 'daycare-estimator', label: 'Day Care Needs Estimator', defaultChecked: true, level: 1, group: 'Project Use Analysis', requiresProjectType: ['Day Care Center', 'School (Private)'] },
  { id: 'site-daycare-details', label: 'Site Day Care Details', defaultChecked: true, level: 1, group: 'Project Use Analysis', requiresProjectType: ['Day Care Center', 'School (Private)'] },
  { id: 'childcare-capacity', label: 'Childcare Capacity', defaultChecked: true, level: 1, group: 'Project Use Analysis', requiresProjectType: ['Day Care Center', 'School (Private)'] },
  { id: 'nearby-business-daycare-centers', label: 'Nearby Day Care Centers', defaultChecked: true, level: 1, group: 'Project Use Analysis', requiresProjectType: ['Day Care Center', 'School (Private)'] },
  { id: 'grocery', label: 'Grocery Access', defaultChecked: true, group: 'Project Use Analysis', requiresProjectType: ['Grocery Store'] },
  { id: 'vehicle-ownership', label: 'Vehicle Ownership / Auto Dependency', defaultChecked: true, group: 'Project Use Analysis', requiresProjectType: ['Auto Service', 'Gas Station', 'EV Charging Station', 'Auto Repair Shop', 'Auto Body Shop'] },
  { id: 'seniors', label: 'Senior Population Analysis', defaultChecked: true, group: 'Project Use Analysis' },
  { id: 'nearby-business', label: 'Nearby Filling Stations', defaultChecked: true, group: 'Project Use Analysis', requiresProjectType: ['Gas Station'] },
  { id: 'ev-registrations', label: 'EV Registration Trends', defaultChecked: true, group: 'Project Use Analysis', requiresProjectType: ['EV Charging Station'] },
  { id: 'nearby-business-ev', label: 'Nearby EV Charging Stations', defaultChecked: true, level: 1, group: 'Project Use Analysis', requiresProjectType: ['EV Charging Station'] },
  { id: 'nearby-business-hotels', label: 'Nearby Hotels', defaultChecked: true, group: 'Project Use Analysis', requiresProjectType: ['Hotel', 'Hotel / Motel'] },
  { id: 'nearby-business-restaurants', label: 'Nearby Restaurants', defaultChecked: true, group: 'Project Use Analysis', requiresProjectType: ['Restaurant (No Liquor)', 'Restaurant (With Liquor)'] },
  { id: 'nearby-business-coffee', label: 'Nearby Coffee Shops', defaultChecked: true, group: 'Project Use Analysis', requiresProjectType: ['Coffee Shop / Cafe'] },
  { id: 'nearby-business-bars', label: 'Nearby Bars & Lounges', defaultChecked: true, group: 'Project Use Analysis', requiresProjectType: ['Bar / Tavern'] },
  { id: 'cannabis', label: 'Cannabis Dispensaries', defaultChecked: true, group: 'Project Use Analysis', requiresProjectType: ['Cannabis Dispensary', 'Cannabis Infuser', 'Cannabis Craft Grower', 'Cannabis Transporter'] },

  // Location-Based Incentives
  { id: 'location-incentives', label: 'Location-Based Incentives', defaultChecked: true, group: 'Location-Based Incentives' },
  { id: 'tod', label: 'Transit-Oriented Development (TOD)', defaultChecked: true, level: 1, group: 'Location-Based Incentives' },
  { id: 'sbif', label: 'SBIF Eligibility', defaultChecked: true, level: 1, group: 'Location-Based Incentives' },
  { id: 'nmtc', label: 'NMTC Eligibility', defaultChecked: true, level: 1, group: 'Location-Based Incentives' },
  { id: 'mmrp', label: 'MMRP Zone', defaultChecked: true, level: 1, group: 'Location-Based Incentives' },
  { id: 'nof', label: 'Neighborhood Opportunity Fund (NOF)', defaultChecked: true, level: 1, group: 'Location-Based Incentives' },
  { id: 'invest-sw', label: 'Invest South/West', defaultChecked: true, level: 1, group: 'Location-Based Incentives' },
  { id: 'hubzone', label: 'SBA HUBZone', defaultChecked: true, level: 1, group: 'Location-Based Incentives' },
  { id: 'qct', label: 'LIHTC Qualified Census Tract (QCT)', defaultChecked: true, level: 1, group: 'Location-Based Incentives' },
  { id: 'cha-opportunity', label: 'CHA Opportunity Area', defaultChecked: true, level: 1, group: 'Location-Based Incentives' },
  { id: 'class6b', label: 'Class 6(b) Industrial Tax Incentive', defaultChecked: true, level: 1, group: 'Location-Based Incentives' },
  { id: 'class7', label: 'Class 7(a)/(b) Commercial Tax Incentive', defaultChecked: true, level: 1, group: 'Location-Based Incentives' },
  { id: 'cdg', label: 'Community Development Grant (CDG)', defaultChecked: true, level: 1, group: 'Location-Based Incentives' },
  { id: 'adu', label: 'ADU Zone Eligibility', defaultChecked: true, level: 1, group: 'Location-Based Incentives' },

  // Property Details
  { id: 'permits', label: 'Permits & Violations', defaultChecked: true, group: 'Permits & Violations' },
  { id: 'professional-record', label: 'Professional Record', defaultChecked: true, group: 'Professional Record' },
  { id: 'ownership', label: 'Ownership & Title', defaultChecked: true, group: 'Ownership & Title' },
  { id: 'business-licenses', label: REPORT_SECTION_TITLES.businessLicenses, defaultChecked: true, group: 'Ownership & Title' },
  { id: 'mortgage-lending', label: 'Mortgage & Lending Market', defaultChecked: true, group: 'Mortgage & Lending' },
  { id: 'hmda-stats', label: 'Residential Mortgage Market (HMDA)', defaultChecked: true, level: 1, group: 'Mortgage & Lending' },
  { id: 'transaction-trends', label: 'Area Transaction Trends', defaultChecked: true, level: 1, group: 'Mortgage & Lending' },
  { id: 'comparable-sales', label: 'Recently Sold Comps', defaultChecked: true, level: 1, group: 'Mortgage & Lending' },
  { id: 'sba-loans', label: 'Commercial Lending (SBA)', defaultChecked: true, level: 1, group: 'Mortgage & Lending' },

  // Development Potential
  { id: 'development-potential', label: 'Development Potential & Rental Market', defaultChecked: true, group: 'Development Potential & Rental Market' },
  { id: 'airbnb-market', label: 'Short-Term Rental Market (Airbnb)', defaultChecked: true, level: 1, group: 'Development Potential & Rental Market' },
  { id: 'rentcast-market', label: 'Long-Term Rental Market (RentCast)', defaultChecked: true, level: 1, group: 'Development Potential & Rental Market' },

  // Proximity & Neighborhood
  { id: 'crime', label: 'Safety & Crime', defaultChecked: true, group: 'Safety & Crime' },
  { id: 'new-business-licenses', label: REPORT_SECTION_TITLES.newBusinessLicenses, defaultChecked: true, group: 'Safety & Crime' },
  { id: 'new-construction', label: 'New Construction', defaultChecked: true, group: 'Proximity & Neighborhood' },
  { id: 'proximity-details', label: 'Proximity & Neighborhood Intelligence', defaultChecked: true, group: 'Proximity & Neighborhood' },
  { id: 'schools', label: 'Nearby CPS Schools', defaultChecked: true, level: 1, group: 'Proximity & Neighborhood' },
  { id: 'upcoming-developments', label: 'Upcoming Real Estate Developments', defaultChecked: true, level: 1, group: 'Proximity & Neighborhood' },

  // Transit & Transportation
  { id: 'transit', label: 'Transit Access & Ridership', defaultChecked: true, group: 'Transit & Transportation' },

  // People & Demographics
  { id: 'languages', label: 'Languages Spoken', defaultChecked: true, group: 'People & Demographics' },
  { id: 'demographics', label: 'Demographic Trends', defaultChecked: true, group: 'People & Demographics' },
  { id: 'political', label: 'Political Profile', defaultChecked: true, group: 'People & Demographics' },

  // Neighborhood News & Intelligence
  { id: 'address-news', label: 'Site-Specific Coverage', defaultChecked: true, group: 'Neighborhood News & Intelligence' },
  { id: 'neighborhood-news', label: 'Neighborhood News', defaultChecked: true, group: 'Neighborhood News & Intelligence' },
  { id: 'corridor-news', label: 'Corridor Intelligence', defaultChecked: true, group: 'Neighborhood News & Intelligence' },
];

interface SectionStates {
  addressNews: boolean;
  neighborhoodNews: boolean;
  corridorNews: boolean;
  locationIncentives: boolean;
  propertyDetails: boolean;
  developmentPotential: boolean;
  farAnalysis: boolean;
  fmrSubsection: boolean;
  vacantBuildings: boolean;
  proximityDetails: boolean;
  transitAccess: boolean;
  dob: boolean;
  recentLicenses: boolean;
  landmark: boolean;
  parcel: boolean;
  crime: boolean;
  proximity: boolean;
  entertainment: boolean;
  michelinSub: boolean;
  jbaSub: boolean;
  muralsSub: boolean;
  artGalleriesSub: boolean;
  landmarksDesignatedSub: boolean;
  tod: boolean;
  sbif: boolean;
  nmtc: boolean;
  mmrp: boolean;
  enterpriseZone: boolean;
  nof: boolean;
  investSw: boolean;
  adu: boolean;
  ctaRail: boolean;
  ctaRidership: boolean;
  metra: boolean;
  ctaBus: boolean;
  ctaBusRidership: boolean;
  metraRidership: boolean;
  hmdaStats: boolean;
  transactionTrends: boolean;
  hmdaBuyer: boolean;
  sbaLoans: boolean;
  recentlySoldComps: boolean;
  schools: boolean;
  airbnb: boolean;
  rentcast: boolean;
  loopnetSection: boolean;
  googlePlacesSection: boolean;
  googlePlacesDaycareSection: boolean;
  businessLicenseHistory: boolean;
  zoningHistory: boolean;
}

// Official CHRS designation colors — NOT brand colors; do not change to indigo.
function getChrsColor(colorTag: string | null | undefined): string {
  switch (colorTag) {
    case 'Red': return '#d13b26';    // --ref-red / --bad  "logo red"
    case 'Orange': return '#ff6b35'; // --color-orange
    case 'Yellow': return '#f3b31f'; // --ref-yellow / --caution  "logo gold"
    case 'Green': return '#2fb457';  // --ref-green, raised for brightness
    default: return '#8b8a84';
  }
}

function HistoricStatusPanel({
  landmarkData,
  facts,
  run,
  propertyTaxData,
  pinLookupData,
  landmarkTaggedAddresses,
}: {
  landmarkData: any;
  facts: any;
  run: any;
  propertyTaxData: any;
  pinLookupData: any;
  landmarkTaggedAddresses: string[];
}) {
  const colorTag = landmarkData.colorTag as string | null | undefined;
  const tagClass = colorTag?.toLowerCase() || '';
  const isHoldRating = colorTag === 'Red' || colorTag === 'Orange';
  const sigDesc = colorTag === 'Red'
    ? 'nationally significant'
    : colorTag === 'Orange'
    ? 'significant within the surrounding community'
    : colorTag === 'Yellow'
    ? 'pre-1940s, extensively altered'
    : colorTag === 'Green'
    ? 'pre-1940s, slightly altered'
    : 'recorded historic resource';
  const searchNum = (facts?.formattedAddress ?? run?.address ?? '').match(/^\d+/)?.[0];
  const landmarkNum = landmarkData.address?.match(/^\d+/)?.[0];
  const isNearbyMatch = !!(searchNum && landmarkNum && searchNum !== landmarkNum);
  const isDesignated = !!landmarkData.isOfficialLandmark || !!landmarkData.isLandmarkDistrict;
  const countyYear = propertyTaxData?.yearBuilt ?? pinLookupData?.characteristicsData?.yearBuilt ?? null;
  const taggedCount = landmarkTaggedAddresses.length || (landmarkData.address ? 1 : 0);
  const districtLabel = landmarkData.landmarkDistrictName
    ? `${landmarkData.landmarkDistrictName}${landmarkData.landmarkDistrictId ? ` · ID ${landmarkData.landmarkDistrictId}` : ''}`
    : null;
  const tiers = [
    ['Red', 'red', 'National Register calibre'],
    ['Orange', 'orange', 'Significant within the community'],
    ['Yellow', 'yellow', 'Pre-1940, extensively altered'],
    ['Green', 'green', 'Pre-1940, slightly altered'],
  ];

  return (
    <div className="seccard space-y-3" data-testid="landmark-section-body">
      {(landmarkData.foundOnCoParcel || isNearbyMatch) && (
        <div className="kyp-caveat" data-testid="landmark-match-caveat">
          <b>This record may describe another building.</b>{' '}
          {landmarkData.foundOnCoParcel
            ? <>The survey match was found on co-parcel <b>{landmarkData.foundOnCoParcel}</b>, not the primary address.</>
            : <>The survey address <b>{landmarkData.address || 'listed address'}</b> is adjacent to <b>{searchNum}</b>; confirm the rating belongs to this building.</>}
        </div>
      )}

      <div className={`kyp-blocks hero ${isHoldRating ? '' : 'two'}`} data-testid="landmark-hero-facts">
        <div className={`kyp-block ${colorTag === 'Red' ? 'ind-deep' : 'ind'}`}>
          <div>
            <div className={`bv ${tagClass ? `chrs-${tagClass}` : ''}`}>{colorTag || 'Historic resource'}</div>
            <div className="bl">Survey rating{colorTag ? ` — ${colorTag === 'Red' ? '1st' : colorTag === 'Orange' ? '2nd' : colorTag === 'Yellow' ? '3rd' : '4th'} of 4 tiers` : ''}</div>
          </div>
          <div className="bbreak"><div className="br"><b>Means</b><span>{sigDesc}</span></div></div>
        </div>
        {isHoldRating && (
          <div className={`kyp-block ${colorTag === 'Red' ? 'ind-deep' : 'ind'}`}>
            <div><div className="bv">90 days</div><div className="bl">Demolition permit held — automatic on this rating</div></div>
            <div className="bbreak"><div className="br"><b>Rule</b><span>Municipal Code §14A-4-407.6</span></div></div>
          </div>
        )}
        <div className={`kyp-block ${colorTag === 'Red' ? 'ind-deep' : 'ind'}`}>
          <div>
            <div className="bv">{landmarkData.decade ? `${landmarkData.decade}s` : countyYear || '—'}</div>
            <div className="bl">Era recorded · {taggedCount} tagged parcel{taggedCount === 1 ? '' : 's'} on site</div>
            {landmarkData.decade && countyYear && <div className="bd">County record: {countyYear}</div>}
          </div>
          <div className="bbreak"><div className="br"><b>{landmarkData.landmarkName ? 'Name' : districtLabel ? 'District' : 'Survey only'}</b><span>{landmarkData.landmarkName || districtLabel || 'not a designated landmark'}</span></div></div>
        </div>
      </div>

      {colorTag && (
        <div className="kyp-chrstier" data-testid="landmark-tier-legend">
          {tiers.map(([label, cls, meaning]) => (
            <div className={`tr ${colorTag === label ? 'on' : ''}`} key={label}>
              <div className="th"><span className={`kyp-chrsw ${cls}`} style={{ margin: 0 }} />{label}{colorTag === label && <span className="me">· this property</span>}</div>
              <div className="tb">{meaning}</div>
            </div>
          ))}
        </div>
      )}

      <div className="kyp-says lg" data-testid="landmark-consequences">
        <div className="sc">
          <div className="sh">What the rating triggers</div>
          <ul>
            {isHoldRating && <li><b>A 90-day hold on any demolition permit.</b> Automatic for {colorTag}-coded buildings under Municipal Code §14A-4-407.6; it is not discretionary and is not a fee.</li>}
            {isDesignated ? (
              <li><b>Review of exterior alterations.</b> Designated status can impose preservation requirements; confirm the applicable ordinance and contributing-building status.</li>
            ) : (
              <li><b>Nothing else is binding from the survey rating alone.</b> A CHRS catalogue entry does not itself restrict ordinary exterior alterations.</li>
            )}
          </ul>
        </div>
        <div className="sc">
          <div className="sh">What it does not unlock</div>
          <ul>
            <li><b>Class L</b> — requires municipal landmark designation.<span className={`req ${isDesignated ? 'met' : ''}`}>{isDesignated ? `Municipal designation: ${landmarkData.officialLandmarkName || districtLabel || 'recorded designation'}` : 'Survey rating is a catalogue entry, not a designation'}</span></li>
            <li><b>Federal Historic 20%</b> — requires National Register listing and an income-producing use.<span className="req">A survey or municipal record alone does not meet either requirement</span></li>
            <li><b>Illinois Historic 25%</b> — requires National Register listing.<span className="req">See 07 · Location Incentives for this property’s verdict</span></li>
            {landmarkData.isLandmarkDistrict && !landmarkData.isOfficialLandmark && <li><b>Contributing-building status</b> — the district does not prove this building contributes.<span className="req">Confirm the district’s contributing inventory before underwriting credits</span></li>}
          </ul>
        </div>
      </div>

      <div className="kyp-caveat"><b>A survey rating is not a designation.</b> The Chicago Historic Resources Survey catalogues buildings citywide. Its colour code is a significance signal; municipal landmark designation or National Register listing is a separate act.</div>
      <div className="kyp-src">
        Source: <a href="https://www.chicago.gov/city/en/depts/dcd/provdrs/hist.html" target="_blank" rel="noopener noreferrer">Chicago Landmarks &amp; Historic Resources Survey</a>
        {' · '}official landmarks dataset (uct4-hrvh){landmarkData.address ? ` · matched to ${landmarkData.address}` : ''}{districtLabel ? ` · ${districtLabel}` : ' · not in a landmark district'}
      </div>
    </div>
  );
}

const DEFAULT_SECTION_STATES: SectionStates = {
  addressNews: false, neighborhoodNews: false, corridorNews: false,
  locationIncentives: false, propertyDetails: false, developmentPotential: false,
  farAnalysis: true, fmrSubsection: true, vacantBuildings: false,
  proximityDetails: false, transitAccess: false,
  dob: false, recentLicenses: false, landmark: false,
  parcel: false, crime: false, proximity: false, entertainment: false,
  michelinSub: false, jbaSub: false, muralsSub: false, artGalleriesSub: false,
  landmarksDesignatedSub: false, tod: false, sbif: false, nmtc: false,
  mmrp: false, enterpriseZone: false, nof: false, investSw: false, hubzone: false, qct: false, chaOpportunity: false, class6b: false, class7: false, cdg: false, adu: false, ctaRail: false, ctaRidership: false, metra: false,
  ctaBus: false, ctaBusRidership: false, metraRidership: false,
  hmdaStats: false, transactionTrends: false, hmdaBuyer: false, sbaLoans: false, zoningHistory: false,
  recentlySoldComps: false, schools: false, airbnb: false, rentcast: true,
  loopnetSection: false,
  googlePlacesSection: false,
  googlePlacesDaycareSection: false,
  businessLicenseHistory: false,
};

const _DRILL = {
  restaurant:   { prompt: "What type of cuisine or concept?",  example: "e.g. Indian restaurant, Mexican restaurant, Italian bistro" },
  bar:          { prompt: "What type of bar?",                 example: "e.g. cocktail bar, sports bar, dive bar, wine bar" },
  fastFood:     { prompt: "What food concept?",               example: "e.g. taco shop, pizza counter, wing spot, burger joint" },
  coffee:       { prompt: "Any specific concept?",            example: "e.g. specialty coffee shop, bakery cafe, boba tea shop" },
  bakery:       { prompt: "What type of bakery?",             example: "e.g. Mexican bakery, artisan bread, donut shop" },
  grocery:      { prompt: "What type of grocery?",            example: "e.g. Mexican grocery, Asian grocery, natural foods, halal market" },
  daycare:      { prompt: "Any additional detail?",           example: "e.g. bilingual daycare, infant care center" },
  hotel:        { prompt: "What type of hotel?",              example: "e.g. boutique hotel, extended stay, budget motel" },
  medical:      { prompt: "What specialty?",                  example: "e.g. dental office, urgent care, mental health clinic, dermatology" },
  gym:          { prompt: "What type of facility?",           example: "e.g. CrossFit gym, boxing gym, yoga studio, martial arts" },
  retail:       { prompt: "What type of retail?",             example: "e.g. clothing store, sneaker shop, gift shop, beauty supply" },
  cannabis:     { prompt: "Any additional detail?",           example: "e.g. recreational dispensary, medical dispensary" },
  eventSpace:   { prompt: "Any specific concept?",            example: "e.g. wedding venue, corporate event space, quinceañera hall" },
  autoRepair:   { prompt: "What type of shop?",               example: "e.g. tire shop, collision repair, oil change, EV repair" },
  laundromat:   { prompt: "Laundromat or dry cleaner?",       example: "e.g. coin laundromat, dry cleaner" },
  nailSpa:      { prompt: "Nail salon or day spa?",           example: "e.g. nail salon, massage spa, waxing studio, med spa" },
  hairSalon:    { prompt: "Salon or barbershop?",             example: "e.g. barbershop, hair salon, braiding salon, locs & natural hair" },
  urgentCare:   { prompt: "What type of clinic?",             example: "e.g. urgent care, walk-in clinic, occupational health" },
  pharmacy:     { prompt: "Any additional detail?",           example: "e.g. independent pharmacy, compounding pharmacy" },
  nightclub:    { prompt: "What type of venue?",              example: "e.g. nightclub, comedy club, music venue, jazz club" },
};

const DRILLABLE_TYPES: Record<string, { prompt: string; example: string }> = {
  // Funnel-style names
  "Restaurant / Bar":                  _DRILL.restaurant,
  "Bar / Tavern":                      _DRILL.bar,
  "Fast Food / Quick Service":         _DRILL.fastFood,
  "Coffee Shop / Cafe":                _DRILL.coffee,
  "Bakery":                            _DRILL.bakery,
  "Grocery Store":                     _DRILL.grocery,
  "Daycare / Child Care Center":       _DRILL.daycare,
  "Hotel / Motel":                     _DRILL.hotel,
  "Medical / Dental Office":           _DRILL.medical,
  "Gym / Fitness Center":              _DRILL.gym,
  "Retail Store (general)":            _DRILL.retail,
  "Cannabis Dispensary":               _DRILL.cannabis,
  "Event Space / Banquet Hall":        _DRILL.eventSpace,
  "Auto Repair / Body Shop":           _DRILL.autoRepair,
  "Laundromat / Dry Cleaner":          _DRILL.laundromat,
  "Nail Salon / Spa":                  _DRILL.nailSpa,
  "Hair Salon / Barbershop":           _DRILL.hairSalon,
  "Urgent Care Clinic":                _DRILL.urgentCare,
  "Pharmacy / Drug Store":             _DRILL.pharmacy,
  "Nightclub / Entertainment Venue":   _DRILL.nightclub,
  // Zoning/combobox-style names (Chicago business use system)
  "Restaurant (No Liquor)":            _DRILL.restaurant,
  "Restaurant (With Liquor)":          _DRILL.restaurant,
  "Tavern":                            _DRILL.bar,
  "Cocktail Lounge":                   _DRILL.bar,
  "Entertainment, Nightclub":          _DRILL.nightclub,
  "Cabaret":                           _DRILL.nightclub,
  "Coffee Shop":                       _DRILL.coffee,
  "Bakery, Retail":                    _DRILL.bakery,
  "Food Store":                        _DRILL.grocery,
  "Grocery Store, Large":              _DRILL.grocery,
  "Day Care Center":                   _DRILL.daycare,
  "Day Care Home":                     _DRILL.daycare,
  "Hotel":                             _DRILL.hotel,
  "Motel":                             _DRILL.hotel,
  "Medical or Dental Office":          _DRILL.medical,
  "Medical Office":                    _DRILL.medical,
  "Dental Office":                     _DRILL.medical,
  "Physical Culture Establishment":    _DRILL.gym,
  "Health Club":                       _DRILL.gym,
  "Retail Goods Establishment":        _DRILL.retail,
  "Retail Services Establishment":     _DRILL.retail,
  "Cannabis Dispensing Organization":  _DRILL.cannabis,
  "Cannabis Infuser Organization":     _DRILL.cannabis,
  "Auto Repair Shop":                  _DRILL.autoRepair,
  "Auto Body Shop":                    _DRILL.autoRepair,
  "Laundry, Self-Service":             _DRILL.laundromat,
  "Dry Cleaning or Laundry Establishment": _DRILL.laundromat,
  "Personal Service Establishment":    _DRILL.nailSpa,
  "Barber, Beauty Shop":               _DRILL.hairSalon,
  "Urgent Care Facility":              _DRILL.urgentCare,
  "Pharmacy":                          _DRILL.pharmacy,
  "Drug Store":                        _DRILL.pharmacy,
};

// Module-level memoized component — defined OUTSIDE RunDetail so React.memo
// is never bypassed by parent re-renders.  All props are primitives so shallow
// comparison is exact.  Changing project use (or any other RunDetail state)
// cannot cause this component to re-render or unmount Mapbox.
// Use-aware placeholder for the "Get specific — your concept" field
function conceptPlaceholder(projectType: string | null): string {
  const t = (projectType || '').toLowerCase();
  if (!t) return 'name your specific concept…';
  if (/coffee|cafe|café|bakery|boba|tea/.test(t)) return 'specialty coffee · boba · bakery café…';
  if (/restaurant|fast food|tavern|bar|cocktail|nightclub|cabaret|banquet|food/.test(t)) return 'Thai · Neapolitan pizza · taquería · steakhouse…';
  if (/day care|daycare|child|school/.test(t)) return 'bilingual · Montessori · infant/toddler…';
  if (/cannabis|dispensary/.test(t)) return 'recreational · medical…';
  if (/retail|store|shop|grocery|boutique|pharmacy/.test(t)) return 'boutique apparel · hardware · grocery…';
  return 'name your specific concept…';
}

// Use-specific license "verify" chip for the by-right verdict
function useLicenseChip(projectType: string | null): string | null {
  const t = (projectType || '').toLowerCase();
  if (/restaurant|fast food|bakery|coffee|cafe|café|food|grocery/.test(t)) return 'Retail food license · verify build-out';
  if (/tavern|bar|cocktail|nightclub|cabaret|liquor/.test(t)) return 'Liquor license · verify moratoriums';
  if (/day care|daycare|child/.test(t)) return 'DCFS license · verify facility standards';
  if (/cannabis|dispensary/.test(t)) return 'State cannabis license · verify buffers';
  if (/medical|dental|clinic|urgent care|pharmacy/.test(t)) return 'Professional/health licensing · verify';
  if (/salon|barber|spa|nail/.test(t)) return 'State cosmetology licensing · verify';
  if (/hotel|motel/.test(t)) return 'Hotel license · verify';
  return 'Verify use-specific licensing';
}

interface MapCardProps {
  lat: number; lon: number; zipCode: string; communityArea: string;
  ward: string | null; address: string; neighborhood?: string | null; tractGeoid?: string | null;
}
const MapCard = memo(function MapCard({ lat, lon, zipCode, communityArea, ward, address, neighborhood, tractGeoid }: MapCardProps) {
  return (
    <motion.div id="print-section-map" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.12 }}>
      <Card className="border border-border">
        <CardHeader className="pb-2">
          <div className="flex items-center gap-3 flex-wrap">
            <CardTitle className="chead flex items-center gap-2">
              Location Map
            </CardTitle>
            <div className="lmap-views">
              <a
                href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lon}`}
                target="_blank" rel="noopener noreferrer"
                className="lmap-vbtn"
                data-testid="link-street-view"
              >
                <Eye /> Street View
              </a>
              <a
                href={`https://www.google.com/maps/@${lat},${lon},200m/data=!3m1!1e3`}
                target="_blank" rel="noopener noreferrer"
                className="lmap-vbtn"
                data-testid="link-google-earth"
              >
                <Globe /> Google Earth
              </a>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="screen-only">
            <PropertyMap lat={lat} lon={lon} zipCode={zipCode} communityArea={communityArea} ward={ward} address={address} neighborhood={neighborhood} tractGeoid={tractGeoid} />
          </div>
          <div className="print-only hidden border border-border p-4 text-sm text-muted-foreground space-y-1">
            <p className="font-semibold text-foreground">Interactive map available in the live report</p>
            <p>{address}</p>
            <p>Coordinates: {lat.toFixed(6)}, {lon.toFixed(6)}</p>
            {zipCode && <p>ZIP: {zipCode} &nbsp;|&nbsp; Community Area: {communityArea} &nbsp;|&nbsp; Ward {ward}</p>}
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
});

const DEMOGRAPHIC_FAVORABILITY: Record<string, 'up' | 'down'> = {
  'median household income': 'up', 'per capita income': 'up', 'median home value': 'up',
  '% below poverty': 'down', '% unemployed': 'down', '% without hs diploma': 'down', '% housing vacancy': 'down',
};
const demographicChangeClass = (label: string, up: boolean | null) => {
  if (up === null) return 'demo-neutral';
  const key = label.toLowerCase();
  const direction = Object.entries(DEMOGRAPHIC_FAVORABILITY).find(([name]) => key.includes(name))?.[1];
  return direction ? (up === (direction === 'up') ? 'demo-good' : 'demo-bad') : 'demo-neutral';
};

// ===== Step 4d — News archive primitives (hybrid) =====
// Bundle publisher-owned compact marks, not wide mastheads shrunk into square tiles.
// Asset provenance is recorded in client/public/logos/SOURCES.md.
const SOURCE_LOGOS: Record<string, string> = {
  'blockclubchicago.org': '/logos/block-club-icon.png',
  'chicagobusiness.com':  '/logos/crains-icon.png',
  'therealdeal.com':      '/logos/trd-icon.png',
  'chicagoyimby.com':     '/logos/yimby-icon.png',
  'chicagotribune.com':   '/logos/tribune-icon.png',
  'suntimes.com':         '/logos/sun-times-icon.png',
  'chicago.eater.com':    '/logos/eater.svg',
  'chicagoreader.com':    '/logos/chicago-reader-icon.png',
  'chicago.urbanize.city': '/logos/urbanize.svg',
  'wbez.org':             '/logos/wbez-icon.png',
  'chicagomag.com':       '/logos/chicago-magazine.svg',
  'timeout.com':          '/logos/time-out.svg',
  'theinfatuation.com':   '/logos/infatuation-icon.png',
  'bisnow.com':           '/logos/bisnow-icon.png',
  'archpaper.com':        '/logos/archpaper-icon.png',
};
// deterministic colored-plate tone for the fallback, by source name
const PLATE_TONES = ['s-indigo', 's-green', 's-slate'];
const domainOf = (url?: string) => { try { return new URL(url!).hostname.replace(/^www\./, ''); } catch { return ''; } };
// Google News articles link through news.google.com — map the parsed publisher NAME to its real
// domain so the logo shows the publisher, never Google. Unknown aggregator sources fall to the plate.
const SOURCE_DOMAINS: Record<string, string> = {
  'block club chicago': 'blockclubchicago.org',
  "crain's chicago business": 'chicagobusiness.com', 'crain’s chicago business': 'chicagobusiness.com',
  'the real deal': 'therealdeal.com',
  'chicago yimby': 'chicagoyimby.com',
  'chicago tribune': 'chicagotribune.com',
  'chicago sun-times': 'suntimes.com', 'sun-times': 'suntimes.com',
  'eater chicago': 'chicago.eater.com',
  'chicago reader': 'chicagoreader.com',
  'timeout chicago': 'timeout.com', 'time out chicago': 'timeout.com',
  'the infatuation': 'theinfatuation.com',
  'whatnow chicago': 'chicago.whatnow.com',
  'dwell': 'dwell.com',
  'dezeen': 'dezeen.com',
  'wbez': 'wbez.org', 'wbez chicago': 'wbez.org',
  'chicago magazine': 'chicagomag.com',
  'nbc chicago': 'nbcchicago.com',
  'abc7 chicago': 'abc7chicago.com',
  'cbs chicago': 'cbsnews.com', 'cbs news chicago': 'cbsnews.com',
  'fox 32 chicago': 'fox32chicago.com',
  'wgn-tv': 'wgntv.com', 'wgn tv': 'wgntv.com', 'wgn9': 'wgntv.com',
  'chicago agent magazine': 'chicagoagentmagazine.com',
  'urbanize chicago': 'chicago.urbanize.city',
  'curbed chicago': 'chicago.curbed.com',
  'daily herald': 'dailyherald.com',
  'patch': 'patch.com',
  'bisnow': 'bisnow.com',
  "the architect's newspaper": 'archpaper.com',
};
const publisherDomain = (url?: string, source?: string) => {
  const dom = domainOf(url);
  const aggregator = !dom || dom === 'google.com' || dom.endsWith('.google.com');
  if (!aggregator) return dom;
  const key = (source || '').toLowerCase().trim();
  if (SOURCE_DOMAINS[key]) return SOURCE_DOMAINS[key];
  // some feeds report the source as a bare domain ("chicagoyimby.com") — use it directly
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(key) ? key.replace(/^www\./, '') : '';
};
// Only ever link to http(s) destinations (or in-page anchors) — a poisoned news record must not become a javascript: link.
const safeUrl = (url?: string) => {
  if (!url) return undefined;
  if (url.startsWith('#')) return url;
  try { const u = new URL(url); return u.protocol === 'http:' || u.protocol === 'https:' ? url : undefined; } catch { return undefined; }
};
const newsFmtD = formatNewsDate;
const newsStateLabel: Record<string, string> = { consistent: 'consistent', appears_superseded: 'appears superseded', no_update: 'no update on file' };
// record-check verdict dot: consistent = good · appears_superseded = att · no_update = ctx
const newsVClass = (state: string) => state === 'consistent' ? 'good' : state === 'appears_superseded' ? 'att' : 'ctx';
// dev stage → tag: permitted/under_construction/complete = perm · approved = appr · proposed = prop
const newsStatusCls = (stage: string) => stage === 'permitted' || stage === 'under_construction' || stage === 'complete' ? 'perm' : stage === 'approved' ? 'appr' : 'prop';
const newsGoCorridor = (e: React.MouseEvent) => { e.preventDefault(); window.dispatchEvent(new CustomEvent('kyp-reveal-anchor', { detail: 'print-section-corridor-news' })); };

function LogoTile({ url, source, date, lead }: { url?: string; source: string; date?: string; lead?: boolean }) {
  const dom = publisherDomain(url, source);
  const bundled = SOURCE_LOGOS[dom];
  const favicon = dom ? `https://www.google.com/s2/favicons?domain=${dom}&sz=128` : '';
  const [src, setSrc] = useState(bundled || favicon);
  const [failed, setFailed] = useState(!bundled && !favicon);
  if (failed) {                                   // colored source-plate fallback — never blank
    const tone = PLATE_TONES[(source.charCodeAt(0) + source.length) % PLATE_TONES.length];
    return (
      <div className={`kyp-archthumb ${tone}`} style={lead ? { width: 88, height: 88 } : undefined}>
        <div className="tsrc">{source}</div>{date && <div className="tdt">{date}</div>}
      </div>
    );
  }
  return (
    <div className="kyp-archlogo" style={{
      ...(lead ? { width: 88, height: 88 } : {}),
      ...(dom === 'timeout.com' && bundled ? { backgroundColor: '#171717' } : {}),
    }}>
      <img src={src} alt={source}
        onError={() => { if (src !== favicon && favicon) setSrc(favicon); else setFailed(true); }} />
    </div>
  );
}

// Site-Specific Coverage row (parcel/adjacent, with record-check)
function NewsSiteCard({ m, g, idx, lead }: { m: any; g: any; idx: number; lead?: boolean }) {
  return (
    <div className={`kyp-archrow${lead ? ' lead' : ''}`} data-testid={`news-card-${m.tier}-${idx}`}>
      <LogoTile url={m.url} source={m.source} date={newsFmtD(m.date)} lead={lead} />
      <div className="kyp-archbody">
        <div className="kyp-archkick">
          {m.corridor && <span className="kyp-corridor">{m.corridor.name}</span>}
          <span className="kyp-archdate">{newsFmtD(m.date)}</span>
          <span className={`kyp-archtag ${m.tier === 'parcel' ? '' : 'adj'}`}>{m.tier === 'parcel' ? 'This parcel' : `Adjacent · ${m.matched_address}`}</span>
          {m.age_flag && <span className="kyp-archage">{m.age_flag}</span>}
          {g?.verification && <span className={`kyp-archstatus ${newsVClass(g.verification.state)}`}><span className="d" />{newsStateLabel[g.verification.state] || g.verification.state}</span>}
        </div>
        {safeUrl(m.url) ? <a className="kyp-archtitle" href={safeUrl(m.url)} target="_blank" rel="noopener noreferrer">{m.title}</a> : <span className="kyp-archtitle">{m.title}</span>}
        {g?.takeaway && <div className="kyp-archsum">{g.takeaway}</div>}
        {g?.attribution && <div className="kyp-archattr">{g.attribution}</div>}
        <div className="kyp-archfoot">
          {g?.verification && <span className="kyp-archrec">{g.verification.text} {safeUrl(g.verification.source_anchor) && <a href={safeUrl(g.verification.source_anchor)}>View records</a>}</span>}
          {safeUrl(m.url) && <a className="kyp-archread" href={safeUrl(m.url)} target="_blank" rel="noopener noreferrer">Read at {m.source} ↗</a>}
        </div>
      </div>
    </div>
  );
}

// Neighborhood culture row (light)
function NewsArchCard({ a, testid }: { a: any; testid?: string }) {
  const source = a.source || 'Local news';
  const date = newsFmtD(a.date || a.published);
  return (
    <div className="kyp-archrow" data-testid={testid}>
      <LogoTile url={a.url} source={source} date={date} />
      <div className="kyp-archbody">
        <div className="kyp-archkick">
          {a.corridor && <span className="kyp-corridor">{a.corridor.name}</span>}
          <span className="kyp-archdate">{date}</span>
        </div>
        {safeUrl(a.url) ? <a className="kyp-archtitle" href={safeUrl(a.url)} target="_blank" rel="noopener noreferrer">{a.title}</a> : <span className="kyp-archtitle">{a.title}</span>}
        {a.summary && <div className="kyp-archsum">{a.summary}</div>}
        <div className="kyp-archfoot">{safeUrl(a.url) && <a className="kyp-archread" href={safeUrl(a.url)} target="_blank" rel="noopener noreferrer">Read at {source} ↗</a>}</div>
      </div>
    </div>
  );
}

// Neighborhood development row (stage tag + corridor cross-ref)
function NewsDevCard({ p, testid }: { p: any; testid?: string }) {
  return (
    <div className="kyp-archrow" data-testid={testid}>
      <LogoTile url={p.url} source={p.source} date={newsFmtD(p.date)} />
      <div className="kyp-archbody">
        <div className="kyp-archkick">{p.corridor && <span className="kyp-corridor">{p.corridor.name}</span>}<span className="kyp-archdate">{newsFmtD(p.date)}</span><span className={`kyp-stage ${newsStatusCls(p.stage)}`}>{p.stageLabel}</span></div>
        {safeUrl(p.url) ? <a className="kyp-archtitle" href={safeUrl(p.url)} target="_blank" rel="noopener noreferrer">{p.title}</a> : <span className="kyp-archtitle">{p.title}</span>}
        {p.oneLine && <div className="kyp-archsum">{p.oneLine}</div>}
        <div className="kyp-archfoot">
          {p.inPermitData && <a className="kyp-across" href="#print-section-corridor-news" onClick={newsGoCorridor}><svg viewBox="0 0 24 24" strokeWidth="2.2"><path d="M20 6 9 17l-5-5" /></svg>Same project in Corridor permit data — counted once</a>}
          {!p.matchable && <span className="kyp-across" style={{ borderStyle: 'dashed', cursor: 'default', color: 'var(--kyp-muted)' }}>location not specified — not matched</span>}
          {safeUrl(p.url) && <a className="kyp-archread" href={safeUrl(p.url)} target="_blank" rel="noopener noreferrer">Read at {p.source} ↗</a>}
        </div>
      </div>
    </div>
  );
}

function HMDAResidentialFooter({ scope, communityArea, tractGeoid }: { scope: 'community' | 'tract'; communityArea?: string | null; tractGeoid?: string | null }) {
  const sectionNumber = useContext(SectionNumberContext);
  const base = sectionNumber == null ? null : String(sectionNumber).padStart(2, '0');
  const selectedArea = scope === 'tract' ? `Census Tract ${tractGeoid || 'selected'}` : `Community Area ${communityArea || 'selected'}`;
  return <div className="kyp-src">{base ? `${base}.1–${base}.4` : 'Residential mortgage subsections'} describe {selectedArea}, not this address. Source: FFIEC HMDA loan-level disclosure, 2023–2025. Rate column is each lender's average on closed first-lien loans; reported rates are historical, not a current quote.</div>;
}

function parseTransactionCount(value: unknown): number | null {
  if (value == null || (typeof value === 'string' && value.trim() === '')) return null;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const count = Number(value);
  return Number.isFinite(count) && count >= 0 ? count : null;
}

/** Names the official map an answer came from and when it was checked. */
function officialSource(area?: { source: string; checkedAt: string } | null): string {
  return area ? `${area.source}, checked ${new Date(area.checkedAt).toLocaleDateString()}` : "Official map not reached";
}

export default function RunDetail() {
  const [match, params] = useRoute("/run/:id");
  const [reportMatch, reportParams] = useRoute("/report/:id");
  const isStandaloneReport = reportMatch;
  const shareKey = reportMatch ? reportParams?.id ?? null : null;
  const id = match && params?.id
    ? parseInt(params.id)
    : reportMatch && reportParams?.id
      ? parseInt(reportParams.id)
      : null;

  // Before any section asks for data, so every answer is saved with this report.
  useLayoutEffect(() => {
    setReportScope(isStandaloneReport ? null : id);
    return () => setReportScope(null);
  }, [id, isStandaloneReport]);

  const [selectedProjectType, setSelectedProjectType] = useState<string | null>(null);
  const [drillDownOpen, setDrillDownOpen] = useState(false);
  const [drillDownText, setDrillDownText] = useState("");
  // Gates the Google Places search — only fires after explicit Save/Skip, resets on type change
  const [placesConfirmed, setPlacesConfirmed] = useState(false);
  const [confirmedFreeform, setConfirmedFreeform] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [propertyPin, setPropertyPin] = useState<string>("");
  const [pinSubmission, setPinSubmission] = useState<{ runKey: string; pin: string | null } | null>(null);
  const [pinManuallyEdited, setPinManuallyEdited] = useState(false);
  const [printDialogOpen, setPrintDialogOpen] = useState(false);
  const [mobileFactsCollapsed, setMobileFactsCollapsed] = useState(false);
  const reportLastScrollTopRef = useRef(0);
  const handleReportScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const st = e.currentTarget.scrollTop;
    const last = reportLastScrollTopRef.current;
    reportLastScrollTopRef.current = st;
    if (typeof window !== 'undefined' && window.innerWidth >= 768) return;
    if (st < 16) {
      setMobileFactsCollapsed(false);
    } else if (st > last + 4 && st > 60) {
      setMobileFactsCollapsed(true);
    }
  };
  const [sectionSearchOpen, setSectionSearchOpen] = useState(false);
  const [sectionSearchQuery, setSectionSearchQuery] = useState('');
  const [areaViewMode, setAreaViewMode] = useState<'zip' | 'community'>('zip');
  const [demoViewMode, setDemoViewMode] = useState<'zip' | 'tract'>('zip');
  const [ecShowAll, setEcShowAll] = useState<Record<string, boolean>>({});
  const [newConstructionViewMode, setNewConstructionViewMode] = useState<'community' | 'zip' | 'nearby'>('community');
  const [nearbyPermitFilter, setNearbyPermitFilter] = useState<'singleFamily' | 'multifamily' | 'commercial' | null>(null);
  const [languagesViewMode, setLanguagesViewMode] = useState<'zip' | 'community'>('zip');
  const [licenseFilter, setLicenseFilter] = useState<string | null>(null);
  const [showAllBiz, setShowAllBiz] = useState(false);
  const [listingHighlightsExpanded, setListingHighlightsExpanded] = useState(false);

  const sectionCacheRef = useRef<Record<number, SectionStates>>({});
  const prevIdRef = useRef<number | null>(null);

  const [sectionStates, setSectionStates] = useState<SectionStates>({ ...DEFAULT_SECTION_STATES });
  const [allSectionsExpanded, setAllSectionsExpanded] = useState(false);

  // Locally-managed collapsibles (not part of SectionStates) that must also open for print/expand-all
  const [naIncOpen, setNaIncOpen] = useState(false);
  const [likelyIncOpen, setLikelyIncOpen] = useState(true);
  const [confirmIncOpen, setConfirmIncOpen] = useState(true);
  const [isTifCardOpen, setIsTifCardOpen] = useState(false);
  const [isOppZoneCardOpen, setIsOppZoneCardOpen] = useState(false);

  // Refs so handlePrint can read latest values without being in its dep array
  const sectionStatesRef = useRef(sectionStates);
  const allSectionsExpandedRef = useRef(allSectionsExpanded);
  // Whole-card collapse for the top Ward & Alderperson card
  const [wardCardOpen, setWardCardOpen] = useState(false);
  // Declared before the effect that updates it: production minification can
  // otherwise turn this harmless-looking ordering into a TDZ crash.
  const asidesRef = useRef({ wardCardOpen: false });
  useEffect(() => { asidesRef.current = { wardCardOpen }; }, [wardCardOpen]);
  const [isCypOpen, setIsCypOpen] = useState(true);
  const [cypModalOpen, setCypModalOpen] = useState(false);
  useEffect(() => {
    if (!cypModalOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCypModalOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cypModalOpen]);
  const localCollapsiblesRef = useRef({ naIncOpen, isTifCardOpen, isOppZoneCardOpen, isCypOpen });
  // accOpen + top-card asides also need print snapshot/restore (rows default closed)
  const accOpenRef = useRef<Record<string, boolean>>({});
  useEffect(() => { sectionStatesRef.current = sectionStates; }, [sectionStates]);
  useEffect(() => { allSectionsExpandedRef.current = allSectionsExpanded; }, [allSectionsExpanded]);
  useEffect(() => { localCollapsiblesRef.current = { naIncOpen, isTifCardOpen, isOppZoneCardOpen, isCypOpen }; }, [naIncOpen, isTifCardOpen, isOppZoneCardOpen, isCypOpen]);

  // Deep-link support: scroll to #element-id in the URL hash once content renders
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id) return;
    let attempts = 12;
    const tryScroll = () => {
      const el = document.getElementById(id);
      if (el) {
        window.dispatchEvent(new CustomEvent('kyp-reveal-anchor', { detail: id }));
      } else if (--attempts > 0) {
        setTimeout(tryScroll, 400);
      }
    };
    setTimeout(tryScroll, 400);
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setSectionSearchOpen(prev => !prev);
        setSectionSearchQuery('');
      }
      if (e.key === 'Escape') {
        setSectionSearchOpen(false);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);

  // Tracks which incentive sub-sections are eligible so handlePrint can exclude non-eligible ones
  const incentiveEligibilityRef = useRef<Record<string, boolean>>({});

  // ---- Step 5 accordion state: order / hidden / open (persisted per run) ----
  const ACC_PREVIOUS_ORDER = ["overview", "historic", "countyRecord", "permits", "listing", "businessLicenses", "ownership", "propertyTax", "zoning", "zoningHistory", "analysis", "potential", "valuation", "newBusinessLicenses", "newConstruction", "debt", "transit", "crime", "proximity", "corridor", "development", "people", "incentives", "news"];
  const ACC_LAST_DEFAULT_ORDER = ["ownership", "propertyTax", "zoning", "zoningHistory", "potential", "businessLicenses", "valuation", "listing", "crime", "transit", "overview", "historic", "countyRecord", "permits", "analysis", "newBusinessLicenses", "newConstruction", "debt", "market", "proximity", "schools", "entCulture", "corridor", "development", "people", "incentives", "news"];
  const ACC_BEFORE_REORDER = ["ownership", "propertyTax", "zoning", "zoningHistory", "potential", "crime", "transit", "businessLicenses", "valuation", "listing", "overview", "historic", "countyRecord", "permits", "analysis", "newBusinessLicenses", "newConstruction", "debt", "market", "proximity", "schools", "entCulture", "corridor", "development", "people", "incentives", "news"];
  const ACC_BEFORE_HISTORIC_REORDER = ["ownership", "propertyTax", "zoning", "zoningHistory", "potential", "incentives", "transit", "crime", "businessLicenses", "valuation", "listing", "historic", "countyRecord", "permits", "analysis", "newBusinessLicenses", "newConstruction", "debt", "market", "proximity", "schools", "entCulture", "corridor", "development", "people", "news"];
  const ACC_BEFORE_HISTORIC_CORRECTION = ["ownership", "zoning", "zoningHistory", "historic", "propertyTax", "potential", "incentives", "transit", "crime", "businessLicenses", "valuation", "listing", "countyRecord", "permits", "analysis", "newBusinessLicenses", "newConstruction", "debt", "market", "proximity", "schools", "entCulture", "corridor", "development", "people", "news"];
  const ACC_BEFORE_COUNTY_REORDER = ["ownership", "propertyTax", "historic", "zoning", "zoningHistory", "potential", "incentives", "transit", "crime", "businessLicenses", "valuation", "listing", "countyRecord", "permits", "analysis", "newBusinessLicenses", "market", "proximity", "schools", "entCulture", "corridor", "development", "people", "news"];
  const ACC_DEFAULT_ORDER = ["ownership", "propertyTax", "countyRecord", "historic", "zoning", "zoningHistory", "potential", "incentives", "transit", "crime", "businessLicenses", "valuation", "listing", "permits", "analysis", "newBusinessLicenses", "market", "proximity", "schools", "entCulture", "corridor", "development", "people", "news", "professionals"];
  // Merge a saved order with the default list: drop unknown ids, and slot any
  // NEW default ids in at their default position (right after their default
  // predecessor) rather than dumping them at the end of the user's order.
  const mergeAccOrder = (saved: string[], def: string[]): string[] => {
    // The app persisted its old default even for people who never dragged a row.
    // Migrate only that exact order; keep genuinely customized orders intact.
    const oldDefault = [ACC_PREVIOUS_ORDER, ACC_LAST_DEFAULT_ORDER, ACC_BEFORE_REORDER, ACC_BEFORE_HISTORIC_REORDER, ACC_BEFORE_HISTORIC_CORRECTION, ACC_BEFORE_COUNTY_REORDER]
      .some((order) => JSON.stringify(saved) === JSON.stringify(order));
    let out = oldDefault ? [...def] : saved.filter((x) => def.includes(x));
    for (let idx = 0; idx < def.length; idx++) {
      const idRow = def[idx];
      if (out.includes(idRow)) continue;
      const prev = def.slice(0, idx).reverse().find((p) => out.includes(p));
      out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, idRow);
    }
    // Move these sections once for existing reports, including saved custom
    // orders. A later manual drag is respected because the marker is persisted.
    if (!localStorage.getItem(`kyp-acc-order-incentives-transit-v1-${id}`)) {
      const withoutMoved = out.filter((row) => row !== "incentives" && row !== "transit");
      const crimeIndex = withoutMoved.indexOf("crime");
      withoutMoved.splice(crimeIndex < 0 ? withoutMoved.length : crimeIndex, 0, "incentives", "transit");
      out = withoutMoved;
    }
    // Move this group once in saved reports; later manual drags still stick.
    if (!localStorage.getItem(`kyp-acc-order-tax-historic-zoning-v2-${id}`)) {
      const group = ["propertyTax", "historic", "zoning", "zoningHistory"];
      const first = Math.min(...group.map((row) => out.indexOf(row)).filter((index) => index >= 0));
      const before = out.slice(0, first).filter((row) => !group.includes(row)).length;
      out = out.filter((row) => !group.includes(row));
      out.splice(before, 0, ...group);
    }
    // Apply the requested third-position placement once to saved reports too.
    if (!localStorage.getItem(`kyp-acc-order-county-historic-v1-${id}`)) {
      out = out.filter((row) => row !== "countyRecord" && row !== "historic");
      out.splice(2, 0, "countyRecord", "historic");
    }
    return out;
  };
  const [accOrder, setAccOrder] = useState<string[]>(() => {
    try {
      const s = JSON.parse(localStorage.getItem(`kyp-acc-order-${id}`) || "null");
      if (Array.isArray(s)) return mergeAccOrder(s, ACC_DEFAULT_ORDER);
    } catch {}
    return ACC_DEFAULT_ORDER;
  });
  const [accHidden, setAccHidden] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem(`kyp-acc-hidden-${id}`) || "{}") || {}; } catch { return {}; }
  });
  const [accOpen, setAccOpen] = useState<Record<string, boolean>>({});
  useEffect(() => { accOpenRef.current = accOpen; }, [accOpen]);
  const [accDragId, setAccDragId] = useState<string | null>(null);
  const [accOverId, setAccOverId] = useState<string | null>(null);
  // Re-hydrate per-run accordion state when navigating between runs (same routed component)
  const accHydratedIdRef = useRef(id);
  useEffect(() => {
    if (accHydratedIdRef.current === id) return;
    let order = ACC_DEFAULT_ORDER;
    try {
      const s = JSON.parse(localStorage.getItem(`kyp-acc-order-${id}`) || "null");
      if (Array.isArray(s)) order = mergeAccOrder(s, ACC_DEFAULT_ORDER);
    } catch {}
    let hidden: Record<string, boolean> = {};
    try { hidden = JSON.parse(localStorage.getItem(`kyp-acc-hidden-${id}`) || "{}") || {}; } catch {}
    setAccOrder(order);
    setAccHidden(hidden);
    setAccOpen({});
    setAccDragId(null);
    setAccOverId(null);
    accHydratedIdRef.current = id;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => { if (accHydratedIdRef.current === id) try {
    localStorage.setItem(`kyp-acc-order-${id}`, JSON.stringify(accOrder));
    localStorage.setItem(`kyp-acc-order-incentives-transit-v1-${id}`, "1");
    localStorage.setItem(`kyp-acc-order-tax-historic-zoning-v2-${id}`, "1");
    if (accOrder.indexOf("countyRecord") === 2 && accOrder.indexOf("historic") === 3) {
      localStorage.setItem(`kyp-acc-order-county-historic-v1-${id}`, "1");
    }
  } catch {} }, [accOrder, id]);
  useEffect(() => { if (accHydratedIdRef.current === id) try { localStorage.setItem(`kyp-acc-hidden-${id}`, JSON.stringify(accHidden)); } catch {} }, [accHidden, id]);
  const accMove = useCallback((src: string, tgt: string) => {
    if (src === tgt) return;
    setAccOrder((ord) => {
      const next = ord.filter((x) => x !== src);
      const i = next.indexOf(tgt);
      next.splice(i < 0 ? next.length : i, 0, src);
      return next;
    });
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const accReset = useCallback(() => { setAccOrder(ACC_DEFAULT_ORDER); setAccHidden({}); }, []);

  // Rows default closed, so any jump/deep-link to an anchor inside a row must
  // open (and un-hide) that row before scrolling. Generic: finds the enclosing
  // .kyp-accrow in the DOM (children stay mounted while closed).
  const revealAnchor = useCallback((id: string, block: ScrollLogicalPosition = 'start') => {
    // Retry: the anchor may not be mounted yet (nested collapsible opened in the
    // same click), and its row must be open (display:none blocks scrollIntoView).
    const attempt = (tries: number) => {
      const el = document.getElementById(id);
      const row = el?.closest('.kyp-accrow');
      if (row && row.id.startsWith('section-')) {
        const rid = row.id.slice('section-'.length);
        setAccOpen((m) => (m[rid] === true ? m : { ...m, [rid]: true }));
        setAccHidden((m) => (m[rid] ? { ...m, [rid]: false } : m));
      }
      const visible = el && (el as HTMLElement).offsetParent !== null;
      if (visible) {
        el!.scrollIntoView({ behavior: 'smooth', block });
      } else if (tries > 0) {
        setTimeout(() => attempt(tries - 1), 150);
      }
    };
    setTimeout(() => attempt(8), 150);
  }, []);
  // Module-scope handlers (defined outside the component) reveal via this event.
  useEffect(() => {
    const h = (e: Event) => revealAnchor((e as CustomEvent<string>).detail);
    window.addEventListener('kyp-reveal-anchor', h);
    return () => window.removeEventListener('kyp-reveal-anchor', h);
  }, [revealAnchor]);

  const setSectionOpen = useCallback((key: keyof SectionStates, value: boolean) => {
    setSectionStates(prev => ({ ...prev, [key]: value }));
  }, []);

  const expandAllSections = useCallback(() => {
    const allOpen = Object.keys(DEFAULT_SECTION_STATES).reduce((acc, key) => ({ ...acc, [key]: true }), {} as SectionStates);
    setSectionStates(allOpen);
    setNaIncOpen(true);
    setIsTifCardOpen(true);
    setIsOppZoneCardOpen(true);
    setIsCypOpen(true);
    setWardCardOpen(true);
    setAccOpen(Object.fromEntries(ACC_DEFAULT_ORDER.map((k) => [k, true]))); // open all accordion rows (default is closed)
    setAllSectionsExpanded(true);
  }, []);

  const collapseAllSections = useCallback(() => {
    setSectionStates({ ...DEFAULT_SECTION_STATES, farAnalysis: false, fmrSubsection: false });
    setNaIncOpen(false);
    setIsTifCardOpen(false);
    setIsOppZoneCardOpen(false);
    setIsCypOpen(false);
    setWardCardOpen(false);
    setAccOpen(Object.fromEntries(ACC_DEFAULT_ORDER.map((k) => [k, false]))); // collapse accordion rows
    setAllSectionsExpanded(false);
  }, []);

  const toggleAllSections = useCallback(() => {
    if (allSectionsExpanded) {
      collapseAllSections();
    } else {
      expandAllSections();
    }
  }, [allSectionsExpanded, expandAllSections, collapseAllSections]);

  useEffect(() => {
    if (prevIdRef.current !== null && prevIdRef.current !== id) {
      sectionCacheRef.current[prevIdRef.current] = { ...sectionStates };
    }
    if (id !== null && id !== prevIdRef.current) {
      const cached = sectionCacheRef.current[id];
      setSectionStates(cached ? { ...cached } : { ...DEFAULT_SECTION_STATES });
      setCrimeRadius('quarterMile');
      setLicenseFilter(null);
      setShowAllBiz(false);
    }
    prevIdRef.current = id;
  }, [id]);

  const isAddressNewsOpen = sectionStates.addressNews;
  const setIsAddressNewsOpen = useCallback((v: boolean) => setSectionOpen('addressNews', v), [setSectionOpen]);
  const isNeighborhoodNewsOpen = sectionStates.neighborhoodNews;
  const setIsNeighborhoodNewsOpen = useCallback((v: boolean) => setSectionOpen('neighborhoodNews', v), [setSectionOpen]);
  const isAirbnbOpen = sectionStates.airbnb;
  const setIsAirbnbOpen = useCallback((v: boolean) => setSectionOpen('airbnb', v), [setSectionOpen]);
  const isLoopnetSectionOpen = sectionStates.loopnetSection;
  const setIsLoopnetSectionOpen = useCallback((v: boolean) => setSectionOpen('loopnetSection', v), [setSectionOpen]);
  const isGooglePlacesOpen = sectionStates.googlePlacesSection;
  const setIsGooglePlacesOpen = useCallback((v: boolean) => setSectionOpen('googlePlacesSection', v), [setSectionOpen]);
  const isGooglePlacesDaycareOpen = sectionStates.googlePlacesDaycareSection;
  const setIsGooglePlacesDaycareOpen = useCallback((v: boolean) => setSectionOpen('googlePlacesDaycareSection', v), [setSectionOpen]);
  const isRentcastOpen = sectionStates.rentcast;
  const setIsRentcastOpen = useCallback((v: boolean) => setSectionOpen('rentcast', v), [setSectionOpen]);
  const isLocationIncentivesOpen = sectionStates.locationIncentives;
  const setIsLocationIncentivesOpen = useCallback((v: boolean) => setSectionOpen('locationIncentives', v), [setSectionOpen]);
  const isPropertyDetailsOpen = sectionStates.propertyDetails;
  const setIsPropertyDetailsOpen = useCallback((v: boolean) => setSectionOpen('propertyDetails', v), [setSectionOpen]);
  const isDevelopmentPotentialOpen = sectionStates.developmentPotential;
  const setIsDevelopmentPotentialOpen = useCallback((v: boolean) => setSectionOpen('developmentPotential', v), [setSectionOpen]);
  const isFarAnalysisOpen = sectionStates.farAnalysis;
  const setIsFarAnalysisOpen = useCallback((v: boolean) => setSectionOpen('farAnalysis', v), [setSectionOpen]);
  const isFmrSubsectionOpen = sectionStates.fmrSubsection;
  const setIsFmrSubsectionOpen = useCallback((v: boolean) => setSectionOpen('fmrSubsection', v), [setSectionOpen]);
  const isVacantBuildingsOpen = sectionStates.vacantBuildings;
  const setIsVacantBuildingsOpen = useCallback((v: boolean) => setSectionOpen('vacantBuildings', v), [setSectionOpen]);
  const isProximityDetailsOpen = sectionStates.proximityDetails;
  const setIsProximityDetailsOpen = useCallback((v: boolean) => setSectionOpen('proximityDetails', v), [setSectionOpen]);
  const isTransitAccessOpen = sectionStates.transitAccess;
  const setIsTransitAccessOpen = useCallback((v: boolean) => setSectionOpen('transitAccess', v), [setSectionOpen]);
  const isRecentLicensesSectionOpen = sectionStates.recentLicenses;
  const setIsRecentLicensesSectionOpen = useCallback((v: boolean) => setSectionOpen('recentLicenses', v), [setSectionOpen]);
  const isLandmarkSectionOpen = sectionStates.landmark;
  const setIsLandmarkSectionOpen = useCallback((v: boolean) => setSectionOpen('landmark', v), [setSectionOpen]);
  const isParcelSectionOpen = sectionStates.parcel;
  const setIsParcelSectionOpen = useCallback((v: boolean) => setSectionOpen('parcel', v), [setSectionOpen]);
  const [crimeRadius, setCrimeRadius] = useState<'nearby' | 'quarterMile'>('quarterMile');
  // Favorability tier for crime badges/rank tiles: color follows the data, never blanket-red
  const crimeFavor = (saferThanPercent: number) => saferThanPercent >= 75 ? 'good' : saferThanPercent >= 30 ? 'neu' : 'bad';
  // ONE crime verdict scale (hybrid) — green (safe) → orange (watch) → red (bad). Tune the two cutoffs here.
  // ≥50 = at/above city median → green · 30–49 = below median → orange · <30 = bottom third → red
  const crimeTier = (p: number) => p >= 50 ? 'good' : p >= 30 ? 'att' : 'bad';
  const tierFill = (t: string) => t === 'good' ? 'var(--kyp-green)' : t === 'att' ? 'var(--kyp-orange)' : 'var(--kyp-bad)';
  const tierBlock = (t: string) => t === 'good' ? 'grn' : t === 'att' ? 'orange' : 'red';
  const isTodSectionOpen = sectionStates.tod;
  const setIsTodSectionOpen = useCallback((v: boolean) => setSectionOpen('tod', v), [setSectionOpen]);
  const isSbifSectionOpen = sectionStates.sbif;
  const setIsSbifSectionOpen = useCallback((v: boolean) => setSectionOpen('sbif', v), [setSectionOpen]);
  const isNmtcSectionOpen = sectionStates.nmtc;
  const setIsNmtcSectionOpen = useCallback((v: boolean) => setSectionOpen('nmtc', v), [setSectionOpen]);
  const isMmrpSectionOpen = sectionStates.mmrp;
  const setIsMmrpSectionOpen = useCallback((v: boolean) => setSectionOpen('mmrp', v), [setSectionOpen]);
  const isEnterpriseZoneSectionOpen = sectionStates.enterpriseZone;
  const setIsEnterpriseZoneSectionOpen = useCallback((v: boolean) => setSectionOpen('enterpriseZone', v), [setSectionOpen]);
  const isNofSectionOpen = sectionStates.nof;
  const setIsNofSectionOpen = useCallback((v: boolean) => setSectionOpen('nof', v), [setSectionOpen]);
  const isInvestSwSectionOpen = sectionStates.investSw;
  const setIsInvestSwSectionOpen = useCallback((v: boolean) => setSectionOpen('investSw', v), [setSectionOpen]);
  const isClass6bSectionOpen = sectionStates.class6b;
  const setIsClass6bSectionOpen = useCallback((v: boolean) => setSectionOpen('class6b', v), [setSectionOpen]);
  const isClass7SectionOpen = sectionStates.class7;
  const setIsClass7SectionOpen = useCallback((v: boolean) => setSectionOpen('class7', v), [setSectionOpen]);
  const isCdgSectionOpen = sectionStates.cdg;
  const setIsCdgSectionOpen = useCallback((v: boolean) => setSectionOpen('cdg', v), [setSectionOpen]);
  const isHubzoneSectionOpen = sectionStates.hubzone;
  const setIsHubzoneSectionOpen = useCallback((v: boolean) => setSectionOpen('hubzone', v), [setSectionOpen]);
  const isQctSectionOpen = sectionStates.qct;
  const setIsQctSectionOpen = useCallback((v: boolean) => setSectionOpen('qct', v), [setSectionOpen]);
  const isChaOpportunitySectionOpen = sectionStates.chaOpportunity;
  const setIsChaOpportunitySectionOpen = useCallback((v: boolean) => setSectionOpen('chaOpportunity', v), [setSectionOpen]);
  const isAduSectionOpen = sectionStates.adu;
  const setIsAduSectionOpen = useCallback((v: boolean) => setSectionOpen('adu', v), [setSectionOpen]);
  const isCtaRailSectionOpen = sectionStates.ctaRail;
  const setIsCtaRailSectionOpen = useCallback((v: boolean) => setSectionOpen('ctaRail', v), [setSectionOpen]);
  const isCtaRidershipOpen = sectionStates.ctaRidership;
  const setIsCtaRidershipOpen = useCallback((v: boolean) => setSectionOpen('ctaRidership', v), [setSectionOpen]);
  const isMetraSectionOpen = sectionStates.metra;
  const setIsMetraSectionOpen = useCallback((v: boolean) => setSectionOpen('metra', v), [setSectionOpen]);
  const isCtaBusSectionOpen = sectionStates.ctaBus;
  const setIsCtaBusSectionOpen = useCallback((v: boolean) => setSectionOpen('ctaBus', v), [setSectionOpen]);
  const isCtaBusRidershipOpen = sectionStates.ctaBusRidership;
  const setIsCtaBusRidershipOpen = useCallback((v: boolean) => setSectionOpen('ctaBusRidership', v), [setSectionOpen]);
  const isMetraRidershipOpen = sectionStates.metraRidership;
  const setIsMetraRidershipOpen = useCallback((v: boolean) => setSectionOpen('metraRidership', v), [setSectionOpen]);

  const rowDisplayNumber = (rowId: string) => {
    const position = accOrder.indexOf(rowId);
    return String((position < 0 ? accOrder.length : position) + 1).padStart(2, "0");
  };
  const subsectionJumpLabel = (rowId: string, subsection: number, label: string) =>
    `${rowDisplayNumber(rowId)}.${subsection} · ${label}`;

  // AI takeaway bullets carry a code-validated `metric` — map it to the evidence anchor
  const crimeMetricAnchor = (m?: string) => !m ? undefined : (m.startsWith('ranks.') || m.startsWith('trend')) ? 'crime-area-ranking' : 'crime-breakdown';
  const transitMetricAnchor = (m?: string) => m ? 'transit-glance' : undefined;
  const schoolsMetricAnchor = (m?: string) => m ? 'print-section-schools-daycare' : undefined;
  // Only the lenders bullet deep-links (per spec); other HMDA bullets carry no chip.
  const hmdaMetricAnchor = (m?: string) => m === 'lenders' ? 'hmda-lenders' : undefined;
  const isZoningHistoryOpen = sectionStates.zoningHistory;
  const setIsZoningHistoryOpen = useCallback((v: boolean) => setSectionOpen('zoningHistory', v), [setSectionOpen]);
  const isHmdaBuyerOpen = sectionStates.hmdaBuyer;
  const setIsHmdaBuyerOpen = useCallback((v: boolean) => setSectionOpen('hmdaBuyer', v), [setSectionOpen]);

  const { data: regularRun, isLoading: isRegularRunLoading } = useRun(isStandaloneReport ? null : id);
  const { data: publicRun, isLoading: isPublicRunLoading } = usePublicRun(shareKey);
  const storedRun = isStandaloneReport ? publicRun : regularRun;
  // Restore only an explicitly encoded unit from the saved, same-building listing.
  // The corrected address is used consistently by the heading and all lookups.
  const run = useMemo(() => storedRun ? {
    ...storedRun, address: savedReportAddress(storedRun.address, storedRun.sourceListingUrl),
  } : storedRun, [storedRun]);
  const pinRunKey = `unit-identity-v1:${run?.id ?? ""}:${run?.address ?? ""}`;
  const submittedPin = pinSubmission?.runKey === pinRunKey ? pinSubmission.pin : null;
  const setSubmittedPin = useCallback((pin: string | null) => {
    setPinSubmission({ runKey: pinRunKey, pin });
  }, [pinRunKey]);
  const isRunLoading = isStandaloneReport ? isPublicRunLoading : isRegularRunLoading;
  const { data: listingData } = useListingData(run ? shareKey ?? run.id : null);
  const { isSubscriber, user: authUser, isLoading: isAuthLoading } = useAuth();
  const isReportUnlocked = isSubscriber || !!run?.purchasedAt;
  const { data: listingSnapshot, isFetched: listingSnapshotFetched, isError: isListingSnapshotError, error: listingSnapshotError, refetch: retryListingSnapshot } = useListingSnapshot(run?.id, !isAuthLoading && !!authUser && !isStandaloneReport);
  const generateListingSnapshot = useGenerateListingSnapshot(run?.id);
  useAutoListingCheck({
    runId: run?.id,
    enabled: isReportUnlocked && !isAuthLoading && !!authUser && !isStandaloneReport,
    fetched: listingSnapshotFetched,
    hasSnapshot: !!listingSnapshot && !listingNeedsRecheck(listingSnapshot),
    loadError: isListingSnapshotError,
    pending: generateListingSnapshot.isPending,
    lookupError: generateListingSnapshot.isError,
    generate: generateListingSnapshot.mutate,
  });
  const updateRunLabel = useUpdateRunLabel();
  const [isEditingLabel, setIsEditingLabel] = useState(false);
  const [labelDraft, setLabelDraft] = useState('');
  // Declare early so the geocode useEffect below can reference it
  // Do not flash or partially blur a report while the initial session check is
  // still in flight. Lock only after auth has reached a confirmed state.
  const shouldLockReport = !isAuthLoading && !isReportUnlocked;
  // Project use locks after 90 days — subscribers are never locked
  const isProjectTypeLocked = !isSubscriber && !!run && (() => {
    const startDate = run.createdAt || run.purchasedAt;
    if (!startDate) return false;
    const ms = Date.now() - new Date(startDate).getTime();
    return ms > 90 * 24 * 60 * 60 * 1000;
  })();
  const geocode = useGeocodeLookup();
  const { data: businessUsesData } = useBusinessUses();
  const updateProjectType = useUpdateProjectType();
  const updateFunnelAnswers = useUpdateFunnelAnswers();
  const updateManualProperty = useUpdateManualProperty();
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [showFunnelEdit, setShowFunnelEdit] = useState(false);
  const toggleFavorite = useToggleFavorite();

  // Manual property entry state
  const [manualBuildingSqFt, setManualBuildingSqFt] = useState<string>("");
  const [manualLandSqFt, setManualLandSqFt] = useState<string>("");
  const [manualStories, setManualStories] = useState<string>("");
  const [showManualEntryForm, setShowManualEntryForm] = useState(false);
  const [showOlderViolationsList, setShowOlderViolationsList] = useState(false);
  const [showAllPermits, setShowAllPermits] = useState(false);
  const [isEditingDaycareDetails, setIsEditingDaycareDetails] = useState(false);

  // Freddie Mac mortgage rate
  const { data: mortgageRateData } = useMortgageRate();
  const [hasSetFreddieMacRate, setHasSetFreddieMacRate] = useState(false);

  // Valuation Calculator state
  const [valuationPurchasePrice, setValuationPurchasePrice] = useState<string>("");
  const [valuationNoiOption, setValuationNoiOption] = useState<string>("100_efficient");
  const [daycareScenarioKey, setDaycareScenarioKey] = useState<string>("100_efficient");
  const [daycareRevenueRate, setDaycareRevenueRate] = useState<string>("2,275");
  const [valuationManualNoi, setValuationManualNoi] = useState<string>(""); // Manual NOI input for non-daycare
  const [valuationLoanType, setValuationLoanType] = useState<string>("conventional");
  const [valuationInterestRate, setValuationInterestRate] = useState<string>("");
  const [valuationAnnualTaxes, setValuationAnnualTaxes] = useState<string>("");
  const [valuationAnnualInsurance, setValuationAnnualInsurance] = useState<string>("");
  const [insuranceEstimated, setInsuranceEstimated] = useState(false);
  const [valuationGrossIncome, setValuationGrossIncome] = useState<string>("");
  const [valuationRentalNoiOption, setValuationRentalNoiOption] = useState<string>("");

  // SBA-specific state
  const [sbaBusinessPrice, setSbaBusinessPrice] = useState<string>("");
  const [sbaRealEstatePrice, setSbaRealEstatePrice] = useState<string>("");
  const [sbaBusinessDownPercent, setSbaBusinessDownPercent] = useState<string>("10");
  const [sbaBusinessTermYears, setSbaBusinessTermYears] = useState<string>("10");
  const [sbaBusinessInterestRate, setSbaBusinessInterestRate] = useState<string>("10.25"); // Prime + 2.75%
  const [sbaRealEstateDownPercent, setSbaRealEstateDownPercent] = useState<string>("10");
  const [sbaRealEstateTermYears, setSbaRealEstateTermYears] = useState<string>("25");
  const [sbaRealEstateInterestRate, setSbaRealEstateInterestRate] = useState<string>("6.0"); // SBA 504 rate

  // Live SBA benchmark rates (FRED Prime + 2.75 for 7(a); 10Y Treasury + spread for 504).
  // Applied once as defaults when they arrive — user edits are never overwritten.
  const { data: sbaRatesData } = useSbaRates();
  const [hasSetSbaRates, setHasSetSbaRates] = useState(false);
  useEffect(() => {
    if (sbaRatesData && !hasSetSbaRates) {
      if (sbaRatesData.sevenARate) setSbaBusinessInterestRate(String(sbaRatesData.sevenARate));
      if (sbaRatesData.fiveOhFourRate) setSbaRealEstateInterestRate(String(sbaRatesData.fiveOhFourRate));
      setHasSetSbaRates(true);
    }
  }, [sbaRatesData, hasSetSbaRates]);

  // Latest computed valuation snapshot (written each render by the calculator,
  // read by handleSaveReportContext so saved report inputs match the screen)
  const valuationSnapshotRef = useRef<ValuationSnapshot | null>(null);
  const calculatorChatRef = useRef<CalculatorChatController | null>(null);
  const [valuationMetricBadgeState, setValuationMetricBadgeState] = useState<{
    runId: number | null;
    value: string | undefined;
  }>({ runId: null, value: undefined });
  const handleValuationMetricBadge = useCallback((runId: number | null, value: string | undefined) => {
    if (runId !== id) return;
    setValuationMetricBadgeState((current) =>
      current.runId === runId && current.value === value ? current : { runId, value },
    );
  }, [id]);
  const valuationMetricBadge: string | undefined =
    valuationMetricBadgeState.runId === id ? valuationMetricBadgeState.value : undefined;
  const [marketMetricBadgeState, setMarketMetricBadgeState] = useState<{ runId: number | null; value: string | undefined }>({ runId: null, value: undefined });
  const handleMarketMetricBadge = useCallback((runId: number | null, value: string | undefined) => {
    if (runId !== id) return;
    setMarketMetricBadgeState(current =>
      current.runId === runId && current.value === value ? current : { runId, value });
  }, [id]);
  const marketMetricBadge = marketMetricBadgeState.runId === id ? marketMetricBadgeState.value : undefined;

  // Insight Report in-section control: the toolbar button scrolls to the slot
  // and fires this trigger (one behavior, two entry points).
  const insightTriggerRef = useRef<(() => void) | null>(null);

  // Loan type presets: down payment %, term years
  const loanTypePresets: Record<string, { downPaymentPercent: number; termYears: number; label: string }> = {
    "fha_va": { downPaymentPercent: 5, termYears: 30, label: "FHA/VA (5% down, 30 years)" },
    "sba_business": { downPaymentPercent: 10, termYears: 10, label: "SBA - Business Only" },
    "sba_biz_re": { downPaymentPercent: 10, termYears: 25, label: "SBA - Business & Real Estate" },
    "conventional": { downPaymentPercent: 20, termYears: 30, label: "Conventional (20% down, 30 years)" },
  };

  // Set Freddie Mac rate as default for conventional/FHA/VA
  useEffect(() => {
    if (mortgageRateData?.rate && !hasSetFreddieMacRate) {
      const isSbaLoan = valuationLoanType === 'sba_business' || valuationLoanType === 'sba_biz_re';
      if (!isSbaLoan) {
        setValuationInterestRate(String(mortgageRateData.rate));
      }
      setHasSetFreddieMacRate(true);
    }
  }, [mortgageRateData, hasSetFreddieMacRate, valuationLoanType]);

  // Re-geocode only when the run ID or address changes — NOT on project use change.
  // Including lastProjectType here would cause geocode.reset() to fire on every
  // project use save, clearing facts and unmounting the map.
  useEffect(() => {
    if (run?.address && isReportUnlocked) {
      geocode.reset();
      geocode.mutate({ address: run.address });
    }
  }, [run?.id, run?.address, isReportUnlocked]);

  // An unlock/auth update is not a new parcel; do not clear a resolved or manual PIN.
  useEffect(() => {
    setPropertyPin("");
    setSubmittedPin(null);
    setPinManuallyEdited(false);
  }, [run?.id, run?.address]);

  // Restore project use and concept state when the run loads or its saved
  // project use changes. Kept separate so it never triggers a geocode reset.
  useEffect(() => {
    if (!run?.id) return;
    if (run.lastProjectType) {
      setSelectedProjectType(run.lastProjectType);
      // Re-open the concept input for drillable types so it stays visible and editable
      if (DRILLABLE_TYPES[run.lastProjectType]) {
        setDrillDownOpen(true);
        setDrillDownText((run as any)?.lastFreeformDescription ?? "");
      }
    } else {
      setSelectedProjectType(null);
      setDrillDownOpen(false);
      setDrillDownText("");
    }
    setPlacesConfirmed(!!run.lastProjectType);
    setConfirmedFreeform((run as any)?.lastFreeformDescription ?? null);
  }, [run?.id, run?.lastProjectType]);

  // Fuzzy-match lastProjectType to a canonical use name when uses data loads.
  // Handles cases where funnel labels (e.g. "Coffee Shop / Café") differ from
  // the database canonical names (e.g. "Coffee Shop / Cafe").
  useEffect(() => {
    if (!businessUsesData?.uses || !run?.lastProjectType || !run?.id) return;
    const uses = businessUsesData.uses as any[];
    const stored = run.lastProjectType;
    // Already an exact match — nothing to do
    if (uses.some((u: any) => u.name === stored)) return;
    // Normalize: strip accents, lowercase, collapse punctuation → spaces
    const norm = (s: string) =>
      s.toLowerCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9 ]/g, " ")
        .replace(/\s+/g, " ").trim();
    const normalizedStored = norm(stored);
    // Exact match after normalization (handles é→e etc.)
    const exactMatch = uses.find((u: any) => norm(u.name) === normalizedStored);
    if (exactMatch) {
      setSelectedProjectType(exactMatch.name);
      if (!isStandaloneReport) updateProjectType.mutate({ id: run.id, projectType: exactMatch.name });
      return;
    }
    // Word-overlap fallback
    const storedWords = new Set(normalizedStored.split(" "));
    let best: any = null;
    let bestScore = 0;
    for (const u of uses) {
      const words = norm(u.name).split(" ");
      const overlap = words.filter((w: string) => storedWords.has(w)).length;
      if (overlap > bestScore) { bestScore = overlap; best = u; }
    }
    if (best && bestScore > 0) {
      setSelectedProjectType(best.name);
      if (!isStandaloneReport) updateProjectType.mutate({ id: run.id, projectType: best.name });
    }
  }, [businessUsesData, run?.lastProjectType, run?.id]);

  // Load saved manual property data when run changes
  useEffect(() => {
    if (run) {
      setManualBuildingSqFt(run.manualBuildingSqFt?.toString() || "");
      setManualLandSqFt(run.manualLandSqFt?.toString() || "");
      setManualStories(run.manualStories?.toString() || "");
      setShowManualEntryForm(false);
      // Load asking price for valuation calculator (with comma formatting)
      setValuationPurchasePrice(run.askingPrice ? formatNumberWithCommas(run.askingPrice.toString()) : "");
    }
  }, [run?.id, run?.manualBuildingSqFt, run?.manualLandSqFt, run?.manualStories, run?.askingPrice]);

  // Auto-fill valuation purchase price from an active listing's list price
  // (only when no saved asking price and the user hasn't typed anything yet)
  useEffect(() => {
    if (!run || run.askingPrice) return;
    if (listingSnapshot?.status !== 'active' || !listingSnapshot.listPrice) return;
    setValuationPurchasePrice(prev => prev === "" ? formatNumberWithCommas(listingSnapshot.listPrice!.toString()) : prev);
  }, [run?.id, run?.askingPrice, listingSnapshot?.status, listingSnapshot?.listPrice]);

  // Auto-calculate SBA loan terms based on business vs real estate ratio
  useEffect(() => {
    const businessPrice = Math.max(0, parseFormattedNumber(sbaBusinessPrice));
    const realEstatePrice = Math.max(0, parseFormattedNumber(sbaRealEstatePrice));
    const totalPrice = businessPrice + realEstatePrice;

    if (totalPrice === 0) return;

    // SBA rules for term calculation:
    // 1. If RE = 0: Business only (10% down, 10yr)
    // 2. If RE >= 51% of total OR RE > Business: Entire amount at 10% down, 25yr
    // 3. Otherwise (RE < Business): Split terms - RE 25yr, Business 10yr

    if (realEstatePrice === 0) {
      // Business only: 10% down, 10 year
      setSbaBusinessDownPercent("10");
      setSbaBusinessTermYears("10");
      setSbaRealEstateDownPercent("10");
      setSbaRealEstateTermYears("25");
    } else if (isSbaRealEstateDominant(businessPrice, realEstatePrice)) {
      // RE dominant: entire amount at 25 year terms
      setSbaBusinessDownPercent("10");
      setSbaBusinessTermYears("25");
      setSbaRealEstateDownPercent("10");
      setSbaRealEstateTermYears("25");
    } else {
      // Split: RE at 25yr, Business at 10yr
      setSbaBusinessDownPercent("10");
      setSbaBusinessTermYears("10");
      setSbaRealEstateDownPercent("10");
      setSbaRealEstateTermYears("25");
    }
  }, [sbaBusinessPrice, sbaRealEstatePrice]);

  // Toast hook for notifications
  const { toast } = useToast();

  const [, navigateTo] = useLocation();

  // Single report purchase — navigate to on-site checkout page
  const purchaseMutation = useMutation({
    mutationFn: async () => {
      const address = run?.address || '';
      const params = new URLSearchParams({
        type: 'report',
        ...(id ? { runId: String(id) } : {}),
        ...(address ? { address } : {}),
      });
      trackEvent("checkout_started", { product: "report", location: "report_paywall" });
      navigateTo(`/checkout?${params.toString()}`);
      return null;
    },
    onError: () => toast({ title: "Checkout failed", description: "Please try again.", variant: "destructive" }),
  });

  // Show toast if we navigated here from a URL extraction that couldn't get property details
  useEffect(() => {
    const shouldShowToast = sessionStorage.getItem('showManualEntryToast');
    if (shouldShowToast) {
      sessionStorage.removeItem('showManualEntryToast');
      toast({
        title: "Address found from listing URL",
        description: "The listing site blocked access to property details. Please enter building sq ft and lot size manually from the listing page.",
        duration: 8000,
      });
    }
  }, [toast]);

  // Auto-open funnel after payment — set by CheckoutSuccess before navigating here
  useEffect(() => {
    const shouldShowFunnel = sessionStorage.getItem('showFunnelOnLoad');
    if (shouldShowFunnel) {
      sessionStorage.removeItem('showFunnelOnLoad');
      setShowFunnelEdit(true);
    }
  }, []);

  // Save manual property data
  const handleSaveManualProperty = () => {
    if (!id) return;
    updateManualProperty.mutate({
      id,
      data: {
        manualBuildingSqFt: manualBuildingSqFt.trim() !== "" ? parseInt(manualBuildingSqFt, 10) : null,
        manualLandSqFt: manualLandSqFt.trim() !== "" ? parseInt(manualLandSqFt, 10) : null,
        manualStories: manualStories.trim() !== "" ? parseFloat(manualStories) : null,
        sourceListingUrl: run?.sourceListingUrl || null,
      }
    });
    setShowManualEntryForm(false);
  };

  // Save project use when it changes
  const handleProjectTypeChange = (projectType: string | null) => {
    if (isProjectTypeLocked) return;
    setSelectedProjectType(projectType);
    // Reset places search — must wait for concept confirmation
    setPlacesConfirmed(false);
    setConfirmedFreeform(null);
    if (id && !isStandaloneReport) {
      updateProjectType.mutate({ id, projectType });
    }
    // Show drill-down prompt for types that benefit from more specificity
    if (projectType && DRILLABLE_TYPES[projectType]) {
      setDrillDownText("");
      setDrillDownOpen(true);
    } else {
      setDrillDownOpen(false);
      setDrillDownText("");
      // Non-drillable types have no concept step — confirm immediately
      if (projectType) setPlacesConfirmed(true);
    }
  };

  const handleDrillDownSubmit = () => {
    if (!id || !run) return;
    const description = drillDownText.trim() || null;
    if (!isStandaloneReport) updateFunnelAnswers.mutate({
      id: run.id,
      answers: {
        role: (run as any).lastRole ?? null,
        transactionType: (run as any).lastTransactionType ?? null,
        projectType: selectedProjectType,
        freeformDescription: description,
        referralNeeds: (run as any).lastReferralNeeds ?? null,
      },
    });
    // Confirm the places search with the just-entered concept
    setConfirmedFreeform(description);
    setPlacesConfirmed(true);
    // Keep drillDownOpen so the input stays visible and editable after Save/Skip
    // Open the Nearby Competitors section immediately so the user sees it fetching
    setSectionOpen('developmentPotential', true);
    setSectionOpen('googlePlacesSection', true);
  };

  // Save asking price for valuation calculator
  const handleSaveAskingPrice = () => {
    if (!id) return;
    updateManualProperty.mutate({
      id,
      data: {
        manualBuildingSqFt: run?.manualBuildingSqFt || null,
        manualLandSqFt: run?.manualLandSqFt || null,
        manualStories: run?.manualStories ? parseFloat(run.manualStories) : null,
        sourceListingUrl: run?.sourceListingUrl || null,
        askingPrice: valuationPurchasePrice ? Math.round(parseFormattedNumber(valuationPurchasePrice)) : null,
      }
    });
  };

  const handleSaveReportContext = async () => {
    if (!id || !run) return;
    setIsSubmittingReport(true);
    try {
      await fetch(`/api/runs/${id}/report-context`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...listingSnapshotAuthHeaders() },
        credentials: 'include',
        body: JSON.stringify({
          projectType: selectedProjectType,
          funnelAnswers: {
            role: (run as any).lastRole ?? null,
            transactionType: (run as any).lastTransactionType ?? null,
            projectType: selectedProjectType,
            freeformDescription: (run as any).lastFreeformDescription ?? null,
            referralNeeds: (run as any).lastReferralNeeds ?? null,
          },
          manualProperty: {
            manualBuildingSqFt: manualBuildingSqFt.trim() !== "" ? parseInt(manualBuildingSqFt, 10) : null,
            manualLandSqFt: manualLandSqFt.trim() !== "" ? parseInt(manualLandSqFt, 10) : null,
            manualStories: manualStories.trim() !== "" ? parseFloat(manualStories) : null,
            sourceListingUrl: run?.sourceListingUrl || null,
            askingPrice: valuationPurchasePrice ? Math.round(parseFormattedNumber(valuationPurchasePrice)) : null,
          },
          valuation: (() => {
            const isSbaSave = valuationLoanType === 'sba_business' || valuationLoanType === 'sba_biz_re';
            const snap = valuationSnapshotRef.current;
            const calculationComplete = snap !== null && snap.calculationComplete !== false;
            const m = calculationComplete ? snap?.metrics : undefined;
            const round2 = (n: number) => Math.round(n * 100) / 100;
            const inputSnapshot = snap?.inputSnapshot;
            const calculatorInputs = !inputSnapshot ? null : calculationComplete ? inputSnapshot : Object.fromEntries(
              Object.entries(inputSnapshot).filter(([key]) =>
                !["selectedNoi", "noiSource", "fullyNetOfPropertyExpenses", "grossIncomeForReport"].includes(key),
              ),
            );
            return {
              purchasePrice: valuationPurchasePrice ? Math.round(parseFormattedNumber(valuationPurchasePrice)) : null,
              noiOption: valuationNoiOption || null,
              manualNoi: valuationManualNoi ? Math.round(parseFormattedNumber(valuationManualNoi)) : null,
              loanType: valuationLoanType || null,
              interestRate: valuationInterestRate ? parseFloat(valuationInterestRate) : null,
              annualTaxes: valuationAnnualTaxes ? Math.round(parseFormattedNumber(valuationAnnualTaxes)) : null,
              annualInsurance: valuationAnnualInsurance ? Math.round(parseFormattedNumber(valuationAnnualInsurance)) : null,
              monthlyHoa: typeof inputSnapshot?.monthlyHoa === "number" ? inputSnapshot.monthlyHoa : null,
              hoaSource: inputSnapshot?.hoaSource ?? null,
              grossIncome: valuationGrossIncome ? Math.round(parseFormattedNumber(valuationGrossIncome)) : null,
              rentalNoiOption: valuationRentalNoiOption || null,
              sbaBusinessPrice: isSbaSave && sbaBusinessPrice ? Math.round(parseFormattedNumber(sbaBusinessPrice)) : null,
              sbaRealEstatePrice: isSbaSave && sbaRealEstatePrice ? Math.round(parseFormattedNumber(sbaRealEstatePrice)) : null,
              sbaBusinessDownPercent: isSbaSave ? (parseFloat(sbaBusinessDownPercent) || null) : null,
              sbaBusinessTermYears: isSbaSave ? (parseFloat(sbaBusinessTermYears) || null) : null,
              sbaBusinessInterestRate: isSbaSave ? (parseFloat(sbaBusinessInterestRate) || null) : null,
              sbaRealEstateDownPercent: isSbaSave ? (parseFloat(sbaRealEstateDownPercent) || null) : null,
              sbaRealEstateTermYears: isSbaSave ? (parseFloat(sbaRealEstateTermYears) || null) : null,
              sbaRealEstateInterestRate: isSbaSave ? (parseFloat(sbaRealEstateInterestRate) || null) : null,
              noiModel: calculationComplete && snap?.noiModel ? {
                tier: snap.noiModel.tier,
                mode: snap.noiModel.mode,
                manualOverride: snap.noiModel.manualOverride,
                inputs: Object.fromEntries(Object.entries(snap.noiModel.inputs).map(([k, v]) => [k, Math.round((v as number) * 100) / 100])),
                computed: {
                  grossIncome: Math.round(snap.noiModel.result.grossIncome),
                  vacancyLoss: Math.round(snap.noiModel.result.vacancyLoss),
                  egi: Math.round(snap.noiModel.result.egi),
                  management: Math.round(snap.noiModel.result.management),
                  totalExpenses: Math.round(snap.noiModel.result.totalExpenses),
                  noi: Math.round(snap.noiModel.result.noi),
                  dscrLoanRatio: snap.noiModel.dscrLoanRatio,
                },
              } : null,
              businessIncomeModel: calculationComplete ? snap?.businessIncomeModel ?? null : null,
              daycareModel: calculationComplete ? snap?.daycareModel ?? null : null,
              calculatorInputs,
              computed: calculationComplete && snap && m ? {
                purchasePrice: Math.round(m.purchasePrice),
                selectedNoi: Math.round(snap.selectedNoi),
                noiSource: snap.noiSource,
                downPayment: Math.round(m.downPayment),
                loanAmount: Math.round(m.loanAmount),
                annualDebtService: Math.round(m.annualDebtService),
                annualCashFlow: Math.round(m.annualCashFlow),
                annualHoa: m.annualHoa,
                monthlyHoa: m.monthlyHoa,
                monthlyHousingCost: m.monthlyHousingCost,
                 dscr: m.annualDebtService > 0 ? round2(m.dscr) : null,
                 capRate: !isSbaSave && m.purchasePrice > 0 ? round2(m.capRate) : null,
                 operatingYield: isSbaSave && m.purchasePrice > 0 ? round2(m.capRate) : null,
                 roi: m.downPayment > 0 ? round2(m.roi) : null,
              } : null,
            };
          })(),
        }),
      });
      toast({
        title: "Report inputs saved",
        description: isSubscriber ? "You can re-run the report with these inputs." : "Your one-time report will use these inputs.",
      });
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const facts = geocode.data;
  const isLoadingFacts = geocode.isPending || isRunLoading;

  const { data: zoningInfo, isLoading: isLoadingZoning } = useZoningInfo(facts?.zoning);
  const { data: compatibility } = useZoningCompatibility(selectedProjectType, facts?.zoning || null);

  // Childcare hooks - fetch when Day Care or School project use is selected
  const isDaycare = selectedProjectType === 'Day Care Center';
  const isDaycareOrSchool = isDaycare || selectedProjectType === 'School (Private)';
  // Childcare access fetches for EVERY search (also shown under Schools → Day Care for primary-residence buyers)
  const { data: childcareData, isLoading: isLoadingChildcare, isError: isChildcareError, refetch: refetchChildcare } = useChildcareAccess(facts?.zipCode);
  const { data: communityChildcareData, isLoading: isLoadingCommunityChildcare, isError: isCommunityChildcareError, refetch: refetchCommunityChildcare } = useCommunityAreaChildcareAccess(facts?.communityArea);
  const { data: childcareEnhancedData, isLoading: isLoadingChildcareEnhanced, isError: isChildcareEnhancedError, refetch: refetchChildcareEnhanced } = useChildcareEnhancedData(isDaycareOrSchool ? facts?.communityArea : undefined);
  const { data: childcareEnhancedZipData, isLoading: isLoadingChildcareEnhancedZip, isError: isChildcareEnhancedZipError, refetch: refetchChildcareEnhancedZip } = useChildcareEnhancedZipData(isDaycareOrSchool ? facts?.zipCode : undefined);
  const { data: childcareCapacityData, isLoading: isLoadingCapacity, isError: isChildcareCapacityError, refetch: refetchChildcareCapacity } = useChildcareCapacity(isDaycareOrSchool ? facts?.communityArea : undefined);
  const { data: childcareCapacityZipData, isLoading: isLoadingCapacityZip, isError: isChildcareCapacityZipError, refetch: refetchChildcareCapacityZip } = useChildcareCapacityZip(isDaycareOrSchool ? facts?.zipCode : undefined);

  // Grocery hooks - fetch when Grocery Store project use is selected (with lat/lon for distance)
  const isGrocery = selectedProjectType === 'Grocery Store';
  const { data: groceryData, isLoading: isLoadingGrocery, isError: isGroceryError, refetch: refetchGrocery } = useGroceryAccess(isGrocery ? facts?.zipCode : undefined, facts?.lat, facts?.lon);
  const { data: communityGroceryData, isLoading: isLoadingCommunityGrocery, isError: isCommunityGroceryError, refetch: refetchCommunityGrocery } = useCommunityAreaGroceryAccess(isGrocery ? facts?.communityArea : undefined, facts?.lat, facts?.lon);

  // GIS returns sentinel strings ('Not in TIF District', 'Data not configured') instead of
  // null when the parcel isn't in a TIF — treat those as "no TIF" everywhere downstream.
  const tifDistrictName: string | null =
    facts?.tifName && !['Not in TIF District', 'Data not configured', "Couldn't check"].includes(facts.tifName)
      ? facts.tifName
      : null;

  const { data: sbifData, isLoading: isLoadingSbif } = useSbifEligibility(facts?.tifName);
  const { data: nmtcData, isLoading: isLoadingNmtc } = useNmtcEligibility(facts?.lat, facts?.lon);
  const { data: mmrpData, isLoading: isLoadingMmrp } = useMmrpEligibility(facts?.lat, facts?.lon);
  const { data: hubzoneData, isLoading: isLoadingHubzone } = useHubZoneEligibility(facts?.lat, facts?.lon);
  const { data: qctData, isLoading: isLoadingQct } = useQctEligibility(facts?.lat, facts?.lon);
  const { data: chaOpportunityData, isLoading: isLoadingChaOpportunity } = useChaOpportunityArea(facts?.tractGeoid);
  const { data: locationIncentivesData, isLoading: isLoadingLocationIncentives } = useLocationIncentives(facts?.lat, facts?.lon);
  const nofEligible = locationIncentivesData?.nofEligibleArea?.inEligibleArea ?? false;
  const { data: transitData, isLoading: isLoadingTransit } = useTransitProximity(facts?.lat, facts?.lon);
  const { data: trafficData, isLoading: isLoadingTraffic } = useTrafficCount(facts?.lat, facts?.lon);
  const { data: lodesData, isLoading: isLoadingLodes } = useLodesData(facts?.tractGeoid);
  const closest2CtaRail = transitData?.ctaRail?.slice(0, 2) || [];
  const { data: ctaRidershipData, isLoading: isLoadingRidership } = useCtaRidership(
    closest2CtaRail.length > 0 ? closest2CtaRail : undefined
  );

  const ctaLineColorMap: Record<string, { hex: string; bg: string; text: string; border: string; darkBg: string; darkText: string; darkBorder: string }> = {
    'Red':    { hex: '#c60c30', bg: 'bg-secondary', text: 'text-foreground', border: 'border-border', darkBg: '', darkText: '', darkBorder: '' },
    'Blue':   { hex: '#00a1de', bg: 'bg-secondary', text: 'text-foreground', border: 'border-border', darkBg: '', darkText: '', darkBorder: '' },
    'Brown':  { hex: '#62361b', bg: 'bg-secondary', text: 'text-foreground', border: 'border-border', darkBg: '', darkText: '', darkBorder: '' },
    'Green':  { hex: '#009b3a', bg: 'bg-secondary', text: 'text-foreground', border: 'border-border', darkBg: '', darkText: '', darkBorder: '' },
    'Orange': { hex: '#f9461c', bg: 'bg-secondary', text: 'text-foreground', border: 'border-border', darkBg: '', darkText: '', darkBorder: '' },
    'Pink':   { hex: '#e27ea6', bg: 'bg-secondary', text: 'text-foreground', border: 'border-border', darkBg: '', darkText: '', darkBorder: '' },
    'Purple': { hex: '#522398', bg: 'bg-secondary', text: 'text-foreground', border: 'border-border', darkBg: '', darkText: '', darkBorder: '' },
    'Yellow': { hex: '#f9e300', bg: 'bg-secondary', text: 'text-foreground', border: 'border-border', darkBg: '', darkText: '', darkBorder: '' },
  };
  const defaultLineColor = { hex: '#6b7280', bg: 'bg-secondary', text: 'text-foreground', border: 'border-border', darkBg: '', darkText: '', darkBorder: '' };

  const metraLineColorMap: Record<string, { hex: string }> = {
    'Burlington Northern':      { hex: '#29C233' },
    'Heritage Corridor':        { hex: '#550E0C' },
    'Milwaukee North':          { hex: '#CC5500' },
    'Milwaukee West':           { hex: '#F1AD0E' },
    'Metra Electric':           { hex: '#EB5C00' },
    'North Central Service':    { hex: '#9785BC' },
    'Rock Island':              { hex: '#E02400' },
    'Southwest Service':        { hex: '#0042A8' },
    'Union Pacific North':      { hex: '#008000' },
    'Union Pacific Northwest':  { hex: '#D4A800' },
    'Union Pacific West':       { hex: '#FE8D81' },
  };
  const defaultMetraHex = '#6B21A8';

  const getMetraRouteHex = (route: string): string => {
    return metraLineColorMap[route]?.hex || defaultMetraHex;
  };
  const getMetraGradientStyle = (routes: string[], opacity = 0.12) => {
    const hexColors = routes.map(r => getMetraRouteHex(r));
    if (hexColors.length === 0) return {};
    if (hexColors.length === 1) return { backgroundColor: `${hexColors[0]}${Math.round(opacity * 255).toString(16).padStart(2, '0')}` };
    const stops = hexColors.map((c, i) => {
      const start = (i / hexColors.length) * 100;
      const end = ((i + 1) / hexColors.length) * 100;
      return `${c}${Math.round(opacity * 255).toString(16).padStart(2, '0')} ${start}%, ${c}${Math.round(opacity * 255).toString(16).padStart(2, '0')} ${end}%`;
    }).join(', ');
    return { background: `linear-gradient(to right, ${stops})` };
  };
  const getMetraPrimaryColor = (routes: string[]) => {
    if (!routes.length) return defaultMetraHex;
    return getMetraRouteHex(routes[0]);
  };

  const getStationLineColor = (stationId: string) => {
    const railStop = closest2CtaRail.find((s: any) => s.stationId === stationId);
    if (!railStop?.routes?.length) return defaultLineColor;
    const lineName = railStop.routes[0].replace(/ Line$/i, '');
    return ctaLineColorMap[lineName] || defaultLineColor;
  };

  const getRouteHexColors = (routes: string[]) => {
    return routes.map(r => {
      const name = r.replace(/ Line$/i, '');
      return ctaLineColorMap[name]?.hex || '#6b7280';
    });
  };
  const getRouteGradientStyle = (routes: string[], opacity = 0.12) => {
    const hexColors = getRouteHexColors(routes);
    if (hexColors.length === 0) return {};
    if (hexColors.length === 1) return { backgroundColor: `${hexColors[0]}${Math.round(opacity * 255).toString(16).padStart(2, '0')}` };
    const stops = hexColors.map((c, i) => {
      const start = (i / hexColors.length) * 100;
      const end = ((i + 1) / hexColors.length) * 100;
      return `${c}${Math.round(opacity * 255).toString(16).padStart(2, '0')} ${start}%, ${c}${Math.round(opacity * 255).toString(16).padStart(2, '0')} ${end}%`;
    }).join(', ');
    return { background: `linear-gradient(to right, ${stops})` };
  };
  const getRoutePrimaryColor = (routes: string[]) => {
    if (!routes.length) return '#6b7280';
    const name = routes[0].replace(/ Line$/i, '');
    return ctaLineColorMap[name]?.hex || '#6b7280';
  };
  const nearbyBusRouteNumbers = (() => {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const stop of (transitData?.ctaBus || [])) {
      const match = stop.routes?.[0]?.match(/^(X?\d+[A-Z]?)/i);
      const num = match ? match[1].toUpperCase() : null;
      if (num && !seen.has(num)) {
        seen.add(num);
        result.push(num);
        if (result.length >= 2) break;
      }
    }
    return result.length > 0 ? result : undefined;
  })();
  const { data: ctaBusRidershipData, isLoading: isLoadingBusRidership } = useCtaBusRidership(nearbyBusRouteNumbers);
  const nearestMetraStopName = transitData?.metra?.[0]?.stopName ?? null;
  const { data: metraRidershipData, isLoading: isLoadingMetraRidership } = useMetraRidership(nearestMetraStopName);
  const { data: metraLineData } = useMetraLineRidership(!!nearestMetraStopName);
  const { data: todData, isLoading: isLoadingTOD } = useTODStatus(facts?.lat, facts?.lon);

  // These labels derive from live transit hooks, so they must be initialized
  // after every transit loading/data value above has been declared.
  const transitSubsections = buildSubsectionNumbers([
    ['glance', !!transitData],
    ['ctaRail', !!transitData?.ctaRail?.length],
    ['ctaRidership', !!transitData?.ctaRail?.length && !isLoadingRidership],
    ['metra', !!transitData?.metra?.length],
    ['ctaBus', !!transitData?.ctaBus?.length],
    ['ctaBusRidership', !!transitData?.ctaBus?.length && !isLoadingBusRidership],
    ['traffic', !!trafficData && !isLoadingTraffic],
  ]);

  // ── Linked takeaway jump chips: anchor id → display label + collapsible opener ──
  const jumpTargets: Record<string, { label: string; open?: () => void }> = {
    'ptax-bill': { label: 'Tax Bill' },
    'ptax-assess': { label: 'Assessed Value', open: () => setAccOpen((m) => ({ ...m, propertyTax: true })) },
    'ptax-exempt': { label: 'Exemptions', open: () => setAccOpen((m) => ({ ...m, propertyTax: true })) },
    'ptax-appeal': { label: 'Appeal History', open: () => setAccOpen((m) => ({ ...m, propertyTax: true })) },
    'far-analysis': { label: 'FAR Analysis', open: () => setSectionOpen('farAnalysis', true) },
    'section-rentcast': { label: 'Rental Market', open: () => setSectionOpen('rentcast', true) },
    'section-airbnb': { label: 'Short-Term Rental', open: () => setSectionOpen('airbnb', true) },
    'crime-breakdown': { label: subsectionJumpLabel('crime', 1, 'Around this address') },
    'crime-area-ranking': { label: subsectionJumpLabel('crime', 2, 'Community area') },
    'transit-glance': { label: subsectionJumpLabel('transit', 1, 'Closest Mode of Transport') },
    'transit-ridership': {
      label: transitSubsections.ctaRidership
        ? subsectionJumpLabel('transit', transitSubsections.ctaRidership, 'CTA L Ridership')
        : 'CTA L Ridership',
      open: () => setSectionOpen('ctaRidership', true),
    },
    'print-section-schools-daycare': { label: 'Schools & Day Care' },
    'hmda-lenders': { label: 'Lenders', open: () => setSectionOpen('hmdaStats', true) },
  };
  const jumpTo = useCallback((id: string) => {
    jumpTargets[id]?.open?.();
    // opens the enclosing accordion row (rows default closed), then scrolls
    revealAnchor(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setSectionOpen]);
  const renderJump = (id: string | undefined) => {
    if (!id || !jumpTargets[id]) return null;
    return (
      <button type="button" className="crm-jump" data-testid={`jump-${id}`} onClick={(e) => { e.stopPropagation(); jumpTo(id); }}>
        {jumpTargets[id].label}
        <svg viewBox="0 0 24 24" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>
      </button>
    );
  };

  // selectedProjectCategory must be declared before the useEffect below that references it in its CDG eligibility IIFE
  const selectedProjectCategory = selectedProjectType && businessUsesData?.uses
    ? businessUsesData.uses.find((u: any) => u.name === selectedProjectType)?.category || null
    : null;
  const isCommercialProjectType = selectedProjectCategory !== null && selectedProjectCategory !== 'Residential';


  // Keep incentive eligibility ref current so handlePrint can exclude non-eligible sections
  useEffect(() => {
    incentiveEligibilityRef.current = {
      tod: todData?.inTOD ?? false,
      sbif: sbifData?.sbif?.authorized ?? false,
      nmtc: nmtcData?.eligible ?? false,
      mmrp: mmrpData?.inMmrpZone ?? false,
      'enterprise-zone': locationIncentivesData?.enterpriseZone?.inZone ?? false,
      nof: nofEligible,
      'invest-sw': false,
      'hubzone': hubzoneData?.eligible ?? false,
      'qct': qctData?.eligible ?? false,
      'cha-opportunity': chaOpportunityData?.isOpportunityArea ?? false,
      'class6b': !!(facts?.zoning?.toUpperCase().startsWith('M') || facts?.zoning?.toUpperCase().startsWith('PMD')),
      'class7': !!(tifDistrictName || locationIncentivesData?.enterpriseZone?.inZone),
      'cdg': (() => {
        const z = facts?.zoning?.toUpperCase() ?? '';
        const zl = z.charAt(0);
        if (['B','C','D'].includes(zl) || z.startsWith('M1') || z.startsWith('PMD')) return true;
        if (z.startsWith('M2') || z.startsWith('M3')) return true;
        if (selectedProjectCategory && selectedProjectCategory !== 'Residential') return true;
        return false;
      })(),
      adu: !!(facts?.aduZone),
    };
  }, [todData, sbifData, nmtcData, mmrpData, locationIncentivesData, nofEligible, hubzoneData, qctData, chaOpportunityData, facts?.zoning, facts?.tifName, selectedProjectCategory, facts?.aduZone]);

  // Business location hooks - fetch when relevant project use is selected
  const isGasStation = selectedProjectType === 'Gas Station';
  const isAutoRepair = selectedProjectType === 'Auto Repair Shop';
  const isAutoBody = selectedProjectType === 'Auto Body Shop';
  const isAutoService = isGasStation || isAutoRepair || isAutoBody;
  const hasAutoOwnershipPanel = isAutoRepair || isAutoBody;
  const hasEVRegistrationPanel = isAutoService;
  const isHotel = selectedProjectType === 'Hotel';
  const isRestaurant = selectedProjectType === 'Restaurant (No Liquor)' || selectedProjectType === 'Restaurant (With Liquor)';
  const isCoffeeShop = selectedProjectType === 'Coffee Shop / Cafe';
  const isBar = selectedProjectType === 'Bar / Tavern';
  const isCannabis = selectedProjectType === 'Cannabis Dispensary';
  const isSeniorCare = selectedProjectType === 'Senior Care Facility' ||
    selectedProjectType === 'Assisted Living (Elderly Custodial Care)' ||
    selectedProjectType === 'Nursing Home / Skilled Nursing Care' ||
    selectedProjectType === 'Home Health Agency';
  const hasSchoolCcap = isDaycareOrSchool && !isDaycare && !!(childcareCapacityZipData || childcareCapacityData);
  const projectUseSubsections = buildSubsectionNumbers([
    ["childcareAccess", isDaycareOrSchool && !isDaycare],
    ["childcareDemographics", isDaycareOrSchool && !isDaycare && !!(childcareEnhancedZipData || childcareEnhancedData)],
    ["parentsLabor", isDaycareOrSchool && !isDaycare && !!(childcareEnhancedZipData || childcareEnhancedData)],
    ["daycareEstimator", isDaycareOrSchool && !isDaycare && !!(childcareData || communityChildcareData)],
    ["siteDetails", isDaycareOrSchool && !isDaycare],
    ["ccap", hasSchoolCcap],
    ["google", !isDaycare && !!selectedProjectType],
    ["grocery", isGrocery],
    ["groceryLicenses", isGrocery],
    ["vehicle", hasAutoOwnershipPanel],
    ["seniors", isSeniorCare],
    ["gasStations", isGasStation],
    ["evRegistrations", hasEVRegistrationPanel],
    ["evStations", isGasStation],
    ["hotels", isHotel],
    ["restaurants", isRestaurant],
    ["coffee", isCoffeeShop],
    ["bars", isBar],
    ["cannabis", isCannabis],
  ]);

  const { data: evStationsData, isLoading: isLoadingEvStations, isError: isEvStationsError, refetch: refetchEvStations } = useEvStations(facts?.lat, facts?.lon, isGasStation);
  const { data: gasStationsData, isLoading: isLoadingGasStations } = useGasStations(facts?.lat, facts?.lon, isGasStation);
  const { data: hotelsData, isLoading: isLoadingHotels, isError: isHotelsError, refetch: refetchHotels } = useHotels(facts?.lat, facts?.lon, isHotel);
  const { data: restaurantsData, isLoading: isLoadingRestaurants, isError: isRestaurantsError, refetch: refetchRestaurants } = useRestaurants(facts?.lat, facts?.lon, isRestaurant);
  const { data: coffeeShopsData, isLoading: isLoadingCoffeeShops, isError: isCoffeeShopsError, refetch: refetchCoffeeShops } = useCoffeeShops(facts?.lat, facts?.lon, isCoffeeShop);
  const { data: barsData, isLoading: isLoadingBars } = useBars(facts?.lat, facts?.lon, isBar);
  const { data: nearbyDayCaresData, isLoading: isLoadingNearbyDayCares, isError: isNearbyDayCaresError, refetch: refetchNearbyDayCares } = useNearbyDayCares(facts?.lat, facts?.lon, isDaycare);
  const { data: evRegistrationsData, isLoading: isLoadingEvRegistrations, isError: isEvRegistrationsError, refetch: refetchEvRegistrations } = useEVRegistrations(facts?.zipCode, hasEVRegistrationPanel);

  // Cannabis dispensary data - uses ZIP code
  const { data: cannabisData, isLoading: isLoadingCannabis } = useCannabisDispensariesByZip(
    isCannabis ? facts?.zipCode : undefined,
    isCannabis
  );

  const countyRecords = useReportCountyRecords(
    run?.address,
    facts?.lat,
    facts?.lon,
    submittedPin,
    facts?.city,
    geocode.isPending || (geocode.isIdle && isReportUnlocked),
  );
  const isLoadingPinLookup = countyRecords.isLoadingPin;
  const pinLookupData = countyRecords.lookupData;
  const { data: propertyTaxData, isLoading: isLoadingPropertyTax } = countyRecords.propertyTax;
  const refreshPropertyTax = useRefreshPropertyTax();
  const retryCountyLookup = () => {
    if (countyRecords.state.retry === "tax") void countyRecords.propertyTax.refetch();
    else void countyRecords.pinLookup.refetch();
  };

  const { data: proximityResponse, isLoading: isLoadingProximity } = useProximityData(pinLookupData?.pin);
  const proximityData = proximityResponse?.found ? proximityResponse.data : null;

  // Component-scope bedroom-per-unit inference — drives highlights in rental table, Airbnb, and summary
  const compInferredBedroomsPerUnit: number | null = (() => {
    const unitCount = countyUnits(propertyTaxData, pinLookupData)?.dwellings ?? listingUnits(listingSnapshot, listingData);
    if (!unitCount) return null;
    if (listingData?.unitTypes && (listingData.unitTypes as any[]).length > 0) {
      const brs = (listingData.unitTypes as any[]).filter((u:any) => u.bedrooms != null).map((u:any) => Number(u.bedrooms));
      if (brs.length > 0) return Math.round(brs.reduce((a:number,b:number) => a+b, 0) / brs.length);
    }
    if (pinLookupData?.characteristicsData?.bedrooms)
      return Math.round(Number(pinLookupData.characteristicsData.bedrooms) / unitCount);
    return null;
  })();

  // Use the most recent arm's-length sale buyer name to trigger the lien/recorder search.
  // The recorder scraper extracts the true current owner from the most recent deed grantee
  // and stores it in lienData.ownerName, which we prefer for display and owner lien searches.
  const saleHistoryBuyerName = pinLookupData?.saleHistory?.[0]?.buyerName || null;
  const { data: lienData, isLoading: isLoadingLiens, isFetching: isFetchingLiens } = useLienSearch(submittedPin || countyRecords.pin, saleHistoryBuyerName, facts?.city);
  const isCheckingTitle = ((isLoadingFacts || isLoadingPinLookup || isLoadingLiens || isFetchingLiens
    || (!submittedPin && !!pinLookupData?.pin))
    && (!lienData || !!lienData.searchFailed)) || !!lienData?.detailsPending;
  // Prefer the recorder-determined owner name (deed grantee); fall back to sale history
  const derivedOwnerName = lienData?.ownerName || saleHistoryBuyerName;
  // Distress resolution — a GENUINE sale (Sales section, quit-claims excluded)
  // recorded after a lis pendens/foreclosure clears it from title. ONE resolved
  // state feeds the headline, the section chip, and the KPI so they can't disagree.
  // Debt Snapshot (Stage 3): resolved lien stack + AI takeaway generated from the SAME snap.
  // Auto-build once when the recorder index is in and no resolved snapshot exists yet.
  const buildDebtSnap = useBuildDebtSnapshot(submittedPin);
  const { data: debtSnapRec, isFetched: debtSnapFetched, isError: debtSnapReadFailed,
    error: debtSnapReadError, refetch: refetchDebtSnap } = useDebtSnapshot(submittedPin, buildDebtSnap.submittedAt);
  const lienDistress = useMemo(() => {
    const sales = pinLookupData?.saleHistory ?? [];
    const opts = { mortgages: lienData?.mortgages ?? [], currentOwner: derivedOwnerName };
    const lis = resolveDistress(lienData?.litigation ?? [], sales, opts);
    // staleYears: 2 mirrors the long-standing foreclosure staleness heuristic
    // (assessor sale history can miss judicial transfers, so a hard "no sale →
    // active forever" rule would false-alarm on decades-old filings)
    const fc = resolveDistress(lienData?.foreclosures ?? [], sales, { ...opts, staleYears: 2 });
    // Same list and same count as the Ownership & Title section.
    const snap = isCurrentDebtSnapshot(debtSnapRec?.snap) ? debtSnapRec!.snap : null;
    const claims = mergePropertyClaims(lienData, snap, sales);
    const liens = { activeCount: countOpenPropertyLiens(lienData, snap, sales),
      verifyCount: claims.filter(claim => !claim.isReleased && !isOpenClaim(claim)).length };
    return { lis, fc, liens, hasForeclosureActive: fc.activeCount > 0 };
  }, [lienData, pinLookupData?.saleHistory, derivedOwnerName, debtSnapRec]);
  const debtSnapAttemptedRef = useRef<string | null>(null);
  const primaryDocNos = (pinLookupData?.saleHistory ?? []).map(s => s.docNo).filter(Boolean);
  const legalDescriptionPins = lienData?.legalDescriptionPins ?? [];
  const { data: relatedParcelsData, isLoading: relatedParcelsLoading } = useRelatedParcels(
    run?.address,
    submittedPin,
    derivedOwnerName,
    primaryDocNos.length > 0 ? primaryDocNos : undefined,
    legalDescriptionPins.length > 0 ? legalDescriptionPins : undefined
  );
  const relatedParcels = relatedParcelsData?.relatedParcels ?? [];
  // Proven Sale History derivation carried forward from the retired legacy block:
  // CCAO+Recorder dedupe (by doc or amount ±45 days), truncated-price correction,
  // timezone-safe YYYY / YYYY-MM / YYYY-MM-DD parsing, approx-date flags, seller/buyer/
  // deed/doc provenance, shared-deed flag, non-arm's-length flags, and the sorted journey.
  const saleDerivation = useMemo(
    () => deriveSaleHistory({ pinLookupData, lienData, relatedParcels }),
    [pinLookupData, lienData, relatedParcels],
  );
  const debtBuildInputs = () => ({
    estimatedValue: pinLookupData?.commercialData?.marketValue || null,
    isCommercial: zoningInfo?.category ? zoningInfo.category !== 'residential' : null,
    coParcels: relatedParcels.map(rp => ({ pin: (rp.pin || '').replace(/\D/g, '') }))
      .filter(c => c.pin.length === 14),
  });
  const retryDebtTimeline = async () => {
    if (buildDebtSnap.isPending) return;
    debtSnapAttemptedRef.current = debtTimelineAttemptKey(submittedPin || "", lienData?.scrapedAt);
    // Recover a completed shared snapshot before starting any paid work again.
    const saved = await refetchDebtSnap();
    if (saved.isError) return;
    if (isCurrentDebtSnapshot(saved.data?.snap) && saved.data?.updatedAt
      && (!lienData?.scrapedAt || Date.parse(saved.data.updatedAt) >= Date.parse(lienData.scrapedAt))) return;
    buildDebtSnap.mutate(debtBuildInputs());
  };
  useEffect(() => {
    const normalizedPin = (submittedPin ?? '').replace(/\D/g, '');
    if (normalizedPin.length !== 14 || facts?.city === 'philadelphia') return;
    if (!debtSnapFetched || debtSnapReadFailed || buildDebtSnap.isPending) return;
    if (!lienData || lienData.detailsPending || !(lienData.documents?.length > 0)) return;
    // Rebuild when no snapshot exists yet OR the recorder index has been
    // re-scraped since the snapshot was built (new docs → new hash → the server
    // regenerates; unchanged docs → cheap cache hit, no LLM call).
    const recordStale = !!(debtSnapRec && lienData.scrapedAt && (debtSnapRec as any).updatedAt
      && new Date(lienData.scrapedAt).getTime() > new Date((debtSnapRec as any).updatedAt).getTime());
    const snapshotSchemaIsCurrent = isCurrentDebtSnapshot(debtSnapRec?.snap);
    if (debtSnapRec && !recordStale && snapshotSchemaIsCurrent) return;
    // Don't consume the per-pin attempt before the related-parcels lookup
    // settles — otherwise blanket detection routinely misses its co-parcel
    // evidence for the mount. (Disabled query ⇒ isLoading false ⇒ proceeds.)
    if (relatedParcelsLoading) return;
    const attemptKey = debtTimelineAttemptKey(normalizedPin, lienData.scrapedAt);
    if (debtSnapAttemptedRef.current === attemptKey) return;
    debtSnapAttemptedRef.current = attemptKey;
    buildDebtSnap.mutate(debtBuildInputs());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submittedPin, debtSnapFetched, debtSnapReadFailed, debtSnapRec, lienData, facts?.city, relatedParcelsData, relatedParcelsLoading]);

  // Landmark check covers primary parcel and all co-parcels in the assembled site
  const coParcelAddresses = relatedParcels.map(rp => rp.formattedAddress).filter(Boolean);
  const { data: landmarkData, isLoading: isLoadingLandmark } = useLandmarkStatus(
    facts?.lat,
    facts?.lon,
    run?.address,
    coParcelAddresses.length > 0 ? coParcelAddresses : undefined,
  );
  const primaryLandmarkData = landmarkData?.foundOnCoParcel ? null : landmarkData;
  const landmarkIsRelevant = !!(landmarkData?.isLandmark || landmarkData?.isLandmarkDistrict);

  const coParcel = relatedParcels[0] || null;
  const coParcelPin = coParcel?.pin || null;
  const coParcelAddress = coParcel?.formattedAddress || null;

  // Building permits and violations - uses combined hook to check all associated addresses
  // Include the subject PIN (for multi-address parcels like 2819/2821 on one PIN) plus co-parcel PINs
  const associatedPins = Array.from(new Set([
    ...(pinLookupData?.pin ? [pinLookupData.pin.trim()] : []),
    ...(pinLookupData?.commercialData?.pins
      ? pinLookupData.commercialData.pins.split(',').map((p: string) => p.trim()).filter(Boolean)
      : []),
    ...(coParcelPin ? [coParcelPin.trim()] : []),
  ]));
  const { data: combinedPermitViolations, isLoading: isLoadingPermitsViolations } = useCombinedPermitViolations(
    run?.address,
    associatedPins,
    facts?.city
  );
  const permitsData = combinedPermitViolations?.permits || null;
  const violationsData = combinedPermitViolations?.violations || null;

  // One count of homes for incentives, projections and the listing check. A nearest-parcel match is another building.
  const unitInputs = {
    chosen: run?.manualUnits,
    county: pinLookupData?.source === "geo_fallback" || pinLookupData?.source === "address_neighbor" ? null : countyUnits(propertyTaxData, pinLookupData),
    listing: listingUnits(listingSnapshot, listingData),
    listingDate: listingSnapshot?.listedDate ?? null,
    permits: permitsAt([run?.address, pinLookupData?.source === "address_matcher" ? pinLookupData.filedAs : null], permitsData),
  };
  const homes = propertyUnits(unitInputs);

  // Config-driven incentives checker (runs after landmark data is available)
  const isCondoUnit = (pinLookupData?.characteristicsData as any)?.isCondo === true
    || /^299$/.test(String(propertyTaxData?.propertyClass || pinLookupData?.characteristicsData?.propertyClass || "").replace(/\D/g, ""));
  const assessorClass: string | null = String(propertyTaxData?.propertyClass || pinLookupData?.characteristicsData?.propertyClass || '') || null;
  const { data: incentivesData, isLoading: isLoadingIncentives } = useIncentivesCheck(
    facts?.lat, facts?.lon,
    selectedProjectCategory, selectedProjectType,
    landmarkData?.isLandmarkDistrict ?? false,
    facts?.tractGeoid, facts?.zipCode,
    facts?.zoning ?? null,
    homes.count,
    run?.lastRole,
    run?.lastTransactionType,
    isCondoUnit,
    assessorClass
  );

  // ── Location incentives: single availability→type hierarchy (rebuild) ──
  // state: 0 = likely relevant, 1 = needs confirmation, 3 = not applicable.
  // This maps the SAME eligibility results the sections already compute — do not invent new conclusions here.
  // SBIF: selected project use is on SomerCor's ineligible-use list → not applicable regardless of TIF status
  const sbifIneligibleUse = !!selectedProjectType && SBIF_INELIGIBLE_PROJECT_TYPES.includes(selectedProjectType);

  const incMeta = (() => {
    const zUp = facts?.zoning?.toUpperCase() ?? '';
    const ezIn = locationIncentivesData?.enterpriseZone?.inZone ?? false;
    // CDG eligibility (mirrors the CDG section logic)
    const zl = zUp.charAt(0);
    const cdgCommZoning = ['B','C','D'].includes(zl);
    const cdgLightInd = zUp.startsWith('M1') || zUp.startsWith('PMD');
    const cdgHeavyInd = zUp.startsWith('M2') || zUp.startsWith('M3');
    const isCdgCultural = ['Cultural Exhibit / Library / Museum','Movie Theater','Performing Arts Venue / Live Theater'].includes(selectedProjectType ?? '');
    const isCdgHealthcare = selectedProjectCategory === 'Commercial - Medical' || ['Hospital','Assisted Living (Elderly Custodial Care)','Nursing Home / Skilled Nursing Care','Residential Care Home'].includes(selectedProjectType ?? '');
    const isCdgSocialService = ['Day Care Center','Emergency Shelter','Domestic Violence Residence / Shelter','Community Center / Recreation Building','Interim Housing','Residential Support Services'].includes(selectedProjectType ?? '');
    const isCdgIndustrial = selectedProjectCategory === 'Industrial';
    const isCdgCommercial = !!(selectedProjectCategory?.startsWith('Commercial') || selectedProjectCategory === 'Vehicular');
    let cdgSmall = false, cdgMedLarge = false;
    if (cdgCommZoning || cdgLightInd) { cdgSmall = true; cdgMedLarge = true; }
    else if (cdgHeavyInd) { cdgMedLarge = true; }
    else if (zl !== 'R' || isCommercialProjectType) { cdgSmall = isCdgCommercial; cdgMedLarge = isCommercialProjectType; }
    if (isCdgCultural || isCdgHealthcare || isCdgSocialService) { cdgSmall = false; if (!cdgMedLarge) cdgMedLarge = true; }
    if (isCdgIndustrial && !cdgLightInd && !cdgCommZoning) { cdgSmall = false; cdgMedLarge = true; }
    if (selectedProjectCategory === 'Residential' && !cdgCommZoning && !cdgLightInd && !cdgHeavyInd) { cdgSmall = false; cdgMedLarge = false; }
    const cdgEligible = cdgSmall || cdgMedLarge;

    type IncState = 0 | 1 | 3;
    // type: 1 Property Tax · 2 Financing & Investor Credits · 3 Grants & Direct Funding · 4 Zoning & Development Rights
    const m: Record<string, { state: IncState; type: 1 | 2 | 3 | 4; idx: number; badge: string; show: boolean }> = {
      'enterprise-zone': { state: ezIn ? 0 : 3, type: 1, idx: 1, badge: ezIn ? 'In Enterprise Zone' : 'Not in Zone', show: true },
      'class6b': { state: (zUp.startsWith('M') || zUp.startsWith('PMD')) ? 1 : 3, type: 1, idx: 2, badge: (zUp.startsWith('M') || zUp.startsWith('PMD')) ? 'Zoning Match — Verify' : 'Not Eligible', show: true },
      'class7': { state: (!!tifDistrictName || ezIn) ? 1 : 3, type: 1, idx: 3, badge: (!!tifDistrictName || ezIn) ? 'In Qualifying Zone' : 'Not Eligible', show: isCommercialProjectType },
      'nmtc': {
        state: nmtcPresentation(nmtcData).state,
        type: 2, idx: 1,
        badge: nmtcPresentation(nmtcData).badge,
        show: true,
      },
      'opportunity-zone': { state: facts?.opportunityZone ? 0 : facts?.opportunityZone == null ? 1 : 3, type: 2, idx: 2, badge: facts?.opportunityZone ? 'In Opportunity Zone' : facts?.opportunityZone == null ? "Couldn't Check" : 'Not in Zone', show: true },
      'qct': { state: qctData?.status === 'yes' ? 0 : qctData?.status === 'no' ? 3 : 1, type: 2, idx: 3, badge: qctData?.status === 'yes' ? 'QCT Tract' : qctData?.status === 'no' ? 'Not in a QCT' : "Couldn't Check", show: !isCommercialProjectType },
      'hubzone': { state: hubzoneData?.status === 'yes' ? 0 : hubzoneData?.status === 'no' ? 3 : 1, type: 2, idx: 4, badge: hubzoneData?.status === 'yes' ? 'Eligible Tract' : hubzoneData?.status === 'no' ? 'Not in Zone' : "Couldn't Check", show: isCommercialProjectType },
      'sbif': {
        // Ineligible use → NA. Otherwise: authorized TIF + known project use → likely relevant;
        // authorized TIF (or unverifiable list) without a project use → prompt user to select one.
        state: sbifIneligibleUse ? 3
          : !sbifData?.sbif?.authorized && sbifData?.sbif?.status !== 'unknown' ? 3
          : !selectedProjectType ? 1
          : sbifData?.sbif?.authorized ? 0 : 1,
        type: 3, idx: 1,
        badge: sbifIneligibleUse ? 'Ineligible Use'
          : !sbifData?.sbif?.authorized && sbifData?.sbif?.status !== 'unknown' ? 'Not Eligible'
          : !selectedProjectType ? 'Select Project Use'
          : sbifData?.sbif?.authorized ? 'Authorized · TIF Open' : "Couldn't Check",
        show: true,
      },
      'tif': { state: tifDistrictName ? 0 : facts?.tifName === "Couldn't check" ? 1 : 3, type: 3, idx: 2, badge: tifDistrictName ? 'In TIF District' : facts?.tifName === "Couldn't check" ? "Couldn't Check" : 'No TIF District', show: true },
      'nof': { state: nofEligible ? 0 : 3, type: 3, idx: 3, badge: nofEligible ? 'Eligible Area' : 'Not Eligible', show: true },
      'invest-sw': { state: 3, type: 3, idx: 4, badge: 'Retired by the City', show: true },
      'cdg': { state: cdgEligible ? 1 : 3, type: 3, idx: 5, badge: cdgEligible ? 'Potentially Eligible' : 'Not Eligible', show: true },
      'tod': { state: todData?.inTOD ? 0 : todData?.unavailable ? 1 : 3, type: 4, idx: 1, badge: todData?.inTOD ? 'Transit-Served' : todData?.unavailable ? "Couldn't Check" : 'Not Transit-Served', show: true },
      'mmrp': { state: mmrpData?.inMmrpZone ? 0 : 3, type: 4, idx: 2, badge: mmrpData?.inMmrpZone ? 'Relevant · NHS Intake Closed' : 'Not in Zone', show: true },
      'cha-opportunity': { state: chaOpportunityData?.isOpportunityArea ? 0 : 3, type: 4, idx: 3, badge: chaOpportunityData?.isOpportunityArea ? 'Opportunity Area' : 'Not Designated', show: true },
      'adu': {
        state: facts?.aduZone === 'Zoning-Eligible' ? 0 : facts?.aduZone ? 1 : 3,
        type: 4, idx: 4,
        badge: facts?.aduZone === 'Zoning-Eligible' ? 'Eligible by Zoning' : facts?.aduZone ? `RS Area: ${facts.aduZone}` : 'Not Eligible',
        show: true,
      },
    };
    const purposeFor = (id: string) => incentivePurposeAdjustment(id, {
      role: run?.lastRole, transactionType: run?.lastTransactionType, isCondo: isCondoUnit,
      projectType: selectedProjectType, projectCategory: selectedProjectCategory,
      propertyClass: assessorClass, unitCount: homes.count,
    });
    for (const [id, item] of Object.entries(m)) {
      const adjustment = purposeFor(id);
      if (adjustment && (adjustment.state === 3 || item.state !== 3)) { item.state = adjustment.state; item.badge = adjustment.badge; }
    }
    const shown = Object.values(m).filter(p => p.show);
    // Config-driven checker programs share one lifecycle-filtered hierarchy.
    const checkerShown = visibleIncentives(incentivesData?.results).map(r => ({ state: checkerAvail(r) as IncState, type: checkerTypeGroup(r.category) }));
    const all = [...shown.map(p => ({ state: p.state, type: p.type as number })), ...checkerShown];
    const stateBase = (s: IncState) => (s === 0 ? 1000 : s === 1 ? 2000 : 3000);
    return {
      m,
      purposeNote: (id: string) => id === "invest-sw"
        ? "The City retired the INVEST South/West name and its program page is gone. Look at the Community Development Grant and Neighborhood Opportunity Fund instead."
        : id === "mmrp" && mmrpData?.inMmrpZone
        ? [purposeFor(id)?.note, MMRP_INTAKE_NOTICE].filter(Boolean).join(" ")
        : purposeFor(id)?.note,
      counts: {
        likely: all.filter(p => p.state === 0).length,
        confirm: all.filter(p => p.state === 1).length,
        na: all.filter(p => p.state === 3).length,
      },
      state: (id: string): IncState => m[id]?.state ?? 3,
      badge: (id: string) => m[id]?.badge ?? '',
      // Within Likely Relevant / Needs Confirmation, location-confirmed programs (strength 0)
      // rank above generic "potentially eligible" checker programs (strength 400 offset, applied
      // in IncentivesCheckerSection). Hand-built cards are all location-confirmed → strength 0.
      // Not Applicable keeps the legacy type*100 spacing because its type labels sit at 3100–3500.
      order: (id: string) => { const p = m[id]; if (!p) return 3999; return p.state === 3 ? 3000 + p.type * 100 + p.idx : stateBase(p.state) + p.type * 50 + p.idx; },
      // hidden: cards fold with their status group. NA stays 'hidden' in print too (print grouping
      // is handled separately); good/caution use 'ghide' which prints even when screen-collapsed.
      hiddenCls: (id: string, naOpen: boolean) => {
        const s = m[id]?.state ?? 3;
        if (s === 3) return naOpen ? '' : 'hidden';
        if (s === 0) return likelyIncOpen ? '' : 'ghide';
        return confirmIncOpen ? '' : 'ghide';
      },
      typeHas: (s: IncState, t: 1 | 2 | 3 | 4 | 5) => all.some(p => p.state === s && p.type === t),
    };
  })();

  // Determine which addresses in the assembled site fall within the landmark's address range
  const landmarkTaggedAddresses: string[] = (() => {
    if (!landmarkData?.isLandmark || !landmarkData.address) return [];
    const rangeMatch = landmarkData.address.match(/^(\d+)-(\d+)\s+([NSEW])\s+(.+?)(?:\s+AVE|\s+ST|\s+BLVD|\s+DR|\s+PL|\s+RD|\s+WAY|\s+CT|\s+LN)?$/i);
    const singleMatch = !rangeMatch && landmarkData.address.match(/^(\d+)\s+([NSEW])\s+(.+?)(?:\s+AVE|\s+ST|\s+BLVD|\s+DR|\s+PL|\s+RD|\s+WAY|\s+CT|\s+LN)?$/i);
    let low: number, high: number, dir: string, streetCore: string;
    if (rangeMatch) {
      low = parseInt(rangeMatch[1]); high = parseInt(rangeMatch[2]);
      dir = rangeMatch[3].toUpperCase(); streetCore = rangeMatch[4].toUpperCase().split(' ')[0];
    } else if (singleMatch) {
      low = high = parseInt(singleMatch[1]);
      dir = singleMatch[2].toUpperCase(); streetCore = singleMatch[3].toUpperCase().split(' ')[0];
    } else return [];
    const allSiteAddresses = [
      run?.address?.split(',')[0] || '',
      ...relatedParcels.map(rp => rp.formattedAddress),
    ];
    return allSiteAddresses.filter(addr => {
      const m = addr.toUpperCase().replace(/[.,]/g, '').match(/^(\d+)\s+([NSEW])\s+(\S+)/);
      if (!m) return false;
      const num = parseInt(m[1]);
      return num >= low && num <= high && m[2] === dir && m[3].startsWith(streetCore);
    });
  })();

  // Co-parcel derived variables (support first co-parcel only for now)
  const coParcelCurrentOwner = coParcel?.ownerName || null;

  // Co-parcel data hooks — enabled only when co-parcel is detected
  const { data: coParcelTaxData, isLoading: isLoadingCoParcelTax } = usePropertyTax(coParcelPin, facts?.city);
  const { data: coParcelLienData, isLoading: isLoadingCoParcelLiens } = useLienSearch(coParcelPin, coParcelCurrentOwner, facts?.city);
  // Fetch co-parcel commercial data (bldgSf, landSf) — the Assessor may file hotel/commercial data under the co-parcel address
  const { data: coParcelLookupData } = usePinLookup(coParcelAddress);
  // Prefer the Recorder-scraped owner name (deed grantee) over the Assessor buyer_name for display + lien searches
  const coParcelResolvedOwner = coParcelLienData?.ownerName || coParcelCurrentOwner;

  // ===== Companion Parcel / Assemblage detection (shared/assemblage.ts — pure, deterministic) =====
  // Trigger gate: shared acquisition (same deed doc) AND adjacency. Bare owner-name match never triggers.
  const assemblage = useMemo(() => {
    if (!coParcel || !submittedPin) return null;
    const subjAddr = (facts?.formattedAddress || run?.address || '').split(',')[0].trim();
    // Subject debt summary from the resolved Debt Snapshot (same source as the debt card)
    let subjDebt: string | null = null;
    const snap = (debtSnapRec as any)?.snap;
    const active = snap?.active as any[] | undefined;
    const subjectDebtScope: 'single_pin' | 'blanket' | 'unknown' = !snap
      ? 'unknown'
      : (active ?? []).some((m: any) => m?.blanket) ? 'blanket' : 'single_pin';
    if (active && active.length > 0) {
      const p = active[0];
      const lender = p.display_lender ?? p.lender ?? null;
      const amt = p.effective_amount ? `$${Number(p.effective_amount).toLocaleString('en-US')}` : null;
      subjDebt = [lender, amt].filter(Boolean).join(' ') || null;
      if (subjDebt && active.length > 1) subjDebt += ' + 2nd';
    } else if ((debtSnapRec as any)?.snap) {
      subjDebt = 'No active mortgage on record';
    }
    return detectAssemblage({
      subject: {
        pin: submittedPin,
        address: subjAddr,
        owner: derivedOwnerName || null,
        saleHistory: (pinLookupData?.saleHistory ?? []) as any,
        debtSummary: subjDebt,
      },
      coParcel: {
        pin: coParcel.pin,
        address: coParcel.formattedAddress,
        owner: coParcelResolvedOwner || null,
        saleHistory: (coParcel.saleHistory ?? []) as any,
        debtSummary: null, // debt stays PIN-scoped; companion is described, never aggregated
      },
      matchReason: coParcel.matchReason,
      zoning: facts?.zoning || null,
      combinedFrontageFt: null, // lot dimensions not available from the Assessor feed
      subjectDebtScope,
    });
  }, [coParcel, submittedPin, facts?.formattedAddress, facts?.zoning, run?.address, derivedOwnerName, pinLookupData?.saleHistory, coParcelResolvedOwner, debtSnapRec]);
  // Co-parcel story now lives inside Ownership & Title.
  const scrollToCompanionParcel = useCallback(() => {
    setAccHidden((m) => ({ ...m, ownership: false }));
    setAccOpen((m) => ({ ...m, ownership: true }));
    setTimeout(() => revealAnchor(document.getElementById('asmb-double-lot') ? 'asmb-double-lot' : 'section-ownership'), 100);
  }, [revealAnchor]);

  const { data: michelinData, isLoading: isLoadingMichelin, isError: isMichelinError } = useMichelinNearby(
    geocode.data?.lat,
    geocode.data?.lon
  );

  const { data: jbaData, isLoading: isLoadingJBA, isError: isJBAError } = useJBANearby(
    geocode.data?.lat,
    geocode.data?.lon
  );

  const { data: muralsData, isLoading: isLoadingMurals, isError: isMuralsError } = useMuralsNearby(
    geocode.data?.lat,
    geocode.data?.lon
  );

  const { data: artGalleriesData, isLoading: isLoadingArtGalleries, isError: isArtGalleriesError } = useNearbyArtGalleries(
    geocode.data?.lat,
    geocode.data?.lon
  );

  const { data: designatedLandmarksData, isLoading: isLoadingDesignatedLandmarks, isError: isDesignatedLandmarksError } = useDesignatedLandmarksNearby(
    geocode.data?.lat,
    geocode.data?.lon
  );

  // Auto-populate form fields with API data when manual data isn't set
  // Check property tax data first, then fall back to commercial data
  useEffect(() => {
    if (run) {
      // Only populate if manual data is not already set
      if (run.manualBuildingSqFt == null) {
        if (propertyTaxData?.buildingSquareFeet) {
          setManualBuildingSqFt(propertyTaxData.buildingSquareFeet.toString());
        } else if (pinLookupData?.commercialData?.bldgSf) {
          setManualBuildingSqFt(pinLookupData.commercialData.bldgSf.toString());
        }
      }
      if (run.manualLandSqFt == null) {
        if (propertyTaxData?.landSquareFeet != null) {
          setManualLandSqFt(propertyTaxData.landSquareFeet.toString());
        } else if (pinLookupData?.commercialData?.landSf != null) {
          setManualLandSqFt(pinLookupData.commercialData.landSf.toString());
        }
      }
      if (run.manualStories == null && propertyTaxData?.stories) {
        setManualStories(propertyTaxData.stories.toString());
      }
    }
  }, [propertyTaxData, pinLookupData?.commercialData, run?.id, run?.manualBuildingSqFt, run?.manualLandSqFt, run?.manualStories]);

  // Reset tax field when switching to a new report so fresh data always populates
  const autoFilledTaxes = useRef<string | null>(null);
  useEffect(() => {
    setValuationAnnualTaxes("");
    autoFilledTaxes.current = null;
  }, [run?.id]);

  // Auto-populate valuation annual taxes from most recent FULL tax year (both installments billed)
  // When co-parcel is present, combine both parcels' taxes for the most recent full year available
  useEffect(() => {
    const primary = lastFullBill(propertyTaxData);
    // Combine the same tax year for both parcels when it exists.
    const co = taxBillRows(coParcelTaxData).find(year => year.complete && year.year === primary?.year) ?? lastFullBill(coParcelTaxData);
    const combined = Math.round(primary?.billed ?? 0) + Math.round(co?.billed ?? 0);
    // The Treasurer's answer usually repeats the amount already filled in from the
    // Assessor. Leave the field alone then, so a figure typed meanwhile is kept.
    const key = `${run?.id}:${combined}`;
    if (combined > 0 && autoFilledTaxes.current !== key) {
      autoFilledTaxes.current = key;
      setValuationAnnualTaxes(formatNumberWithCommas(String(combined)));
    }
  }, [run?.id, propertyTaxData, coParcelTaxData]);

  // Auto-estimate annual insurance from building square footage:
  // Annual Insurance premium ≈ sq ft × $200 × 0.007. Only fills when the field
  // is empty so a user-entered value is never overwritten.
  useEffect(() => {
    setValuationAnnualInsurance("");
    setInsuranceEstimated(false);
  }, [run?.id]);

  useEffect(() => {
    if (valuationAnnualInsurance) return; // never overwrite a user-entered value
    const localSqFt = parseInt(manualBuildingSqFt) || 0;
    const sqFt = localSqFt || run?.manualBuildingSqFt || propertyTaxData?.buildingSquareFeet || pinLookupData?.commercialData?.bldgSf || 0;
    if (sqFt > 0) {
      setValuationAnnualInsurance(formatNumberWithCommas(String(Math.round(sqFt * 200 * 0.007))));
      setInsuranceEstimated(true);
    }
  }, [run?.id, valuationAnnualInsurance, manualBuildingSqFt, run?.manualBuildingSqFt, propertyTaxData?.buildingSquareFeet, pinLookupData?.commercialData?.bldgSf]);

  // Auto-fill gross income from listing data (total annual rent)
  useEffect(() => {
    if (listingData?.totalAnnualRent && listingData.totalAnnualRent > 0 && !valuationGrossIncome) {
      setValuationGrossIncome(formatNumberWithCommas(String(Math.round(listingData.totalAnnualRent))));
    }
  }, [listingData?.totalAnnualRent]);

  const wardNumber = facts?.ward ? parseInt(facts.ward, 10) : null;

  const isAduProjectType =
    selectedProjectType === 'Accessory Dwelling Unit (ADU)' ||
    selectedProjectType === 'Additional Dwelling Unit';
  const isPlannedDevelopment = /^PD(?:\d|\b|-)/i.test(facts?.zoning?.trim() || '');

  // For ADU types on RS zoning, override the compatibility result using the
  // pre-computed aduZone polygon lookup — RS is only permitted inside ADU-Allowed areas.
  const baseCompatibility = (() => {
    // PD permissions depend on the adopted ordinance; the generic use matrix
    // returns "special_use" for every PD use and is not a ZBA determination.
    if (isPlannedDevelopment) return null;
    if (!isAduProjectType || !compatibility) return compatibility;
    const zoning = facts?.zoning?.toUpperCase() || '';
    if (zoning.startsWith('RS')) {
      if (facts?.aduZone) {
        return {
          permission: 'permitted' as const,
          message: `ADU is permitted in the ${facts.aduZone} ADU-Allowed RS Area.`,
        };
      }
      return {
        permission: 'not_allowed' as const,
        message: `Accessory Dwelling Unit (ADU) is not permitted for RS zoning outside of a designated ADU-Allowed RS Area. A zoning change would be required.`,
      };
    }
    return compatibility;
  })();
  const effectiveCompatibility = baseCompatibility && selectedProjectType
    ? applySpecialDistricts(selectedProjectType, baseCompatibility, facts?.officialAreas?.lot) : null;

  // A rezoning cannot lift a special district's ban, so no filing history is shown for one.
  const requiresZoningChange = !!effectiveCompatibility && !effectiveCompatibility.prohibitedBy
    && !['permitted', 'conditional'].includes(effectiveCompatibility.permission);

  const { data: wardFilings, isError: isWardFilingsError } = useWardFilings(requiresZoningChange ? wardNumber : null);
  const { data: similarCases } = useSimilarCases(
    effectiveCompatibility?.permission === 'special_use' ? selectedProjectType : null, facts?.lat, facts?.lon,
  );

  // Census ACS three-tier demographics (tract + ZIP from Census Bureau API)
  const { data: censusACSData, isLoading: isLoadingCensusACS } = useCensusACS(
    facts?.tractGeoid,
    facts?.zipCode
  );

  // Election data hook
  const { data: electionData, isLoading: isLoadingElection } = useElectionData(facts?.communityArea);

  // Vehicle ownership hook - fetch when auto service project use is selected
  const { data: vehicleData, isLoading: isLoadingVehicle, isError: isVehicleError, refetch: refetchVehicle } = useVehicleOwnership(
    hasAutoOwnershipPanel ? facts?.communityArea : null
  );

  // Seniors data hooks - fetch only for senior care project uses (not daycare)
  const { data: seniorsData, isLoading: isLoadingSeniors, isError: isSeniorsError, refetch: refetchSeniors } = useSeniorsData(
    isSeniorCare ? facts?.communityArea : null
  );
  const { data: seniorsZipData, isLoading: isLoadingSeniorsZip, isError: isSeniorsZipError, refetch: refetchSeniorsZip } = useSeniorsZipData(
    isSeniorCare ? facts?.zipCode : null
  );

  // Language data hooks - fetch for all properties
  const { data: languageData, isLoading: isLoadingLanguage } = useLanguageData(facts?.communityArea);
  const { data: languageZipData, isLoading: isLoadingLanguageZip } = useLanguageZipData(facts?.zipCode);

  // Airbnb stats hook
  const { data: airbnbData, isLoading: isLoadingAirbnb } = useAirbnbStats(facts?.communityArea);
  // RentCast real-time rental market hook
  const { data: rentcastData, isLoading: isLoadingRentcast } = useRentcast(facts?.zipCode);
  // RentCast radius-based listings hook (within 0.75 miles of subject property)
  const { data: rentcastRadiusData, isLoading: isLoadingRentcastRadius } = useRentcastRadius(
    geocode.data?.lat,
    geocode.data?.lon,
    facts?.zipCode,
  );
  // RentCast subject-property & same-building rental listing history (including sibling addresses on same PIN)
  const { data: rentcastHistoryData, isLoading: isLoadingRentcastHistory } = useRentcastHistory(
    run?.address,
    geocode.data?.lat,
    geocode.data?.lon,
    pinLookupData?.pin,
  );
  // Only fetch Crexi commercial lease data when property is NOT purely residential zoning,
  // OR when user has selected a commercial project use.
  const isResidentialZoning = !isLoadingZoning && !!facts?.zoning && zoningInfo?.category === 'residential';
  const shouldFetchCrexi = (!isResidentialZoning || isCommercialProjectType) && !!facts?.zipCode;
  const { data: loopnetData, isLoading: isLoadingLoopnet } = useLoopNet(
    geocode.data?.lat,
    geocode.data?.lon,
    facts?.zipCode,
    run?.address,
    shouldFetchCrexi,
  );

  // Google Places only fires once a project use is explicitly set (non-daycare projects).
  // Term derivation lives in @shared/placesSearch so the insight-report evidence
  // builder derives identical terms and hits the same Places cache keys.
  const googlePlacesSearchTerm = selectedProjectType && !isDaycare && placesConfirmed
    ? derivePlacesSearchTerm(selectedProjectType, confirmedFreeform)
    : null;
  const { data: googlePlacesData, isLoading: isLoadingGooglePlaces, isError: isGooglePlacesError, refetch: refetchGooglePlaces } = useGooglePlaces(
    geocode.data?.lat,
    geocode.data?.lon,
    googlePlacesSearchTerm,
    !!googlePlacesSearchTerm,
  );

  // Google Places for daycare — uses concept refinement if provided, gated by placesConfirmed
  const daycareSearchTerm = isDaycare
    ? derivePlacesSearchTerm(selectedProjectType, confirmedFreeform)
    : null;
  const { data: googlePlacesDaycareData, isLoading: isLoadingGooglePlacesDaycare, isError: isGooglePlacesDaycareError, refetch: refetchGooglePlacesDaycare } = useGooglePlaces(
    geocode.data?.lat,
    geocode.data?.lon,
    daycareSearchTerm,
    isDaycare && !!geocode.data?.lat && placesConfirmed,
  );

  // Licenses are checked for closed stores only after the Google search settles, so its results are reused.
  const openStatusTerm = isDaycare ? (placesConfirmed ? daycareSearchTerm : null) : googlePlacesSearchTerm;
  const openStatusReady = !!openStatusTerm && !(isDaycare ? isLoadingGooglePlacesDaycare : isLoadingGooglePlaces);
  const openStatusPlace = useMemo(() => openStatusReady && geocode.data?.lat != null && geocode.data?.lon != null
    ? { lat: geocode.data.lat, lon: geocode.data.lon, searchTerm: openStatusTerm } : null,
  [geocode.data?.lat, geocode.data?.lon, openStatusTerm, openStatusReady]);

  // Fair Market Rent hook
  const { data: fmrData, isLoading: isLoadingFmr } = useFairMarketRent(facts?.zipCode);

  const { data: newConstructionData, isLoading: isLoadingNewConstruction, isError: isErrorNewConstruction } = useNewConstruction(facts?.lat, facts?.lon, facts?.communityArea);
  const [upcomingRadiusMi, setUpcomingRadiusMi] = useState<0.5 | 1>(0.5);
  const { data: addressNewsData, isLoading: isLoadingAddressNews } = useAddressNews(run?.address);
  const { data: coParcelAddressNewsData, isLoading: isLoadingCoParcelAddressNews } = useAddressNews(coParcelAddress);
  const { data: neighborhoodNewsData, isLoading: isLoadingNeighborhoodNews } = useNeighborhoodNews(facts?.communityArea);
  const { data: zbaApprovalsData, isLoading: isLoadingZbaApprovals, isError: isErrorZbaApprovals } = useZbaApprovals(wardNumber);
  // Verified co-parcels (assemblage) are searched alongside the subject address —
  // ordinances for a double lot are often filed under the companion's number or a range.
  const zoningHistoryAlts = useMemo(
    () => assemblage ? assemblage.members.filter((m) => m.role === 'companion').map((m) => m.address).filter(Boolean) : undefined,
    [assemblage],
  );
  const { data: zoningHistoryData, isLoading: isLoadingZoningHistory, isError: isZoningHistoryError } = useZoningHistory(run?.address, zoningHistoryAlts, facts?.lat, facts?.lon, !isLoadingFacts);
  const zoningHistoryView = useMemo(
    () => buildZoningHistoryView(zoningHistoryData?.items, facts?.zoning, run?.address, zoningHistoryData?.coverage),
    [zoningHistoryData?.items, facts?.zoning, run?.address, zoningHistoryData?.coverage],
  );
  // The disabled legacy nested renderer has no takeaway; the live top-level
  // section above is the only place the evidence summary is presented.
  const zoningHistoryPlainLanguage = { headline: '', detail: '' };
  const zoningHistoryCoverage = useMemo(
    () => zoningHistoryCoverageText(zoningHistoryData?.coverage),
    [zoningHistoryData?.coverage],
  );
  const { data: bizLicenseHistoryData, isLoading: isLoadingBizLicenseHistory } = useBusinessLicenseHistory(run?.address);
  const { data: upcomingDevsData, isLoading: isLoadingUpcomingDevs, isError: isErrorUpcomingDevs } = useUpcomingDevelopments((facts as any)?.neighborhood ?? undefined, facts?.communityArea ?? undefined, facts?.lat, facts?.lon ?? undefined, upcomingRadiusMi);
  const { data: hmdaData, isLoading: isLoadingHmda } = useHmdaStats(facts?.tractGeoid, facts?.communityArea);
  const { data: transactionTrendsData, isLoading: isLoadingTransactionTrends, isError: isTransactionTrendsError, refetch: refetchTransactionTrends } = useTransactionTrends(facts?.zipCode);
  const { data: schoolsData, isLoading: isLoadingSchools, isError: isSchoolsError } = useSchoolsNearby(facts?.lat, facts?.lon);
  const { data: sbaLoansData, isLoading: isLoadingSBALoans, isError: isSBALoansError, refetch: refetchSBALoans } = useSBALoans(facts?.zipCode);
  const compPropertyClass = propertyTaxData?.propertyClass || pinLookupData?.characteristicsData?.propertyClass;

  // reportSnapshot is built after all data hooks — see below

  const { data: compsData, isLoading: isLoadingComps } = useComparableSales(
    facts?.lat, facts?.lon,
    compPropertyClass,
    pinLookupData?.characteristicsData?.buildingSf ?? null,
    pinLookupData?.characteristicsData?.bedrooms ?? null,
    pinLookupData?.characteristicsData?.fullBaths ?? null,
  );

  const { data: nearbyLicensesData, isLoading: isLoadingNearbyLicenses, isError: isErrorNearbyLicenses } = useNearbyBusinessLicenses(facts?.lat, facts?.lon);
  const { data: nearbyConstructionData, isLoading: isLoadingNearbyConstruction } = useNearbyNewConstruction(facts?.lat, facts?.lon, facts?.communityArea);

  const { data: sidewalkCafeData, isLoading: isLoadingSidewalkCafe } = useSidewalkCafe(run?.address);

  // Vacant and abandoned buildings nearby
  const { data: vacantBuildingsData, isLoading: isLoadingVacantBuildings } = useVacantBuildingsNearby(
    geocode.data?.lat,
    geocode.data?.lon
  );

  // Crime statistics hook - uses geocoded lat/lng from geocode.data
  const { data: crimeData, isLoading: isLoadingCrime } = useCrimeStats(
    geocode.data?.lat,
    geocode.data?.lon
  );
  const { data: crimeTractData } = useCrimeTractRanking(facts?.communityArea);

  // Cached AI "Takeaway" for the crime section — generated once per run when the
  // crime data is in; server skips the model call when the data hash is unchanged.
  const { data: crimeTakeaway, isFetched: crimeTakeawayFetched } = useCrimeTakeaway(id);
  const generateCrimeTakeaway = useGenerateCrimeTakeaway(id);
  const crimeTakeawayAttemptedRef = useRef<number | null>(null);
  useEffect(() => {
    if (!id || !crimeTakeawayFetched || !crimeData?.nearby || !crimeData?.quarterMile || !crimeTractData?.violent || !crimeTractData?.property) return;
    if (crimeTakeawayAttemptedRef.current === id) return;
    crimeTakeawayAttemptedRef.current = id;
    generateCrimeTakeaway.mutate(); // trigger-only; server derives all data
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, crimeTakeawayFetched, crimeData, crimeTractData]);

  // Cached AI "Takeaway" for the transit section — same pattern as crime.
  const { data: transitTakeaway, isFetched: transitTakeawayFetched } = useTransitTakeaway(id);
  const generateTransitTakeaway = useGenerateTransitTakeaway(id);
  const transitTakeawayAttemptedRef = useRef<number | null>(null);
  useEffect(() => {
    if (!id || !transitTakeawayFetched || !transitData) return;
    if (transitTakeawayAttemptedRef.current === id) return;
    transitTakeawayAttemptedRef.current = id;
    generateTransitTakeaway.mutate(); // trigger-only; server derives all data
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, transitTakeawayFetched, transitData]);

  // Cached AI "Takeaway" for the mortgage-market (HMDA) section — same pattern as crime.
  const { data: hmdaTakeaway, isFetched: hmdaTakeawayFetched } = useHmdaTakeaway(id);
  const generateHmdaTakeaway = useGenerateHmdaTakeaway(id);
  const hmdaTakeawayAttemptedRef = useRef<number | null>(null);
  useEffect(() => {
    if (!id || !hmdaTakeawayFetched || !hmdaData) return;
    if (hmdaTakeawayAttemptedRef.current === id) return;
    hmdaTakeawayAttemptedRef.current = id;
    generateHmdaTakeaway.mutate(); // trigger-only; server derives all data
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, hmdaTakeawayFetched, hmdaData]);

  // Cached AI "Takeaway" for News & Media Coverage — same trigger-only pattern;
  // the co-parcel address is only an extra search term the server sanitizes.
  const { data: newsTakeaway, isFetched: newsTakeawayFetched } = useNewsTakeaway(id);
  const generateNewsTakeaway = useGenerateNewsTakeaway(id);
  const newsTakeawayAttemptedRef = useRef<number | null>(null);
  useEffect(() => {
    if (!id || !newsTakeawayFetched) return;
    if (isLoadingAddressNews || (coParcelAddress && isLoadingCoParcelAddressNews)) return;
    const articleCount = (addressNewsData?.articles?.length || 0) + (coParcelAddressNewsData?.articles?.length || 0);
    if (articleCount === 0) return; // fail-closed: no matched coverage → no model call
    if (newsTakeawayAttemptedRef.current === id) return;
    newsTakeawayAttemptedRef.current = id;
    generateNewsTakeaway.mutate({ coParcelAddress });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, newsTakeawayFetched, isLoadingAddressNews, isLoadingCoParcelAddressNews, addressNewsData, coParcelAddressNewsData, coParcelAddress]);

  // Cached takeaway for Neighborhood News — trigger-only; the server derives
  // neighborhood, feeds, and permit records from the run's own address.
  const { data: nnTakeaway, isFetched: nnTakeawayFetched } = useNeighborhoodNewsTakeaway(id);
  const corridorExcludedArticles = withoutRepeatedNews<any>([
    ...(addressNewsData?.articles || []),
    ...(coParcelAddressNewsData?.articles || []),
    ...(newsTakeaway?.meta || []),
    ...(neighborhoodNewsData?.articles || []),
    ...(neighborhoodNewsData?.archive || []),
    ...(nnTakeaway?.culture || []),
    ...(nnTakeaway?.dev || []),
  ], []).map((article: any) => ({
    url: article.url,
    title: article.title,
    source: article.source,
  }));
  const { data: corridorNewsData, isLoading: isLoadingCorridorNews, isError: isErrorCorridorNews } = useCorridorNews(
    facts?.lat,
    facts?.lon,
    run?.address,
    facts?.neighborhood,
    facts?.communityArea,
    corridorExcludedArticles,
  );
  const corridorRollupReady = !!corridorNewsData?.kpis
    && ["permits", "permitUnits", "licenses", "articles", "zoningAppeals", "dpdApplications"]
      .every((key) => Object.prototype.hasOwnProperty.call(corridorNewsData.kpis, key))
    && Array.isArray(corridorNewsData.cards)
    && corridorNewsData.cards.length > 0
    && Array.isArray(corridorNewsData.corridors)
    && corridorNewsData.corridors.length > 0
    && !!corridorNewsData.sourceCoverage
    && ["licenses", "permits", "articles", "zoningAppeals", "dpdApplications"]
      .every((key) => Object.prototype.hasOwnProperty.call(corridorNewsData.sourceCoverage, key));
  const visibleCorridorArticles = corridorNewsData?.articles || [];
  const generateNnTakeaway = useGenerateNeighborhoodNewsTakeaway(id);
  const nnTakeawayAttemptedRef = useRef<number | null>(null);
  useEffect(() => {
    if (!id || !nnTakeawayFetched) return;
    if (!facts?.communityArea) return; // section only exists with a community area
    if (isLoadingNeighborhoodNews) return; // wait until the news query has settled
    if (!neighborhoodNewsData?.article_count) return; // fail-closed: no articles → no model call
    if (nnTakeawayAttemptedRef.current === id) return;
    nnTakeawayAttemptedRef.current = id;
    generateNnTakeaway.mutate();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, nnTakeawayFetched, facts?.communityArea, isLoadingNeighborhoodNews, neighborhoodNewsData]);

  // Read on send (not on accordion expansion): includes every loaded source and
  // full arrays, and sees the calculator's latest unsaved inputs through its ref.
  const getReportSections = () => reportAssistantSections({
    "Property identity and questionnaire": { address: run?.address, facts, questionnaire: questionnaireContext(run ?? {}), selectedProjectType, confirmedFreeform },
    "County record and physical characteristics": { pinLookupData, propertyTaxData, coParcelLookupData, coParcelTaxData, manualBuildingSqFt, manualLandSqFt, manualStories },
    "Active listing — seller claims": { listingData, listingSnapshot },
    "Zoning, allowed uses, compatibility and development capacity": { zoningInfo, compatibility, businessUsesData },
    "Location-based incentives — every program and qualification": { incentivesData, sbifData, nmtcData, mmrpData, hubzoneData, qctData, chaOpportunityData, locationIncentivesData, todData },
    "Ownership, title, recorded debt and companion parcels": { lienData, debtSnapRec, relatedParcelsData, coParcelLienData },
    "Permits, violations and building enforcement": { combinedPermitViolations, permitsData, violationsData, dobDerived, vacantBuildingsData },
    "Professional Record": { professionalRecord, dobEnrichment },
    "Zoning and land-use history": { zoningHistoryData, zbaApprovalsData, wardFilings, similarCases },
    "Historic status and landmarks": { landmarkData, designatedLandmarksData },
    "Transit access and ridership": { transitData, ctaRidershipData, ctaBusRidershipData, metraRidershipData, metraLineData, transitTakeaway },
    "Traffic, commuting, workforce and vehicle ownership": { trafficData, lodesData, vehicleData },
    "Demographics, languages, seniors and elections": { censusACSData, languageData, languageZipData, seniorsData, seniorsZipData, electionData },
    "Safety and crime comparisons": { crimeData, crimeTractData, crimeTakeaway },
    "Schools and attendance evidence": { schoolsData, takeaway: (run as any)?.schoolsTakeaway },
    "Childcare access, demand and capacity": { childcareData, communityChildcareData, childcareEnhancedData, childcareEnhancedZipData, childcareCapacityData, childcareCapacityZipData, nearbyDayCaresData },
    "Grocery access": { groceryData, communityGroceryData },
    "Project-use competitors and nearby businesses": { googlePlacesData, googlePlacesDaycareData, hotelsData, restaurantsData, coffeeShopsData, barsData, cannabisData },
    "EV charging, registrations and filling stations": { evStationsData, evRegistrationsData, gasStationsData },
    "Culture, entertainment, murals and architecture": { proximityResponse, michelinData, jbaData, muralsData, artGalleriesData },
    "Rental market and short-term rentals": { rentcastData, rentcastRadiusData, fmrData, airbnbData, loopnetData },
    "Comparable sales — all loaded sales": compsData,
    "Mortgage lending and lender rankings": { hmdaData, hmdaTakeaway, mortgageRateData },
    "Transactions and market trends": transactionTrendsData,
    "SBA loans, lenders and rates": { sbaLoansData, sbaRatesData },
    "Development pipeline and construction": { upcomingDevsData, newConstructionData, nearbyConstructionData },
    "Business licenses, recent issuances and sidewalk cafes": { bizLicenseHistoryData, nearbyLicensesData, sidewalkCafeData },
    "Property news": { addressNewsData, coParcelAddressNewsData, newsTakeaway },
    "Neighborhood and corridor news": { neighborhoodNewsData, nnTakeaway, corridorNewsData },
    "Calculator — current inputs and calculated results": (() => {
      const current = valuationSnapshotRef.current;
      if (!current) return null;
      return current.calculationComplete === false
        ? { calculationComplete: false, inputs: Object.fromEntries(Object.entries(current.inputSnapshot ?? {}).filter(([key]) =>
            !["selectedNoi", "noiSource", "fullyNetOfPropertyExpenses", "grossIncomeForReport"].includes(key))),
            warning: "Inputs are incomplete. Numerical calculation results are not available evidence." }
        : current;
    })(),
    "Saved report inputs, questionnaire and insight report": { reportContext: run?.reportContext, insightReport: (run as any)?.insightReportContent },
  });

  // Legacy prose is retained only for older consumers; the chat uses the complete registry above.
  const reportSnapshot = useMemo(() => {
    if (!run || !facts) return null;
    const lines: string[] = [`ADDRESS: ${run.address}`];
    if (facts.zoning) lines.push(`ZONING CODE: ${facts.zoning}`);
    if (tifDistrictName) lines.push(`TIF DISTRICT: ${tifDistrictName}`);
    if (facts.communityArea) lines.push(`COMMUNITY AREA: ${facts.communityArea}`);
    if (facts.zipCode) lines.push(`ZIP CODE: ${facts.zipCode}`);
    if (facts.ward) lines.push(`WARD: ${facts.ward}`);
    if (facts.neighborhood) lines.push(`NEIGHBORHOOD: ${facts.neighborhood}`);
    if (facts.opportunityZone) lines.push(`OPPORTUNITY ZONE: Yes`);
    if (selectedProjectType || run.lastProjectType) lines.push(`SELECTED PROJECT USE: ${selectedProjectType || run.lastProjectType}`);
    if (run.askingPrice) lines.push(`ASKING PRICE: $${Number(run.askingPrice).toLocaleString()}`);
    if ((run as any).lastFreeformDescription) lines.push(`PROJECT DESCRIPTION: ${(run as any).lastFreeformDescription}`);

    // Physical property
    const bSf = run.manualBuildingSqFt || propertyTaxData?.buildingSquareFeet || (pinLookupData?.commercialData?.bldgSf) || 0;
    const lSf = (run.manualLandSqFt || propertyTaxData?.landSquareFeet || (pinLookupData?.commercialData?.landSf) || 0)
      + ((!run.manualLandSqFt && coParcelTaxData?.landSquareFeet) ? coParcelTaxData.landSquareFeet : 0);
    const strs = (run.manualStories ? parseFloat(String(run.manualStories)) : null) || propertyTaxData?.stories || null;
    lines.push(`\nPHYSICAL PROPERTY DATA:`);
    if (bSf) lines.push(`  Building Square Feet: ${bSf.toLocaleString()} sf`);
    if (lSf) lines.push(`  Lot (Land) Square Feet: ${lSf.toLocaleString()} sf`);
    if (strs) lines.push(`  Stories: ${strs}`);
    if (propertyTaxData?.yearBuilt) lines.push(`  Year Built: ${propertyTaxData.yearBuilt}`);
    if (compPropertyClass) lines.push(`  Property Class: ${compPropertyClass}`);
    if (propertyTaxData?.buildingType) lines.push(`  Building Type: ${propertyTaxData.buildingType}`);
    if (propertyTaxData?.totalAnnualTaxAmount) lines.push(`  Annual Property Tax: $${propertyTaxData.totalAnnualTaxAmount.toLocaleString()}`);
    if (propertyTaxData?.paymentStatus && propertyTaxData.paymentStatus !== 'unknown') lines.push(`  Tax Payment Status: ${propertyTaxData.paymentStatus}`);
    if (pinLookupData?.characteristicsData?.bedrooms) lines.push(`  Bedrooms: ${pinLookupData.characteristicsData.bedrooms}`);
    if (pinLookupData?.characteristicsData?.fullBaths) lines.push(`  Full Baths: ${pinLookupData.characteristicsData.fullBaths}`);
    const saleHist = pinLookupData?.saleHistory?.[0];
    if (saleHist?.salePrice && saleHist.salePrice > 0) lines.push(`  Last Sale: $${saleHist.salePrice.toLocaleString()} (${saleHist.saleDate ? new Date(saleHist.saleDate).getFullYear() : '?'})`);

    // FAR / development potential
    if (zoningInfo) {
      const maxFAR = zoningInfo.maxFAR ? parseFloat(String(zoningInfo.maxFAR)) : null;
      lines.push(`\nZONING DETAILS:`);
      if (zoningInfo.name) lines.push(`  Name: ${zoningInfo.name}`);
      if (zoningInfo.description) lines.push(`  Description: ${zoningInfo.description}`);
      if (zoningInfo.maxFAR) lines.push(`  Max FAR: ${zoningInfo.maxFAR}`);
      if (zoningInfo.maxHeight) lines.push(`  Max Height: ${heightText(zoningInfo.maxHeight)}`);
      if (zoningInfo.minLotAreaPerUnit) lines.push(`  Min Lot Per Unit: ${zoningInfo.minLotAreaPerUnit} sf`);
      if (maxFAR && lSf > 0) {
        const maxBuildable = Math.floor(lSf * maxFAR);
        const curFAR = bSf > 0 ? bSf / lSf : 0;
        const remaining = maxBuildable - bSf;
        lines.push(`\nFAR ANALYSIS:`);
        lines.push(`  Lot Size: ${lSf.toLocaleString()} sf`);
        lines.push(`  Max Buildable Floor Area: ${maxBuildable.toLocaleString()} sf (lot × ${maxFAR} FAR)`);
        if (bSf) {
          lines.push(`  Current Building: ${bSf.toLocaleString()} sf`);
          lines.push(`  Current FAR: ${curFAR.toFixed(2)} (${Math.round((curFAR / maxFAR) * 100)}% utilized)`);
          lines.push(`  Remaining FAR Capacity: ${remaining > 0 ? remaining.toLocaleString() + ' sf' : 'None — at or over limit'}`);
        }
        if (zoningInfo.minLotAreaPerUnit && lSf > 0) {
          const unitCap = Math.floor(lSf / zoningInfo.minLotAreaPerUnit);
          lines.push(`  Max Units By-Right: ${unitCap}`);
        }
      }
    }

    // Programs & incentives
    lines.push(`\nPROGRAMS & INCENTIVES:`);
    if (todData) lines.push(`  Transit-served location (City zoning map): ${todData.unavailable ? 'could not be checked' : todData.inTOD ? `Yes. Parking: ${todData.parkingRelief}. Extra density is not automatic.` : 'No'}`);
    if (sbifData?.sbif) lines.push(`  SBIF (Small Business Improvement Fund): ${sbifData.sbif.authorized ? `Eligible — ${sbifData.sbif.statusLabel || sbifData.sbif.status}` : 'Not eligible'}`);
    if (nmtcData) lines.push(`  NMTC (New Markets Tax Credit): ${nmtcData.statusLabel}${nmtcData.status === 'qualified' ? ` — ${nmtcData.distressLabel}. Project eligibility requires CDE review.` : ''}`);
    if (mmrpData) lines.push(`  MMRP (Micro Market Recovery Program): ${mmrpData.inMmrpZone ? `In zone${mmrpData.zoneName ? ` — ${mmrpData.zoneName}` : ''}` : 'Not in zone'}`);
    if (locationIncentivesData?.enterpriseZone) lines.push(`  Enterprise Zone: ${locationIncentivesData.enterpriseZone.inZone ? 'Eligible' : 'Not in zone'}`);
    if (facts.opportunityZone) lines.push(`  Opportunity Zone: Yes — federal capital gains tax incentives available`);

    // Rental market
    const rentLines: string[] = [];
    if (rentcastData?.averageRent) rentLines.push(`  Studio/1BR avg (Rentcast): $${rentcastData.averageRent.toLocaleString()}/mo`);
    if (fmrData?.rents) {
      if (fmrData.rents.oneBed) rentLines.push(`  1BR Fair Market Rent: $${fmrData.rents.oneBed.toLocaleString()}/mo`);
      if (fmrData.rents.twoBed) rentLines.push(`  2BR Fair Market Rent: $${fmrData.rents.twoBed.toLocaleString()}/mo`);
      if (fmrData.rents.threeBed) rentLines.push(`  3BR Fair Market Rent: $${fmrData.rents.threeBed.toLocaleString()}/mo`);
    }
    if (rentLines.length > 0) { lines.push(`\nRENTAL MARKET:`); rentLines.forEach(r => lines.push(r)); }

    // Comparable sales
    if (compsData?.sales?.length > 0) {
      const recent = compsData.sales.slice(0, 3);
      lines.push(`\nCOMPARABLE SALES (nearby):`);
      for (const s of recent) {
        lines.push(`  - ${s.address}: $${Number(s.salePrice).toLocaleString()} (${s.saleYear || '?'})`);
      }
      if (compsData.medianPrice) lines.push(`  Median comparable sale price: $${Number(compsData.medianPrice).toLocaleString()}`);
    }

    // Active liens / debt
    const activeMortgages = (lienData?.mortgages || []).filter((m: any) => !m.isReleased && !m.isProbablyCleared);
    if (activeMortgages.length > 0) {
      lines.push(`\nACTIVE MORTGAGES (${activeMortgages.length}):`);
      for (const m of activeMortgages) {
        const parts: string[] = [];
        if (m.grantee) parts.push(`Lender: ${m.grantee}`);
        if (m.amount > 0) parts.push(`Amount: $${Number(m.amount).toLocaleString()}`);
        if (m.recordedDate) parts.push(`Recorded: ${m.recordedDate}`);
        if (m.maturityDate) parts.push(`Maturity: ${m.maturityDate}`);
        lines.push(`  - ${parts.join(', ')}`);
      }
    }
    if (lienDistress.hasForeclosureActive) lines.push(`FORECLOSURE: Active filing on record`);

    // Demographics (ZIP-level ACS)
    if (censusACSData?.zip?.metrics?.length) {
      lines.push(`\nDEMOGRAPHICS (ZIP ${facts.zipCode || ''}):`);
      const popMetric = censusACSData.zip.metrics.find(m => m.label === 'Population');
      const incomeMetric = censusACSData.zip.metrics.find(m => m.label === 'Median Household Income');
      const povertyMetric = censusACSData.zip.metrics.find(m => m.label.includes('Below Poverty'));
      if (popMetric) lines.push(`  Population: ${popMetric.value}`);
      if (incomeMetric) lines.push(`  Median HH Income: ${incomeMetric.value}`);
      if (povertyMetric) lines.push(`  % Below Poverty: ${povertyMetric.value}`);
    }

    // Crime
    if (crimeData?.nearby || crimeData?.quarterMile) {
      lines.push(`\nCRIME (12-month window):`);
      if (crimeData.nearby?.totalCrimes != null) lines.push(`  Within 250ft: ${crimeData.nearby.totalCrimes.toLocaleString()} incidents`);
      if (crimeData.quarterMile?.totalCrimes != null) lines.push(`  Within ¼ mi: ${crimeData.quarterMile.totalCrimes.toLocaleString()} incidents`);
      if (crimeData.quarterMile?.crimesByType) {
        const topTypes = Object.entries(crimeData.quarterMile.crimesByType).slice(0, 3).map(([t, c]) => `${t}: ${c}`).join(', ');
        if (topTypes) lines.push(`  Top crime types (¼mi): ${topTypes}`);
      }
      if (crimeTractData?.violent && crimeTractData?.property) {
        lines.push(`  Area safety (per 1,000 residents): violent crime safer than ${crimeTractData.violent.saferThanPercent}% of community areas (${crimeTractData.violent.tier}); property crime safer than ${crimeTractData.property.saferThanPercent}% (${crimeTractData.property.tier})${crimeTractData.trend?.yoyPercent != null ? `; trend ${crimeTractData.trend.yoyPercent <= 0 ? 'down' : 'up'} ${Math.abs(crimeTractData.trend.yoyPercent)}% year-over-year` : ''}`);
      } else if (crimeTractData?.saferThanPercent != null) lines.push(`  Area safety: safer than ${crimeTractData.saferThanPercent}% of Chicago community areas (${crimeTractData.tier})`);
    }

    // Transit
    const ctaRail = transitData?.ctaRail?.slice(0, 3) || [];
    const metra = transitData?.metra?.slice(0, 2) || [];
    if (ctaRail.length > 0 || metra.length > 0) {
      lines.push(`\nTRANSIT PROXIMITY:`);
      if (ctaRail.length > 0) lines.push(`  CTA Rail: ${ctaRail.map((s: any) => `${s.stopName} (${s.routes?.join('/')}, ${Number(s.distance).toFixed(2)} mi)`).join('; ')}`);
      if (metra.length > 0) lines.push(`  Metra: ${metra.map((s: any) => `${s.stopName} (${s.routes?.join('/')}, ${Number(s.distance).toFixed(2)} mi)`).join('; ')}`);
    }

    // Permits & violations summary
    const permitSummary = combinedPermitViolations?.permits;
    if (permitSummary?.totalPermits != null && permitSummary.totalPermits > 0) {
      lines.push(`\nBUILDING PERMITS:`);
      lines.push(`  Total permits: ${permitSummary.totalPermits}`);
      if (permitSummary.totalEstimatedCost) lines.push(`  Total estimated cost: $${Number(permitSummary.totalEstimatedCost).toLocaleString()}`);
      if (permitSummary.expiredOrIncomplete > 0) lines.push(`  Expired/incomplete: ${permitSummary.expiredOrIncomplete}`);
      if (permitSummary.mostRecent) lines.push(`  Most recent: ${permitSummary.mostRecent.date} — ${permitSummary.mostRecent.type} (${permitSummary.mostRecent.status})`);
      const recentPermits = (permitSummary.permits || []).slice(0, 3);
      for (const p of recentPermits) {
        const desc = (p as any).permitType || (p as any).workDescription || 'permit';
        const dt = (p as any).issueDate || (p as any).date || '';
        lines.push(`  - ${dt}${dt ? ': ' : ''}${desc}`);
      }
    }
    if (newConstructionData?.subject) {
      const construction = newConstructionData.subject;
      lines.push(`\nNEW CONSTRUCTION (within 1 mile):`);
      lines.push(`  Qualifying permits: ${construction.totalPermits} (source period begins ${newConstructionData.periodStart})`);
      lines.push(`  Likely still building (issued within 18 months): ${newConstructionData.activePermitCount}`);
      if (construction.medianReportedCost != null) lines.push(`  Median reported cost: $${Number(construction.medianReportedCost).toLocaleString()}`);
      if (construction.permittedUnits) lines.push(`  Units identified in nearby permits: ${construction.permittedUnits}`);
      if (!newConstructionData.trend?.suppressed && newConstructionData.trend?.changePct != null) lines.push(`  12-month permit trend: ${newConstructionData.trend.changePct > 0 ? '+' : ''}${newConstructionData.trend.changePct}%`);
    }
    const violationSummary = combinedPermitViolations?.violations;
    if (violationSummary && violationSummary.openViolations > 0) {
      lines.push(`  Open violations: ${violationSummary.openViolations} (${violationSummary.totalViolationsLast5Years} total last 5 yrs)`);
    }

    // Childcare — only relevant for Day Care / School project uses
    const activeProjectType = selectedProjectType || run.lastProjectType || '';
    const isChildcareProject = ['Day Care Center', 'School (Private)'].includes(activeProjectType);
    if (isChildcareProject && childcareData) {
      lines.push(`\nCHILDCARE ACCESS (ZIP ${childcareData.zipCode}):`);
      lines.push(`  Status: ${childcareData.statusLabel || childcareData.status}`);
      if (childcareData.childrenPerSlot != null) lines.push(`  Children per licensed slot: ${childcareData.childrenPerSlot.toFixed(2)}`);
    }

    // SBA Loans
    if (sbaLoansData?.totalLoans > 0) {
      lines.push(`\nSBA LOAN ACTIVITY (ZIP ${facts.zipCode}):`);
      lines.push(`  Total SBA loans: ${sbaLoansData.totalLoans.toLocaleString()}`);
      if (sbaLoansData.totalAmount) lines.push(`  Total SBA loan amount: $${Number(sbaLoansData.totalAmount).toLocaleString()}`);
    }

    // Valuation / loan calculator inputs
    const purchasePrice = parseFloat(valuationPurchasePrice.replace(/,/g, '')) || 0;
    if (purchasePrice > 0 || valuationLoanType) {
      lines.push(`\nVALUATION CALCULATOR:`);
      const preset = loanTypePresets[valuationLoanType] || loanTypePresets['conventional'];
      lines.push(`  Loan type: ${preset.label}`);
      if (purchasePrice > 0) {
        const downPct = preset.downPaymentPercent / 100;
        const downAmt = Math.round(purchasePrice * downPct);
        const loanAmt = purchasePrice - downAmt;
        lines.push(`  Purchase price: $${purchasePrice.toLocaleString()}`);
        lines.push(`  Down payment: $${downAmt.toLocaleString()} (${preset.downPaymentPercent}%)`);
        lines.push(`  Loan amount: $${loanAmt.toLocaleString()}`);
        lines.push(`  Term: ${preset.termYears} years`);
        const rate = parseFloat(valuationInterestRate) || mortgageRateData?.rate || 6.5;
        lines.push(`  Interest rate: ${rate}%`);
        if (loanAmt > 0 && rate > 0) {
          const monthlyRate = rate / 100 / 12;
          const n = preset.termYears * 12;
          const monthlyPayment = (loanAmt * monthlyRate * Math.pow(1 + monthlyRate, n)) / (Math.pow(1 + monthlyRate, n) - 1);
          const annualDebtService = monthlyPayment * 12;
          lines.push(`  Monthly payment (P&I): $${Math.round(monthlyPayment).toLocaleString()}`);
          lines.push(`  Annual debt service: $${Math.round(annualDebtService).toLocaleString()}`);
        }
      }
    }

    // Tax appeal history & attorney
    const appealHistory = pinLookupData?.appealHistory || [];
    if (appealHistory.length > 0) {
      lines.push(`\nTAX APPEAL HISTORY:`);
      for (const appeal of appealHistory) {
        const atty = [appeal.attorneyFirstName, appeal.attorneyLastName].filter(Boolean).join(' ');
        const firm = appeal.attorneyFirmName || '';
        const attyStr = atty ? ` | Attorney: ${atty}${firm ? ` (${firm})` : ''}` : '';
        lines.push(`  TY${appeal.taxYear}: ${appeal.result || 'pending'}${attyStr}`);
      }
    }

    const assessorAppeals = pinLookupData?.assessorAppeals || [];
    if (assessorAppeals.length > 0) {
      lines.push(`\nAPPEALS DECIDED BY THE ASSESSOR (before the Board of Review, records from ${ASSESSOR_APPEALS_SINCE}):`);
      for (const appeal of assessorAppeals) {
        lines.push(`  TY${appeal.taxYear}: ${assessorOutcome(appeal).label}${appeal.filedBy ? ` | Filed by: ${appeal.filedBy}` : ''}`);
      }
    }

    // Zoning attorney info (from past ZBA approvals in this ward)
    const zbaApprovals = zbaApprovalsData?.approvals || [];
    const attorneys: Record<string, { name: string; firm?: string; email?: string; count: number }> = {};
    for (const item of zbaApprovals) {
      if (item.zoningAttorney?.name) {
        const key = item.zoningAttorney.name;
        if (!attorneys[key]) attorneys[key] = { name: key, firm: item.zoningAttorney.firm, email: item.zoningAttorney.email, count: 0 };
        attorneys[key].count++;
      }
    }
    const topAttorneys = Object.values(attorneys).sort((a, b) => b.count - a.count).slice(0, 5);
    if (topAttorneys.length > 0) {
      lines.push(`\nZONING ATTORNEYS (active in Ward ${wardNumber}):`);
      for (const a of topAttorneys) {
        const parts = [a.name];
        if (a.firm) parts.push(a.firm);
        if (a.email) parts.push(a.email);
        lines.push(`  - ${parts.join(' · ')} (${a.count} case${a.count !== 1 ? 's' : ''})`);
      }
    }

    return lines.join('\n');
  }, [
    run, facts, zoningInfo, propertyTaxData, pinLookupData, coParcelTaxData,
    lienData, transitData, compPropertyClass, selectedProjectType,
    todData, sbifData, nmtcData, mmrpData, locationIncentivesData,
    rentcastData, fmrData, compsData, censusACSData, crimeData, crimeTractData,
    combinedPermitViolations, newConstructionData, childcareData, sbaLoansData,
    valuationPurchasePrice, valuationLoanType, valuationInterestRate, mortgageRateData, loanTypePresets,
    zbaApprovalsData, wardNumber,
  ]);

  // Auto-populate PIN when lookup succeeds
  useEffect(() => {
    if (pinLookupData?.pin && !pinManuallyEdited) {
      const formattedPin = pinLookupData.pin.replace(/(\d{2})(\d{2})(\d{3})(\d{3})(\d{4})/, '$1-$2-$3-$4-$5');
      setPropertyPin(formattedPin);
      setSubmittedPin(pinLookupData.pin);
    }
  }, [pinLookupData?.pin, pinManuallyEdited, run?.id]);

  // Auto-open Nearby Competitors (Google Places) when a search fires or data arrives
  useEffect(() => {
    if (!googlePlacesSearchTerm) return;
    if (isLoadingGooglePlaces || googlePlacesData) {
      // If this project use has a dedicated analysis card, open that; otherwise open Development Potential
      if (isDaycareOrSchool || isGrocery || isGasStation || isAutoService || isSeniorCare || isHotel || isRestaurant || isCoffeeShop || isBar || isCannabis) {
        setAccOpen((current) => ({ ...current, analysis: true }));
      } else {
        setSectionOpen('developmentPotential', true);
      }
      setSectionOpen('googlePlacesSection', true);
    }
  }, [googlePlacesSearchTerm, isLoadingGooglePlaces, googlePlacesData]);

  // Shared lifecycle lock: covers both print flows so a data-only print can't
  // overlap an insight print (racing snapshots, classes, and restore timers)
  const printInFlightRef = useRef(false);

  const handlePrint = useCallback((selectedSections: string[], insightHtml?: string) => {
    // Block overlapping prints; also block a data-only print while an insight
    // generation is in progress (its own print fires when generation finishes)
    if (printInFlightRef.current) return;
    if (insightPrintInFlightRef.current && !insightHtml) return;
    printInFlightRef.current = true;
    const allSectionIds = PRINT_SECTIONS.map(s => s.id);
    const getPrintTarget = (sectionId: string): HTMLElement | null => {
      if (sectionId === 'new-construction') {
        const permits = document.getElementById('development-permits');
        return permits instanceof HTMLElement ? permits : null;
      }
      const anchor = document.getElementById(`print-section-${sectionId}`);
      if (sectionId === 'project-type') {
        const row = document.getElementById('section-zoning');
        if (row instanceof HTMLElement) return row;
      }
      if (sectionId === 'new-business-licenses') {
        const row = document.getElementById('section-newBusinessLicenses');
        if (row instanceof HTMLElement) return row;
      }
      if (!anchor) return null;
      if (['business-licenses', 'zoning-history', 'professional-record'].includes(sectionId)) {
        const row = anchor.closest('.kyp-accrow');
        return row instanceof HTMLElement ? row : anchor;
      }
      return anchor;
    };

    // When printing with the insight report, prepend it as a print-only block
    const insightEl = insightHtml ? injectInsightForPrint(insightHtml) : null;

    // Snapshot via refs so this callback never needs sectionStates in its dep array
    const snapshotStates = { ...sectionStatesRef.current };
    const wasExpanded = allSectionsExpandedRef.current;
    const snapshotLocal = { ...localCollapsiblesRef.current };
    const snapshotAccOpen = { ...accOpenRef.current };
    const snapshotAsides = { ...asidesRef.current };

    // Disable all animations so every collapsible opens instantly (no 300ms Radix slide)
    document.body.setAttribute('data-print-expanding', 'true');

    // Expand every collapsible section so nothing is hidden when printed
    expandAllSections();
    // Past loans and older filings are collapsed on screen but belong in the printout.
    const printOpened = Array.from(document.querySelectorAll<HTMLDetailsElement>('details[data-print-open]:not([open])'));
    printOpened.forEach(el => { el.open = true; });

    // Wait for React to flush the state update and for Recharts ResizeObservers
    // to fire and re-render all charts with proper dimensions. Animations are
    // disabled so no Radix slide delay is needed — extra time is for charts only.
    setTimeout(() => {
      // Apply user-selected include/exclude for top-level sections
      const selectedMarketChild = ['hmda-stats', 'transaction-trends', 'comparable-sales', 'sba-loans']
        .some(sectionId => selectedSections.includes(sectionId));
      allSectionIds.forEach(sectionId => {
        if (sectionId === 'new-construction' || sectionId === 'upcoming-developments') return;
        const el = getPrintTarget(sectionId);
        if (el) {
          const includeSection = selectedSections.includes(sectionId)
            || (sectionId === 'mortgage-lending' && selectedMarketChild);
          if (includeSection) {
            el.classList.remove('print-exclude');
          } else {
            el.classList.add('print-exclude');
          }
        }
      });
      const developmentRoot = document.getElementById('print-section-upcoming-developments');
      const permitPanel = document.getElementById('development-permits');
      const developmentSelected = selectedSections.includes('upcoming-developments');
      const permitsSelected = selectedSections.includes('new-construction');
      const otherDevelopmentPanels = ['development-pipeline', 'development-proposed', 'development-zba', 'development-news']
        .map(panelId => document.getElementById(panelId))
        .filter((el): el is HTMLElement => el instanceof HTMLElement);
      if (developmentRoot) developmentRoot.classList.toggle('print-exclude', !developmentSelected && !permitsSelected);
      if (permitPanel) permitPanel.classList.toggle('print-exclude', !permitsSelected);
      otherDevelopmentPanels.forEach(panel => panel.classList.toggle('print-exclude', !developmentSelected));

      // Exclude incentive sub-sections that are not eligible (they'd just add blank/not-eligible pages)
      const eligibility = incentiveEligibilityRef.current;
      INCENTIVE_SUBSECTION_IDS.forEach(subId => {
        const el = document.getElementById(`print-section-${subId}`);
        if (el && eligibility[subId] === false) {
          el.classList.add('print-exclude');
        }
      });

      // Idempotent cleanup — must run even if window.print() throws
      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        printOpened.forEach(el => { el.open = false; });
        allSectionIds.forEach(sectionId => {
          const el = getPrintTarget(sectionId);
          if (el) el.classList.remove('print-exclude');
        });
        ['print-section-upcoming-developments', 'development-permits', 'development-pipeline', 'development-proposed', 'development-zba', 'development-news']
          .forEach(id => document.getElementById(id)?.classList.remove('print-exclude'));
        INCENTIVE_SUBSECTION_IDS.forEach(subId => {
          const el = document.getElementById(`print-section-${subId}`);
          if (el) el.classList.remove('print-exclude');
        });
        insightEl?.remove();
        document.body.removeAttribute('data-print-expanding');
        setSectionStates(snapshotStates);
        setNaIncOpen(snapshotLocal.naIncOpen);
        setIsTifCardOpen(snapshotLocal.isTifCardOpen);
        setIsOppZoneCardOpen(snapshotLocal.isOppZoneCardOpen);
        setIsCypOpen(snapshotLocal.isCypOpen);
        setAccOpen(snapshotAccOpen);
        setWardCardOpen(snapshotAsides.wardCardOpen);
        setAllSectionsExpanded(wasExpanded);
        printInFlightRef.current = false;
      };

      try {
        window.print();
      } catch (e) {
        cleanup();
        throw e;
      }

      // Restore state and remove all print-exclude classes
      setTimeout(cleanup, 300);
    }, 1200);
  }, [expandAllSections, setSectionStates, setAllSectionsExpanded]);

  // "Generate Project Insight & Print" — fetch (or generate) the AI insight
  // report, then print it combined with the selected report sections.
  const insightPrintInFlightRef = useRef(false);
  const handlePrintWithInsight = useCallback(async (selectedSections: string[]) => {
    if (!id || insightPrintInFlightRef.current) return;
    insightPrintInFlightRef.current = true;
    try {
      let html: string | undefined;
      const cachedRes = await fetch(`/api/runs/${shareKey ?? id}/insight-report`, { credentials: 'include', headers: listingSnapshotAuthHeaders() });
      if (cachedRes.ok) {
        const data = await cachedRes.json();
        html = data?.html || data?.content?.html;
      }
      if (!html) {
        toast({
          title: "Generating Project Insight…",
          description: "This takes about 30–60 seconds. Printing will start automatically when it's ready.",
        });
        const genRes = await fetch(`/api/runs/${shareKey ?? id}/insight-report/generate`, { method: 'POST', credentials: 'include', headers: listingSnapshotAuthHeaders() });
        if (!genRes.ok) {
          const err = await genRes.json().catch(() => ({}));
          throw new Error(err?.error || `Insight generation failed (${genRes.status})`);
        }
        const data = await genRes.json();
        html = data?.html || data?.content?.html;
      }
      if (!html) throw new Error('Insight report came back empty');
      handlePrint(selectedSections, html);
    } catch (err: any) {
      toast({
        title: "Couldn't generate the Project Insight",
        description: `${err?.message || err}. You can still use Print Report Data Only.`,
        variant: "destructive",
      });
    } finally {
      insightPrintInFlightRef.current = false;
    }
  }, [id, handlePrint, toast]);

  // ---- Department of Buildings — derived view model (computed in code, NOT the AI engine) ----
  const dobDerived = useMemo(() => {
    if (!permitsData) return null;
    const allPermits: any[] = [
      ...(permitsData.permits || []),
      ...((permitsData as any).olderPermits || []),
    ].filter((p: any) => p.issueDate);
    allPermits.sort((a, b) => new Date(b.issueDate).getTime() - new Date(a.issueDate).getTime());

    // Owner-era split — derived from the most recent recorded sale date
    const saleDateRaw = pinLookupData?.saleHistory?.[0]?.saleDate || null;
    const saleTime = saleDateRaw ? new Date(saleDateRaw).getTime() : null;
    const hasSaleDate = saleTime !== null && !isNaN(saleTime);

    const isComplete = (p: any) => {
      const s = (p.status || '').toLowerCase();
      return s.includes('complete') || s.includes('closed') || s.includes('final');
    };
    const EIGHTEEN_MONTHS = 1000 * 60 * 60 * 24 * 548;
    const decorated = allPermits.map((p: any) => {
      const era: 'current' | 'prior' | null = hasSaleDate
        ? (new Date(p.issueDate).getTime() >= (saleTime as number) ? 'current' : 'prior')
        : null;
      // Effective status: closed/finaled → complete; otherwise a permit past its plausible
      // life without a close-out reads as "Expired · not closed" (amber loose end, not red).
      let eff: 'complete' | 'expired' | 'open';
      if (isComplete(p)) eff = 'complete';
      else if (Date.now() - new Date(p.issueDate).getTime() > EIGHTEEN_MONTHS) eff = 'expired';
      else eff = 'open';
      return { ...p, era, eff };
    });
    const currentPermits = decorated.filter(p => p.era === 'current');
    const priorPermits = decorated.filter(p => p.era === 'prior');
    const notClosedCount = decorated.filter(p => p.eff !== 'complete').length;
    const sumCost = (arr: any[]) => arr.reduce((s, p) => s + (p.estimatedCost || 0), 0);

    // Professionals — aggregate EVERY firm across all permits, deduped by normalized name
    const norm = (n: string) => {
      const toks = (n || '').toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
      const SUF = ['INC', 'LLC', 'LTD', 'CO', 'CORP', 'CORPORATION', 'COMPANY', 'INCORPORATED', 'PC', 'PLLC', 'LP', 'LLP', 'NFP', 'GROUP'];
      while (toks.length > 1 && SUF.includes(toks[toks.length - 1])) toks.pop();
      return toks.join(' ');
    };
    const titleCase = (s: string) => (s || '').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
    type Pro = { name: string; role: string; isDesign: boolean; permitIds: Set<string>; value: number; latestYear: number; latestTime: number; era: 'current' | 'prior' | null; scope: string; key: string };
    const proMap = new Map<string, Pro>();
    const addPro = (name: string | null, roleRaw: string, p: any) => {
      if (!name || !name.trim()) return;
      // skip owner-as-architect duplicates (existing convention)
      if ((p.ownerName || '').toUpperCase().trim() === name.toUpperCase().trim() && roleRaw.toUpperCase().includes('ARCHITECT')) return;
      const key = norm(name);
      if (!key) return;
      const isDesign = /ARCHITECT|ENGINEER/i.test(roleRaw);
      const t = new Date(p.issueDate).getTime();
      const yr = new Date(p.issueDate).getFullYear();
      const existing = proMap.get(key);
      if (!existing) {
        proMap.set(key, {
          name: titleCase(name), role: titleCase(roleRaw), isDesign,
          permitIds: new Set([p.id || p.permitNumber || p.issueDate]),
          value: p.estimatedCost || 0, latestYear: yr, latestTime: t,
          era: p.era, scope: (p.workDescription || p.permitType || '').toLowerCase(), key,
        });
      } else {
        const pid = p.id || p.permitNumber || p.issueDate;
        if (!existing.permitIds.has(pid)) {
          existing.permitIds.add(pid);
          existing.value += p.estimatedCost || 0;
        }
        if (t > existing.latestTime) {
          existing.latestTime = t; existing.latestYear = yr; existing.era = p.era;
          existing.scope = (p.workDescription || p.permitType || '').toLowerCase();
          existing.role = titleCase(roleRaw); existing.isDesign = isDesign;
        }
      }
    };
    for (const p of decorated) {
      if (p.architectName) addPro(p.architectName, p.architectType === 'Self-Certified' ? 'Architect' : 'Architect', p);
      if (Array.isArray(p.contractors)) for (const c of p.contractors) addPro(c.name, c.type || 'Contractor', p);
      if (p.expediterName) addPro(p.expediterName, 'Permit Expediter', p);
    }
    const professionals = Array.from(proMap.values()).sort((a, b) =>
      b.latestYear - a.latestYear || b.permitIds.size - a.permitIds.size || b.value - a.value
    );

    // Takeaway inputs
    const BIG_WORK_THRESHOLD = 100000;
    const biggest = decorated.reduce((m: any, p: any) => (p.estimatedCost || 0) > (m?.estimatedCost || 0) ? p : m, null);
    const bigWork = biggest && (biggest.estimatedCost || 0) >= BIG_WORK_THRESHOLD ? biggest : null;

    return {
      allPermits: decorated, currentPermits, priorPermits, hasSaleDate, saleDateRaw,
      notClosedCount, currentCost: sumCost(currentPermits), priorCost: sumCost(priorPermits),
      totalCost: sumCost(decorated), professionals, bigWork,
      permitYears: decorated.length > 0 ? {
        earliest: new Date(decorated[decorated.length - 1].issueDate).getFullYear(),
        latest: new Date(decorated[0].issueDate).getFullYear(),
      } : null,
    };
  }, [permitsData, pinLookupData]);

  const permitProfessionalsVisible = dobDerived?.professionals.length > 0;
  const isLoadingPermits = isLoadingPermitsViolations;
  const isLoadingViolations = isLoadingPermitsViolations;
  const permitSubsections = buildSubsectionNumbers([
    ['history', !isLoadingPermits],
    ['professionals', permitProfessionalsVisible],
    ['violations', !isLoadingViolations],
  ]);
  const dobFirmList = dobDerived?.professionals.map(p => ({ name: p.name, role: p.role })) || [];
  const { data: dobEnrichment, isLoading: isLoadingDobEnrichment } = useQuery<{ results: Array<{ name: string; matched: boolean; citywide: { permits: number; totalValue: number; lastActiveYear: number | null; mix: string } | null; certs: string[] }>; asOf: string } | null>({
    queryKey: ['/api/dob/professional-enrichment', dobFirmList.map(f => f.name).join('|')],
    enabled: dobFirmList.length > 0,
    queryFn: async () => {
      const token = localStorage.getItem('kyp_auth_token');
      const res = await fetch('/api/dob/professional-enrichment', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ firms: dobFirmList.slice(0, 40) }),
      });
      if (!res.ok) return null;
      return res.json();
    },
    staleTime: 1000 * 60 * 60,
    refetchOnWindowFocus: false,
  });
  const dobEnrichFor = (name: string) => dobEnrichment?.results?.find(r => r.name === name) || null;

  // ---- Step 6: Permits & Violations header takeaway (computed, not AI) ----
  const dobScan = useMemo(() => {
    const permitsOk = !!permitsData && !(permitsData as any).parseError && !(permitsData as any).apiError;
    const openViol = violationsData && !violationsData.parseError && !violationsData.apiError && typeof violationsData.openViolations === 'number'
      ? violationsData.openViolations
      : null;
    if (!dobDerived && !permitsOk && openViol == null) return null;
    const d = dobDerived;
    const permitCount = d?.allPermits.length ?? 0;
    const fmtK = (n: number) => n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M` : n >= 1000 ? `$${Math.round(n / 1000)}K` : `$${Math.round(n)}`;
    let headline: string;
    if (d && permitCount > 0 && d.totalCost > 0 && d.permitYears) {
      headline = `${fmtK(d.totalCost)} of permitted work since ${d.permitYears.earliest}`;
    } else if (d && permitCount > 0) {
      headline = `${permitCount} permit${permitCount !== 1 ? 's' : ''} on record${d.permitYears ? `, ${d.permitYears.earliest}–${d.permitYears.latest}` : ''}`;
    } else {
      headline = 'No permits on record';
    }
    if (openViol === 0) headline += ' — **no open violations**.';
    else if (openViol != null && openViol > 0) headline += ` — **${openViol} open violation${openViol !== 1 ? 's' : ''}**.`;
    else headline += '.';
    return { headline, openViolations: openViol, notClosedCount: d?.notClosedCount ?? 0 };
  }, [dobDerived, permitsData, violationsData]);

  // Reuse settled property-specific evidence. This roll-up never re-scrapes Recorder
  // documents or fetches citywide counts, and all hooks precede the early returns.
  const professionalSources = useMemo(() => ({
    city: facts?.city,
    permitData: permitsData ? {
      permits: permitsData.permits,
      olderPermits: permitsData.olderPermits,
      apiError: (permitsData as any).apiError,
      parseError: (permitsData as any).parseError,
      olderPermitsSummary: permitsData.olderPermitsSummary,
    } : null,
    zoningHistoryData: zoningHistoryData ? {
      items: zoningHistoryData.items?.map((i: any) => ({
        type: i.type, date: i.date, ordinanceId: i.ordinanceId, attachmentUrl: i.attachmentUrl,
        architect: i.architect, zoningAttorney: i.zoningAttorney, decision: i.decision, matchedAddress: i.matchedAddress,
      })), coverage: zoningHistoryData.coverage,
    } : null,
    // pinResolver already filters raw 7pny-nedm rows to the subject PIN.
    // Property-tax bill data and the citywide attorney roll-up are not this source.
    taxAppealData: pinLookupData?.appealHistory ?? null,
    lienData: lienData ? {
      pin: lienData.pin, searchFailed: lienData.searchFailed, scrapedAt: lienData.scrapedAt,
      documents: (lienData.documents ?? lienData.mortgages ?? []).filter((d: any) => d.category === "mortgage").map((d: any) => ({
        category: d.category, documentNumber: d.documentNumber, recordedDate: d.recordedDate,
        grantee: d.grantee, amount: d.amount, isReleased: d.isReleased,
      })),
    } : null,
  }), [facts?.city, permitsData, zoningHistoryData, pinLookupData?.appealHistory, lienData]);
  const professionalSourcesLoading = isLoadingFacts || isLoadingPermitsViolations || isLoadingZoningHistory || isLoadingPinLookup || isLoadingLiens;
  const { data: professionalRecord, isLoading: isProfessionalRecordLoading, isError: professionalsError } = useQuery<ProfessionalRecord>({
    queryKey: ["professional-record", run?.id, isStandaloneReport, professionalSources, debtSnapRec?.snapHash],
    enabled: !!run?.id && !isRunLoading && !professionalSourcesLoading,
    queryFn: async ({ signal }) => {
      const token = localStorage.getItem("kyp_auth_token");
      const response = await fetch(`${isStandaloneReport ? "/api/public/run" : "/api/runs"}/${shareKey ?? run!.id}/professional-record`, {
        method: "POST", credentials: "include", signal,
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(professionalSources),
      });
      if (!response.ok) throw new Error("Professional records could not be loaded");
      return response.json();
    },
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const professionalsLoading = professionalSourcesLoading || isProfessionalRecordLoading;
  const knownProfessionalCount = professionalRecord && (
    professionalRecord.totalNames > 0 ||
    Object.values(professionalRecord.sourceCoverage).every(source => source.status === "available")
  ) ? professionalRecord.totalNames : undefined;

  if (isRunLoading) {
    return (
      <div className="flex h-screen bg-background">
        {!isStandaloneReport && <div className="hidden md:block"><Sidebar /></div>}
        <main className="flex-1 p-8 space-y-8">
          <Skeleton className="h-12 w-1/3" />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
          <Skeleton className="h-64" />
        </main>
      </div>
    );
  }

  if (!isRunLoading && !run && isStandaloneReport) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 px-6 text-center" data-testid="report-link-unavailable">
        <h1 className="font-display text-2xl">This report link isn't available</h1>
        <p className="font-body text-sm text-muted-foreground max-w-md">
          It may have expired or be an older link. Ask the person who sent it for a new one. If this is your report, sign in and open it from your account.
        </p>
        <Button onClick={() => navigateTo('/')}>Go to KnowYourProp</Button>
      </div>
    );
  }

  if (!isRunLoading && !run) {
    navigateTo('/');
    return null;
  }

  // Pre-compute address-scoped business license groups outside JSX to avoid
  // esbuild TSX generic parsing bugs. Effective status and the coherent latest
  // term are intentionally derived here, not from the raw city status alone.
  const bizLicenseGroups = (() => {
    if (!bizLicenseHistoryData?.records?.length) return [];
    const normalizeBusinessName = (value: string) => (value || '')
      .toUpperCase()
      .replace(/[.,]/g, ' ')
      .replace(/\b(INC|LLC|L L C|CORP|CO|LTD|LP|LLP|COMPANY|INCORPORATED)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const groupMap = new Map<string, any>();
    for (const rec of bizLicenseHistoryData.records) {
      const rawName = (rec.businessName || '').trim();
      const key = normalizeBusinessName(rawName);
      if (!groupMap.has(key)) {
        groupMap.set(key, {
          businessName: rawName,
          rawNames: new Set<string>(),
          recordCount: 0,
          licenseTypes: [] as string[],
          earliestIssued: rec.issuedDate || '',
          latestExpiry: rec.expirationDate || '',
          latestStatus: rec.status || '',
          latestStatusLabel: rec.statusLabel || '',
        });
      }
      const g = groupMap.get(key);
      if (rawName) {
        g.rawNames.add(rawName);
        if (rawName.length > g.businessName.length) g.businessName = rawName;
      }
      g.recordCount += 1;
      if (rec.licenseType && !g.licenseTypes.includes(rec.licenseType)) g.licenseTypes.push(rec.licenseType);
      if (rec.issuedDate && (!g.earliestIssued || rec.issuedDate < g.earliestIssued)) g.earliestIssued = rec.issuedDate;
      // Pick ONE coherent "latest" record per business (expiry preferred, issued fallback as the
      // term key) and take its status + expiry together — never mix an old status with a new term.
      const recKey = rec.expirationDate || rec.issuedDate || '';
      if (g.latestTermKey === undefined || recKey > g.latestTermKey) {
        g.latestTermKey = recKey;
        g.latestExpiry = rec.expirationDate || '';
        g.latestStatus = rec.status || '';
        g.latestStatusLabel = rec.statusLabel || '';
      }
    }
    const todayIso = new Date().toISOString().substring(0, 10);
    const groups = (Array.from(groupMap.values()) as Array<{ businessName: string; rawNames: Set<string>; recordCount: number; licenseTypes: string[]; earliestIssued: string; latestExpiry: string; latestStatus: string; latestStatusLabel: string; }>).map(g => {
      const rawIsActive = g.latestStatus === 'AAI';
      const termEnded = !!g.latestExpiry && g.latestExpiry < todayIso;
      let effectiveStatus: 'active' | 'expired' | 'cancelled';
      let effectiveLabel: string;
      if (['AAC', 'REV', 'INV'].includes(g.latestStatus)) {
        effectiveStatus = 'cancelled';
        effectiveLabel = g.latestStatus === 'REV' ? 'Revoked' : g.latestStatusLabel || 'Cancelled';
      } else if (!termEnded) {
        effectiveStatus = 'active';
        effectiveLabel = 'Active';
      } else {
        effectiveStatus = 'expired';
        effectiveLabel = 'Expired';
      }
      const discrepancy = rawIsActive && termEnded;
      const start = g.earliestIssued ? new Date(`${g.earliestIssued}T12:00:00`).getTime() : NaN;
      const end = (g.latestExpiry && g.latestExpiry < todayIso ? g.latestExpiry : todayIso)
        ? new Date(`${g.latestExpiry && g.latestExpiry < todayIso ? g.latestExpiry : todayIso}T12:00:00`).getTime()
        : NaN;
      const tenureYears = Number.isFinite(start) && Number.isFinite(end)
        ? Math.max(0, Math.round((end - start) / (365.25 * 24 * 60 * 60 * 1000)))
        : null;
      return {
        ...g,
        rawNameCount: g.rawNames.size,
        effectiveStatus,
        effectiveLabel,
        discrepancy,
        tenureYears,
      };
    });
    // Most recent activity first: sort by latest license term (expiry, fall back to start),
    // so a business still licensed today sits above one that lapsed years ago.
    groups.sort((a, b) => (b.latestExpiry || b.earliestIssued || '').localeCompare(a.latestExpiry || a.earliestIssued || ''));
    return groups;
  })();
  const bizActiveCount = bizLicenseGroups.filter(g => g.effectiveStatus === 'active').length;
  const bizSinceYear = bizLicenseGroups.reduce((min: number | null, group: any) => {
    const year = group.earliestIssued ? parseInt(group.earliestIssued.substring(0, 4), 10) : NaN;
    return Number.isFinite(year) ? min === null || year < min ? year : min : min;
  }, null);
  const bizLongestGroup = bizLicenseGroups.reduce((longest: any, group: any) =>
    !longest || (group.tenureYears ?? 0) > (longest.tenureYears ?? 0) ? group : longest, null);
  const bizLongestYears = bizLongestGroup?.tenureYears ?? null;
  const businessLicensesTakeaway = isLoadingBizLicenseHistory ? (
    <Skeleton className="h-4 w-80" data-testid="business-licenses-takeaway-skeleton" />
  ) : bizLicenseGroups.length > 0 ? (
    `${bizLicenseGroups.length} businesses since ${bizSinceYear ?? 'the earliest record'} — ${bizActiveCount} active${bizLongestYears != null && bizLongestYears > 10 && bizLongestGroup ? `, and ${bizLongestGroup.businessName} held a ${bizLongestGroup.licenseTypes[0] || 'license'} for ${bizLongestYears} years` : ''}.`
  ) : (
    "No business license has ever been issued at this address."
  );
  const businessLicensesBadge = isLoadingBizLicenseHistory
    ? undefined
    : bizLicenseGroups.length > 0
      ? `${bizLicenseGroups.length} RECORDS · ${bizActiveCount} ACTIVE`
      : "NONE ON RECORD";
  const fmtBizDate = (value: string) => {
    if (!value) return 'Not recorded';
    const date = new Date(`${value}T12:00:00`);
    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  };
  const bizLicenseTypeLabel = (value: string) => {
    if (/^Retail Food Establishment$/i.test(value)) return 'Retail Food';
    if (/Liquor\s*-\s*Consumption on Premises/i.test(value)) return 'Consumption on Premises';
    return value.length > 34 ? `${value.slice(0, 33).trimEnd()}…` : value;
  };


  // Childcare readers follow the single Project Use Analysis area selector.
  const childcareAccessTabs = (
    areaViewMode === 'zip' ? (
        isLoadingChildcare ? <Skeleton className="h-20 w-full" /> : childcareData ? (
        <ChildcareDemandMeter data={childcareData} locationLabel={`ZIP ${facts?.zipCode ?? ''}`} showInterpretation={false} />
      ) : <div className="kyp-status-empty" role={isChildcareError ? "alert" : "status"}>Childcare access data not available for this ZIP code.</div>
    ) : (
        isLoadingCommunityChildcare ? <Skeleton className="h-20 w-full" /> : communityChildcareData ? (
        <ChildcareDemandMeter data={communityChildcareData} locationLabel={facts?.communityArea ?? 'Community Area'} showInterpretation={false} />
      ) : <div className="kyp-status-empty" role={isCommunityChildcareError ? "alert" : "status"}>Childcare access data not available for this community area.</div>
    )
  );

  // ---- Step 5: accordion row metadata (single source: scanBuilder + registry) ----
  const accScanSections = buildScanSections({
    dobScan,
    transitTakeaway,
    transitData,
    crimeTakeaway,
    crimeTractData: crimeTractData as any,
    hmdaTakeaway,
    compsData,
    effectiveCompatibility,
    assemblage,
    incMeta,
    newsTakeaway: newsTakeaway as any,
    hasSiteNews: !!(newsTakeaway?.meta?.length) || (addressNewsData?.articles?.length || 0) + (coParcelAddressNewsData?.articles?.length || 0) > 0,
    nnTakeaway: nnTakeaway as any,
    corridor: corridorRollupReady ? corridorNewsData : null,
    lienDistress,
    lienData,
    isLoadingLiens: isCheckingTitle,
    businessLicenses: nearbyLicensesData,
    development: upcomingDevsData,
    professionalCount: knownProfessionalCount,
    professionGroups: professionalRecord?.groupCount,
  });
  const ACC_CUSTOM_META: Record<string, { title: string; summary: string; info: string[] }> = {
    professionals: { title: "Professional Record", summary: "Everyone on the public record who has worked on this address, by profession.", info: ["Permit contacts — contractors, architects, expediters", "Zoning attorneys and Board representatives", "Tax appeal attorneys", "Recorded lenders"] },
    listing: { title: "Active Listing", summary: "Live listing status for this address — price, status and terms.", info: ["AI listing lookup", "Price, status & broker", "Rent roll / unit mix when published"] },
    businessLicenses: { title: REPORT_SECTION_TITLES.businessLicenses, summary: "Every business ever licensed at this address.", info: ["City of Chicago license records", "Operator, term and license class", "Active, expired and revoked"] },
    zoningHistory: { title: REPORT_SECTION_TITLES.zoningHistory, summary: "Every rezoning and Zoning Board case found for this property.", info: ["City Council filings", "Zoning Board decisions", "Filing documents and named professionals"] },
    analysis: { title: "Project Use Analysis", summary: "Deep-dive analysis for your selected use.", info: ["Demand & demographics for your use", "Nearby competitors", "Use-specific estimators"] },
    potential: { title: "Development Potential & Rental Market", summary: "FAR, buildable envelope and rental potential.", info: ["FAR & buildable envelope", "Market rents (RentCast)", "Short-term rental (Airbnb)", "Commercial listings"] },
    proximity: { title: "Proximity", summary: "Distances and nearby property conditions around this address.", info: ["Nearby destinations", "Vacant and abandoned buildings", "Data sources and search radii"] },
    schools: { title: "Schools & Childcare", summary: "Nearby childcare resources and CPS schools within 1.5 miles.", info: ["INCCRRA childcare supply", "Chicago Public Schools", "Attendance boundaries are not yet checked against this address"] },
    entCulture: { title: "Entertainment & Culture", summary: "Dining recognition, murals, landmarks and galleries within 1 mile.", info: ["Michelin Guide", "James Beard Foundation", "Chicago Mural Registry", "Chicago Landmarks", "Chicago business licences"] },
    historic: { title: "Historic Status", summary: "Chicago Historic Resources Survey rating and designation signals.", info: ["CHRS survey rating", "Municipal designation signals", "Demolition-hold rule", "Credit eligibility requirements"] },
    countyRecord: { title: "Parcel & Building Details", summary: "Cook County Assessor and Treasurer record for the subject parcel.", info: ["Parcel and structure facts", "Recorded unit configuration", "Assessor valuation inputs", "PIN and source links"] },
    propertyTax: { title: "Property Taxes", summary: "What this parcel is billed, assessed at, exempt from and has appealed.", info: ["Cook County Treasurer billing", "Assessor values and assessment history", "Board of Review appeals and outcomes"] },
    market: { title: "Mortgage & Lending Market", summary: "Who lends here, on what terms, and what has been changing hands.", info: ["Residential mortgage market (HMDA)", "Area transaction trends", "Recently sold comps", "Commercial lending — SBA 504", "Commercial lending — SBA 7(a)"] },
  };
  const propertyTaxYears = propertyTaxData?.taxYears ?? [];
  const taxRows = taxBillRows(propertyTaxData);
  const lastCompleteTaxYear = lastFullBill(propertyTaxData);
  const propertyAssessments = pinLookupData?.assessedValues ?? [];
  const latestPropertyAssessment = propertyAssessments[0] ?? null;
  const finalAssessedTotal = latestPropertyAssessment
    ? (latestPropertyAssessment.boardTotal ?? latestPropertyAssessment.certifiedTotal)
    : null;
  const landAssessedValue = latestPropertyAssessment
    ? (latestPropertyAssessment.boardLand ?? latestPropertyAssessment.certifiedLand)
    : null;
  const buildingAssessedValue = latestPropertyAssessment
    ? (latestPropertyAssessment.boardBuilding ?? latestPropertyAssessment.certifiedBuilding)
    : null;
  const assessorClassCode = String(latestPropertyAssessment?.propertyClass ?? "").trim();
  const assessorClassPrefix = /^\d{3}$/.test(assessorClassCode) ? assessorClassCode[0] : null;
  const assessmentLevelPercent = assessorClassPrefix === "2"
    ? 10
    : assessorClassPrefix === "5"
      ? 25
      : null;
  const assessorImpliedMarketValue = finalAssessedTotal !== null && finalAssessedTotal > 0 && assessmentLevelPercent !== null
    ? finalAssessedTotal / (assessmentLevelPercent / 100)
    : null;
  const effectiveTaxRate = lastCompleteTaxYear && assessorImpliedMarketValue
    ? lastCompleteTaxYear.billed / assessorImpliedMarketValue * 100
    : null;
  const landSharePercent = finalAssessedTotal && landAssessedValue !== null
    ? landAssessedValue / finalAssessedTotal * 100
    : null;
  const propertyAppeals = (pinLookupData?.appealHistory ?? [])
    .slice()
    .sort((a, b) => Number(b.taxYear) - Number(a.taxYear));
  const assessorAppeals = pinLookupData?.assessorAppeals;
  const successfulAppeals = propertyAppeals.filter((appeal) => appeal.borTotalValue < appeal.assessorTotalValue);
  const exemptionRecords = [...(pinLookupData?.exemptionHistory ?? [])].sort((a, b) => Number(b.year) - Number(a.year));
  const currentExemptionRecord = exemptionRecords[0] ?? null;
  const currentExemptionTypes = EXEMPTION_TYPES;
  const visibleExemptionTypes = currentExemptionTypes.filter(([key]) =>
    exemptionRecords.some((row) => exemptionReceived(row, key)));
  const onFileExemptions = currentExemptionRecord
    ? currentExemptionTypes.filter(([key]) => exemptionReceived(currentExemptionRecord, key))
    : [];
  const hasOwnerOccupancyEvidence = onFileExemptions.some(([key]) =>
    ["homeowner", "longtimeHomeowner", "senior", "seniorFreeze", "disabledPersons", "disabledVeterans", "returningVeterans"].includes(String(key))
  );
  const normalizedOwnerName = (derivedOwnerName ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const currentOwnerAppeals = normalizedOwnerName.length >= 6
    ? propertyAppeals.filter((appeal) => {
      const appellant = String(appeal.appellant ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
      // Board of Review appellant names are sometimes truncated at the end.
      return appellant === normalizedOwnerName ||
        (appellant.length >= 16 &&
          normalizedOwnerName.startsWith(appellant) &&
          normalizedOwnerName.length - appellant.length <= 4);
    })
    : [];
  const currentOwnerAppealWins = currentOwnerAppeals.filter((appeal) => appeal.borTotalValue < appeal.assessorTotalValue).length;
  const priorWinningAppeal = successfulAppeals.find((appeal) => !currentOwnerAppeals.includes(appeal));
  const pendingUnverifiedTaxBill = propertyTaxData?.treasurerLookupStatus === "pending"
    && !hasTaxBillEvidence(propertyTaxData);
  const propertyTaxStatusLabel = pendingUnverifiedTaxBill ? "Loading bill"
    : propertyTaxData?.zeroTaxReview?.matchedZeroAmountYears.length && !hasTaxBillEvidence(propertyTaxData)
      ? propertyTaxData.zeroTaxReview.assessmentClass?.toUpperCase() !== "EX"
        ? "Prior exemption recorded" : "Exemption recorded"
    : propertyTaxData?.paymentStatus === "current"
    ? "Taxes current"
    : propertyTaxData?.paymentStatus === "due"
    ? "Balance due"
    : propertyTaxData?.paymentStatus === "delinquent"
      ? "Delinquent balance"
      : propertyTaxData?.paymentStatus === "sold"
        ? "Tax sale recorded"
        : propertyTaxData?.paymentStatus === "unknown"
          ? !hasTaxBillEvidence(propertyTaxData) ? "Treasurer unavailable" : "Status unverified"
          : propertyTaxData?.paymentStatus === null && propertyTaxYears.length === 0
            ? "Loading bill"
          : null;
  const propertyTaxTakeaway = pendingUnverifiedTaxBill
    ? "Retrieving the Treasurer bill. Assessor values are available while the bill lookup completes."
    : propertyTaxData?.paymentStatus === "due"
    ? "A balance is due on the latest bill. The county does not mark it delinquent."
    : propertyTaxData?.paymentStatus === "delinquent"
    ? "Delinquent balance reported — verify the payoff with the Treasurer before closing."
    : propertyTaxData?.paymentStatus === "sold"
      ? "A tax sale is reported — confirm redemption status with the County Clerk."
      : propertyTaxData?.paymentStatus === "unknown"
        ? "The Treasurer could not verify the bill; confirm the current amount and status directly."
        : lastCompleteTaxYear
          ? `Last complete bill: TY${lastCompleteTaxYear.year} · $${lastCompleteTaxYear.billed.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${propertyTaxData?.paymentStatus === "current" ? " · paid/current" : ""}.`
          : propertyTaxData?.isStale
            ? "The last Treasurer refresh did not return a complete bill; confirm current tax details directly."
            : "Cook County Treasurer billing and Assessor valuation records for this parcel.";
  const propertyTaxBadgeTone = propertyTaxData?.paymentStatus === "delinquent" || propertyTaxData?.paymentStatus === "sold"
    ? "r" as const
    : propertyTaxData?.paymentStatus === "current"
      ? "g" as const
      : "indigo" as const;
  const propertyTaxBadge = propertyTaxStatusLabel
    ?? (propertyTaxData ? undefined : isLoadingPropertyTax ? "Checking" : undefined);
  const propertyTaxSubsections = buildSubsectionNumbers([
    ["bill", !!propertyTaxData || isLoadingPropertyTax],
    ["assessed", !!latestPropertyAssessment],
    ["exemptions", !!pinLookupData],
    ["appeals", !!pinLookupData],
  ]);
  const listingChecking = generateListingSnapshot.isPending || (!listingSnapshotFetched && !isListingSnapshotError);
  const market = marketStatus(listingSnapshot, pinLookupData?.saleHistory);
  const listingNeverChecked = !listingSnapshot && !isListingSnapshotError && !generateListingSnapshot.isError && !listingChecking;
  const listingStillChecking = listingChecking || listingNeverChecked;
  const listingCheckedDate = listingSnapshot?.checkedAt && !Number.isNaN(new Date(listingSnapshot.checkedAt).getTime())
    ? new Date(listingSnapshot.checkedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : 'date unavailable';
  const listingParseNumber = (value: unknown): number | null => {
    const text = String(value ?? "").trim().toLowerCase();
    const leadingWord = text.match(/^[a-z]+/)?.[0];
    const wordNumbers: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
    if (leadingWord && wordNumbers[leadingWord]) return wordNumbers[leadingWord];
    const parsed = typeof value === "number" ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const listingApartments = unitInputs.county?.dwellings ?? null;
  const listingLotSize = listingParseNumber(propertyTaxData?.landSquareFeet);
  const listingZoningLotPerUnit = listingParseNumber(zoningInfo?.minLotAreaPerUnit);
  const listingZoningMaxUnits = listingLotSize && listingZoningLotPerUnit && listingZoningLotPerUnit > 0
    ? Math.floor(listingLotSize / listingZoningLotPerUnit)
    : null;
  const listingPermitYears = (dobDerived?.allPermits ?? [])
    .map((permit: any) => new Date(permit.issueDate).getFullYear())
    .filter((year: number) => Number.isFinite(year));
  const listingChecks = listingSnapshot && listingSnapshot.status !== "not_found"
    ? buildListingChecks(listingSnapshot.claims, {
        annualTaxes: listingParseNumber(propertyTaxData?.totalAnnualTaxAmount),
        lotSizeSf: listingLotSize,
        assessorApartments: listingApartments,
        yearBuilt: listingParseNumber(propertyTaxData?.yearBuilt ?? pinLookupData?.characteristicsData?.yearBuilt),
        zoningMaxUnits: listingZoningMaxUnits,
        permitYears: listingPermitYears,
      })
    : [];
  const listingDisplayUnits = listingSnapshot?.unitCount && listingSnapshot.unitCount > 0
    ? listingSnapshot.unitCount
    : listingApartments;
  const listingDom = listingSnapshot ? daysOnMarketVerdict(listingSnapshot.daysOnMarket, listingDisplayUnits, listingSnapshot.listedDate) : null;
  const listingWrongChecks = listingChecks.filter((check) => check.result === "wrong");
  const listingDiffersChecks = listingChecks.filter((check) => check.result === "differs");
  const listingMaterialCheck = listingWrongChecks[0] ?? listingDiffersChecks[0] ?? null;
  const listingTakeaway = listingChecking && !listingSnapshot ? (
    <Skeleton className="h-4 w-64" data-testid="listing-takeaway-skeleton" />
  ) : listingNeverChecked ? (
    "The listing lookup starts automatically when this report is unlocked."
  ) : listingSnapshot?.status === "not_found" ? (
    `No public listing found on the major listing sites. Checked ${listingCheckedDate}.`
  ) : isListingSnapshotError || generateListingSnapshot.isError ? (
    "Listing check unavailable — try again."
  ) : listingSnapshot ? (
    <>
      {market?.state === 'for_sale' && listingSnapshot.listPrice != null ? `Asking $${listingSnapshot.listPrice.toLocaleString()}` : [market?.label, market?.detail].filter(Boolean).join(' · ')}
      {market?.state.startsWith('for_') && listingDom && (listingDom.tone === "orange" || listingDom.tone === "red") ? ` — ${listingSnapshot.daysOnMarket} days unsold` : ""}
      {listingMaterialCheck
        ? `, ${listingClaimLabel(listingMaterialCheck.field)} ${listingMaterialCheck.result === "wrong" ? "conflicts with the public record" : "needs confirmation"}`
        : listingChecks.length > 0 && listingChecks.every((check) => check.result === "match")
          ? " — every claim we can check matches the record."
          : listingChecks.length > 0
            ? " — public-record checks are still incomplete."
            : "."}
    </>
  ) : (
    "Live listing status for this address — price, status and terms."
  );
  const listingBadge = !listingSnapshot
    ? undefined
    : listingSnapshot.status === "not_found"
      ? "UNLISTED"
    : listingWrongChecks.length > 0
      ? `${listingWrongChecks.length} wrong · ${listingDiffersChecks.length} to confirm`
      : listingDiffersChecks.length > 0
        ? `${listingDiffersChecks.length} to confirm`
        : listingChecks.length > 0 && listingChecks.every((check) => check.result === "match")
          ? "all claims check out"
          : undefined;
  const zoningHistorySearchStatus = zoningHistoryStatus(zoningHistoryData?.coverage, zoningHistoryView.actionCount, isZoningHistoryError);
  const zoningHistoryTakeaway = isLoadingZoningHistory ? (
    <Skeleton className="h-4 w-72" data-testid="zoning-history-takeaway-skeleton" />
  ) : isZoningHistoryError ? zoningHistorySearchStatus.summary : zoningHistoryView.takeaway;
  const zoningHistoryBadge = !isLoadingZoningHistory
    ? zoningHistorySearchStatus.badge
    : undefined;
  const historicStatusTakeaway = isLoadingLandmark
    ? <Skeleton className="h-4 w-72" data-testid="historic-status-takeaway-skeleton" />
    : !landmarkData
    ? "Unable to check landmark status."
    : !landmarkIsRelevant
    ? "No historic designation on record."
    : landmarkData.colorTag
    ? `${landmarkData.colorTag}-rated historic resource${landmarkData.decade ? ` · ${landmarkData.decade}s` : ''}.`
    : landmarkData.landmarkDistrictName
    ? `Within ${landmarkData.landmarkDistrictName}.`
    : "Historic resource on record.";
  const historicStatusBadge = !isLoadingLandmark && landmarkData && landmarkIsRelevant
    ? landmarkData.colorTag
      ? `${landmarkData.colorTag} TAG`
      : landmarkData.isLandmarkDistrict
      ? "LANDMARK DISTRICT"
      : "DESIGNATED"
    : undefined;
  const zoningPermission = selectedProjectType ? effectiveCompatibility?.permission : null;
  const zoningTakeaway = isPlannedDevelopment
    ? `${facts?.zoning} — use permissions depend on the adopted Planned Development ordinance.`
    : !zoningPermission
    ? `${facts?.zoning || 'Zoning'} — pick a use and it is tested against the district.`
    : zoningPermission === 'permitted'
      ? `A ${selectedProjectType} is allowed by right in ${facts?.zoning}.`
      : zoningPermission === 'special_use'
        ? `A ${selectedProjectType} needs Special Use approval in ${facts?.zoning} — a ZBA hearing, not a rezoning.`
        : zoningPermission === 'conditional'
        ? effectiveCompatibility?.message ?? ''
        : effectiveCompatibility?.prohibitedBy ? effectiveCompatibility.message
        : `A ${selectedProjectType} is not allowed in ${facts?.zoning} — it needs a City Council map amendment.`;
  // Only replace findings during the initial fetch, not a refresh with cached data.
  const checkingHeaders: Record<string, boolean> = {
    ownership: isCheckingTitle && !lienDistress?.hasForeclosureActive
      && !lienDistress?.lis?.activeCount && !(lienDistress?.liens?.activeCount ?? lienData?.activeLienCount ?? 0),
    propertyTax: isLoadingPropertyTax && !propertyTaxData,
    listing: listingChecking && !listingSnapshot,
    businessLicenses: isLoadingBizLicenseHistory && !bizLicenseHistoryData,
    zoningHistory: isLoadingZoningHistory && !zoningHistoryData,
    historic: isLoadingLandmark && !landmarkData,
    permits: isLoadingPermitsViolations && !combinedPermitViolations,
    professionals: professionalsLoading && !professionalRecord,
    market: (isLoadingHmda || isLoadingComps) && !hmdaData && !compsData && !hmdaTakeaway?.headline,
    transit: isLoadingTransit && !transitData,
    crime: isLoadingCrime && !crimeData && !crimeTractData,
    newBusinessLicenses: isLoadingNearbyLicenses && !nearbyLicensesData,
    incentives: (isLoadingIncentives || isLoadingLocationIncentives) && !incentivesData && !locationIncentivesData,
  };
  // New badges fill only previously blank headers. A missing response is never a zero.
  const headerHasCoordinates = Number.isFinite(facts?.lat) && Number.isFinite(facts?.lon)
    && facts?.lat != null && facts?.lon != null;
  const headerLotSf = headerBadgeNumber(run?.manualLandSqFt || propertyTaxData?.landSquareFeet || pinLookupData?.commercialData?.landSf);
  const headerCompanionLotSf = run?.manualLandSqFt ? 0
    : headerBadgeNumber(coParcelTaxData?.landSquareFeet || coParcelLookupData?.commercialData?.landSf);
  const headerFar = headerBadgeNumber(zoningInfo?.maxFAR);
  const headerPotentialBadge = headerFarCeilingBadge({
    lotSf: headerLotSf,
    maxFar: headerFar,
    hasCompanion: !!coParcelPin,
    companionLotSf: headerCompanionLotSf,
    manualCombinedLot: !!run?.manualLandSqFt,
  });
  const headerCountyFacts = headerCountyRecordBadge({
    years: [
      propertyTaxData?.yearBuilt,
      pinLookupData?.characteristicsData?.yearBuilt,
      pinLookupData?.commercialData?.yearBuilt,
    ],
    buildingAreas: [
      propertyTaxData?.buildingSquareFeet,
      pinLookupData?.characteristicsData?.buildingSf,
      pinLookupData?.commercialData?.bldgSf,
    ],
  });
  const headerSchoolIds = new Set([
    ...(schoolsData?.elementary ?? []), ...(schoolsData?.middle ?? []), ...(schoolsData?.high ?? []),
  ].map((school, index) => school.schoolId != null ? `id-${school.schoolId}` : `record-${index}`));
  const headerCultureSources = [michelinData, jbaData, muralsData, designatedLandmarksData, artGalleriesData];
  const headerCultureEntries = [
    ...(michelinData?.restaurants ?? []), ...(jbaData?.restaurants ?? []), ...(muralsData?.murals ?? []),
    ...(designatedLandmarksData?.landmarks ?? []), ...(artGalleriesData?.galleries ?? []),
  ];
  const headerCultureCount = new Set(headerCultureEntries.map((entry, index) => {
    const place = entry as { name?: string; title?: string };
    return (place.name || place.title)?.trim().toLowerCase() || `record-${index}`;
  })).size;
  const headerCultureLoading = isLoadingMichelin || isLoadingJBA || isLoadingMurals
    || isLoadingDesignatedLandmarks || isLoadingArtGalleries;
  const headerCultureError = isMichelinError || isJBAError || isMuralsError
    || isDesignatedLandmarksError || isArtGalleriesError;
  const headerAnalysisData = isDaycare ? googlePlacesDaycareData : googlePlacesData;
  const headerAnalysisReady = placesConfirmed && headerAnalysisData?.status !== "pending"
    && Array.isArray(headerAnalysisData?.places);
  const headerParkFt = headerBadgeNumber(proximityData?.park?.distanceFt);
  const headerPopulation = censusACSData?.zip?.metrics?.find(metric => metric.label === "Population");
  const headerPopulationNumber = headerBadgeNumber(headerPopulation?.value);
  const headerMarketYear = hmdaData ? Object.keys(hmdaData).map(Number).filter(Number.isFinite).sort((a, b) => b - a)[0] : undefined;
  const headerMarketStats = headerMarketYear != null ? hmdaData?.[headerMarketYear as keyof typeof hmdaData]?.community
    ?? hmdaData?.[headerMarketYear as keyof typeof hmdaData]?.tract : undefined;
  const headerAreaLoans = headerMarketStats && "byAction" in headerMarketStats
    ? headerBadgeNumber(headerMarketStats.byAction.find(action => action.key === "1")?.count) : null;
  const headerSiteNewsLoaded = !!addressNewsData && (!coParcelAddress || !!coParcelAddressNewsData);
  const headerSiteArticles = [...(addressNewsData?.articles ?? []), ...(coParcelAddressNewsData?.articles ?? [])];
  const headerPropertyArticleCount = new Set(headerSiteArticles.map(article => article.url)).size;
  const headerNearbyPermitCount = nearbyConstructionData && Array.isArray(nearbyConstructionData.permits)
    ? nearbyConstructionData.permits.length : null;
  const headerDevelopmentApplicationCount = upcomingDevsData && Array.isArray(upcomingDevsData.dpdApplications)
    ? upcomingDevsData.dpdApplications.length : null;
  const headerZoningHistoryIncomplete = !!zoningHistoryData && (
    zoningHistoryData.coverage?.cityCouncil?.complete !== true || zoningHistoryData.coverage?.zba?.checked !== true
  );
  const projectAnalysisApplicable = (isDaycareOrSchool || isGrocery || isGasStation || isAutoService || isSeniorCare || isHotel || isRestaurant || isCoffeeShop || isBar || isCannabis || !!googlePlacesSearchTerm);
  const headerFallbackStates: Record<string, HeaderBadgeState> = {
    ownership: { loading: isCheckingTitle, hasData: !!lienData, error: !!lienData?.searchFailed, emptyLabel: "Status unknown" },
    propertyTax: {
      checked: !!run?.address || !!countyRecords.pin,
      hasData: !!propertyTaxData && !propertyTaxData.error,
      label: !propertyTaxData || propertyTaxData.error ? countyRecords.billState.label : undefined,
      emptyLabel: "Status unverified",
    },
    historic: {
      loading: isLoadingLandmark, checked: headerHasCoordinates, hasData: !!landmarkData,
      label: landmarkData?.colorTag ? `${landmarkData.colorTag}-rated` : undefined,
      emptyLabel: "No historic flags found",
    },
    zoning: { loading: isLoadingZoning, hasData: !!zoningInfo, emptyLabel: "Status not verified" },
    zoningHistory: {
      loading: isLoadingZoningHistory, hasData: !!zoningHistoryData, incomplete: headerZoningHistoryIncomplete,
      label: zoningHistoryView.actionCount > 0 ? `${zoningHistoryView.actionCount} recorded actions` : undefined,
      emptyLabel: "No actions found",
    },
    potential: {
      loading: isLoadingZoning || isLoadingPropertyTax, hasData: !!zoningInfo,
      label: isPlannedDevelopment ? "PD review needed"
        : headerPotentialBadge,
      emptyLabel: "Inputs needed",
    },
    incentives: { loading: isLoadingIncentives || isLoadingLocationIncentives, checked: headerHasCoordinates,
      hasData: !!incentivesData || !!locationIncentivesData, emptyLabel: "Eligibility to confirm" },
    transit: { loading: isLoadingTransit, checked: headerHasCoordinates, hasData: !!transitData, emptyLabel: "Status not verified" },
    crime: { loading: isLoadingCrime, checked: headerHasCoordinates, hasData: !!crimeData || !!crimeTractData, emptyLabel: "Comparison unavailable" },
    businessLicenses: { loading: isLoadingBizLicenseHistory, hasData: !!bizLicenseHistoryData, emptyLabel: "Status not verified" },
    valuation: { hasData: true, label: valuationMetricBadge, emptyLabel: "Inputs needed" },
    listing: {
      loading: listingChecking && !listingSnapshot, checked: !listingNeverChecked, error: isListingSnapshotError || generateListingSnapshot.isError,
      hasData: !!listingSnapshot, emptyLabel: "Listed · Checks incomplete",
    },
    countyRecord: {
      checked: !!run?.address || !!countyRecords.pin,
      hasData: !!pinLookupData || !!propertyTaxData,
      label: headerCountyFacts || countyRecords.state.label, emptyLabel: "Year / area unavailable",
    },
    permits: { loading: isLoadingPermitsViolations, hasData: !!combinedPermitViolations, emptyLabel: "Status not verified" },
    analysis: {
      loading: isDaycare ? isLoadingGooglePlacesDaycare : isLoadingGooglePlaces,
      hasData: !selectedProjectType || headerAnalysisReady,
      label: !selectedProjectType ? "Select a use" : headerAnalysisReady ? `${headerAnalysisData.places.length}${headerAnalysisData.capped ? '+' : ''} nearby competitors` : undefined,
      checked: !selectedProjectType || placesConfirmed, emptyLabel: "Analysis unavailable",
      applicable: !selectedProjectType || projectAnalysisApplicable,
    },
    newBusinessLicenses: { loading: isLoadingNearbyLicenses, error: isErrorNearbyLicenses, checked: headerHasCoordinates,
      hasData: !!nearbyLicensesData, emptyLabel: "Status not verified" },
    market: {
      loading: isLoadingHmda || isLoadingComps || isLoadingTransactionTrends || isLoadingSBALoans,
      checked: !!facts?.tractGeoid || !!facts?.communityArea || !!facts?.zipCode,
      hasData: !!hmdaData || !!compsData || !!transactionTrendsData || !!sbaLoansData,
      label: marketMetricBadgeState.runId === id ? marketMetricBadge || "Selected market data unavailable"
        : headerAreaLoans != null ? `${headerAreaLoans.toLocaleString()} area loans closed · ${headerMarketYear}` : undefined,
      emptyLabel: "Partial market data",
    },
    proximity: {
      loading: isLoadingProximity || isLoadingPinLookup, checked: !!pinLookupData?.pin || isLoadingPinLookup,
      hasData: !!proximityResponse,
      label: headerParkFt != null ? `Park ${(headerParkFt / 5280).toFixed(2)} mi` : undefined, emptyLabel: "Distance unavailable",
    },
    schools: { loading: isLoadingSchools, error: isSchoolsError, checked: headerHasCoordinates, hasData: !!schoolsData,
      label: schoolsData ? `${headerSchoolIds.size} nearby schools` : undefined },
    entCulture: {
      loading: headerCultureLoading, checked: headerHasCoordinates, error: headerCultureError,
      hasData: headerCultureSources.some(Boolean),
      incomplete: headerCultureSources.some(Boolean) && (!headerCultureSources.every(Boolean) || headerCultureError),
      label: headerCultureSources.every(Boolean) ? `${headerCultureCount} nearby places` : undefined,
    },
    corridor: {
      loading: isLoadingCorridorNews, checked: headerHasCoordinates, hasData: !!corridorNewsData,
      applicable: corridorNewsData ? corridorNewsData.is_near_corridor !== false : undefined,
      emptyLabel: "Activity not verified",
    },
    development: {
      loading: isLoadingUpcomingDevs || isLoadingNearbyConstruction, checked: headerHasCoordinates,
      hasData: !!upcomingDevsData || !!nearbyConstructionData,
      label: headerNearbyPermitCount != null && headerDevelopmentApplicationCount != null
        ? `${headerNearbyPermitCount} permits · ${headerDevelopmentApplicationCount} applications`
        : headerNearbyPermitCount != null ? `${headerNearbyPermitCount} nearby permits`
        : headerDevelopmentApplicationCount != null ? `${headerDevelopmentApplicationCount} applications` : undefined,
      emptyLabel: "Project count unavailable",
    },
    people: {
      loading: isLoadingCensusACS, checked: !!facts?.zipCode || !!facts?.communityArea, hasData: !!censusACSData,
      label: headerPopulationNumber != null ? `ZIP population ${headerPopulationNumber.toLocaleString()}` : undefined,
      emptyLabel: "Population unavailable",
    },
    news: {
      loading: isLoadingAddressNews || (!!coParcelAddress && isLoadingCoParcelAddressNews),
      hasData: headerSiteNewsLoaded,
      label: headerSiteNewsLoaded && headerPropertyArticleCount > 0 ? `${headerPropertyArticleCount} articles to review` : undefined,
      emptyLabel: "No property coverage found",
    },
  };
  const accProps = (rowId: string) => {
    const scan = accScanSections.find((s) => s.id === rowId);
    const custom = ACC_CUSTOM_META[rowId];
    const title = custom?.title || scan?.title || rowId;
    const summary = custom?.summary || scan?.summary || "";
    const verdict: "good" | "watch" | "context" =
      scan?.verdict?.tone === "good" ? "good" : scan?.verdict?.tone === "attention" ? "watch" : "context";
    const checking = checkingHeaders[rowId] === true;
    const currentBadge = checking ? "Checking" : rowId === "zoning" ? zoningPermission === 'permitted' ? 'BY-RIGHT' : zoningPermission === 'special_use' ? 'SPECIAL USE' : zoningPermission === 'conditional' ? 'CHECK CONDITIONS' : effectiveCompatibility?.prohibitedBy ? 'NOT ALLOWED' : zoningPermission ? 'REZONING' : facts?.zoning || undefined : rowId === "propertyTax" ? propertyTaxBadge : rowId === "listing" ? listingBadge : rowId === "businessLicenses" ? businessLicensesBadge : rowId === "zoningHistory" ? zoningHistoryBadge : rowId === "historic" ? historicStatusBadge : scan?.verdict?.label;
    const fallbackBadge = fallbackSummaryBadge(headerFallbackStates[rowId]);
    const pos = accOrder.indexOf(rowId);
    return {
      id: rowId,
      index: (pos < 0 ? accOrder.length : pos) + 1,
      order: (pos < 0 ? accOrder.length : pos) + 1,
      eyebrow: title,
      takeaway: checking ? "Checking records for this section." : rowId === "zoning" ? zoningTakeaway : rowId === "propertyTax" ? propertyTaxTakeaway : rowId === "listing" ? listingTakeaway : rowId === "businessLicenses" ? businessLicensesTakeaway : rowId === "zoningHistory" ? zoningHistoryTakeaway : rowId === "historic" ? historicStatusTakeaway : rowId === "proximity" || rowId === "schools" || rowId === "entCulture" ? summary : scan?.takeaway ?? summary,
      verdict: checking || rowId === "businessLicenses" ? "context" as const : verdict,
      badge: rowId === "ownership" ? (currentBadge || undefined) : (currentBadge || fallbackBadge.label),
      badgeTone: !currentBadge ? fallbackBadge.tone : checking ? "indigo" as const : rowId === "zoning"
        ? zoningPermission === 'permitted' ? "g" as const : zoningPermission ? "o" as const : "indigo" as const
        : rowId === "listing"
        ? listingSnapshot?.status === "not_found"
          ? "indigo" as const
          : listingWrongChecks.length > 0
          ? "r" as const
          : listingDiffersChecks.length > 0
            ? "o" as const
            : listingChecks.length > 0 && listingChecks.every((check) => check.result === "match")
              ? "g" as const
              : undefined
        : rowId === "propertyTax"
          ? propertyTaxBadgeTone
          : rowId === "businessLicenses"
          ? "indigo" as const
          : undefined,
      collapsible: rowId === "listing"
        ? listingSnapshot?.status !== "not_found"
        : rowId === "businessLicenses"
          ? isLoadingBizLicenseHistory || bizLicenseGroups.length > 0
          : true,
      info: (scan?.info || custom?.info || []).join(" · "),
      open: accOpen[rowId] === true,
      onToggle: () => setAccOpen((m) => ({ ...m, [rowId]: !m[rowId] })),
      off: !!accHidden[rowId],
      onToggleOff: () => setAccHidden((m) => ({ ...m, [rowId]: !m[rowId] })),
      dragging: accDragId === rowId,
      over: accOverId === rowId,
      dragHandlers: {
        draggable: true,
        onDragStart: () => setAccDragId(rowId),
        onDragEnd: () => { setAccDragId(null); setAccOverId(null); },
        onDragOver: (e: React.DragEvent<HTMLDivElement>) => { e.preventDefault(); setAccOverId(rowId); },
        onDragLeave: () => setAccOverId((o: string | null) => (o === rowId ? null : o)),
        onDrop: (e: React.DragEvent<HTMLDivElement>) => { e.preventDefault(); if (accDragId) accMove(accDragId, rowId); setAccOverId(null); },
      },
    };
  };

  const peopleSubsections = buildSubsectionNumbers([
    ["languages", true],
    ["demographics", true],
    ["daytimeEconomy", true],
    ["voting", true],
  ]);

  return (
    <div className="flex h-screen bg-background overflow-hidden print:block print:overflow-visible">
      {!isStandaloneReport && (
        <div className="hidden md:block">
          <Sidebar />
        </div>
      )}

      {!isStandaloneReport && sidebarOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setSidebarOpen(false)} />
          <div className="relative z-10 w-64 h-full">
            <Sidebar />
          </div>
        </div>
      )}

      <PrintSettingsDialog
        open={printDialogOpen}
        onOpenChange={setPrintDialogOpen}
        sections={PRINT_SECTIONS}
        onPrint={handlePrint}
        onPrintWithInsight={handlePrintWithInsight}
        insightEnabled={isReportUnlocked}
        projectType={selectedProjectType}
      />

      {/* Section Jump Search Dialog */}
      {sectionSearchOpen && (() => {
        const jumpSections = [
          { label: REPORT_SECTION_TITLES.zoning, icon: Scale, action: () => { setAccHidden((m) => ({ ...m, zoning: false })); setAccOpen((m) => ({ ...m, zoning: true })); return 'section-zoning'; } },
          { label: REPORT_SECTION_TITLES.zoningHistory, icon: Gavel, action: () => { setAccHidden((m) => ({ ...m, zoningHistory: false })); setAccOpen((m) => ({ ...m, zoningHistory: true })); return 'print-section-zoning-history'; } },
          { label: REPORT_SECTION_TITLES.businessLicenses, icon: FileText, action: () => { setAccHidden((m) => ({ ...m, businessLicenses: false })); setAccOpen((m) => ({ ...m, businessLicenses: true })); return 'print-section-business-licenses'; } },
          { label: REPORT_SECTION_TITLES.newBusinessLicenses, icon: FileText, action: () => { setAccHidden((m) => ({ ...m, newBusinessLicenses: false })); setAccOpen((m) => ({ ...m, newBusinessLicenses: true })); return 'section-newBusinessLicenses'; } },
          { label: 'Active Listing Snapshot', icon: Newspaper, action: () => { setAccOpen((open) => ({ ...open, listing: true })); return 'print-section-listing-snapshot'; } },
          { label: 'Permits & Violations', icon: ClipboardCheck, action: () => 'section-permits' },
          { label: 'Historic Status', icon: Landmark, action: () => { setAccHidden((m) => ({ ...m, historic: false })); setAccOpen((m) => ({ ...m, historic: true })); return 'print-section-historic-status'; } },
          { label: 'Ownership & Title', icon: History, action: () => { setAccHidden((m) => ({ ...m, ownership: false })); setAccOpen((m) => ({ ...m, ownership: true })); return 'section-ownership'; } },
          { label: 'Property Tax Records', icon: Receipt, action: () => { setAccOpen((m) => ({ ...m, propertyTax: true })); return 'section-propertyTax'; } },
          { label: 'Lien Search', icon: Lock, action: () => { setAccHidden((m) => ({ ...m, ownership: false })); setAccOpen((m) => ({ ...m, ownership: true })); return 'owner-liens'; } },
          { label: 'Area Transaction Trends', icon: BarChart3, action: () => { setAccHidden((m) => ({ ...m, market: false })); setAccOpen((m) => ({ ...m, market: true })); return 'print-section-mortgage-lending'; } },
          { label: 'Local Mortgage Market (HMDA)', icon: TrendingUp, action: () => { setAccHidden((m) => ({ ...m, market: false })); setAccOpen((m) => ({ ...m, market: true })); return 'print-section-mortgage-lending'; } },
          { label: 'SBA Commercial Loans', icon: CreditCard, action: () => { setAccHidden((m) => ({ ...m, market: false })); setAccOpen((m) => ({ ...m, market: true })); return 'print-section-mortgage-lending'; } },
          { label: 'Recently Sold Comps', icon: Home, action: () => { setAccHidden((m) => ({ ...m, market: false })); setAccOpen((m) => ({ ...m, market: true })); return 'print-section-mortgage-lending'; } },
          { label: 'Location Incentives', icon: DollarSign, action: () => { setSectionOpen('locationIncentives', true); return 'print-section-location-incentives'; } },
          { label: 'Transit & Access', icon: Train, action: () => { setSectionOpen('transitAccess', true); return 'print-section-transit'; } },
          { label: 'Demographics & Population', icon: Users, action: () => { setSectionOpen('demographics', true); return 'print-section-demographics'; } },
          { label: 'Crime Statistics', icon: AlertTriangle, action: () => 'section-crime' },
          { label: 'Election & Voting Data', icon: Vote, action: () => { setSectionOpen('voting', true); return 'print-section-political'; } },
          { label: 'Schools Nearby', icon: GraduationCap, action: () => { setAccOpen((m) => ({ ...m, schools: true })); setSectionOpen('schools', true); return 'print-section-schools-daycare'; } },
          { label: 'Day Care / Childcare Access', icon: Baby, action: () => { setAccOpen((m) => ({ ...m, proximity: true, schools: true })); setSectionOpen('schools', true); return 'print-section-schools-daycare'; } },
          ...(isDaycareOrSchool ? [
            { label: 'Childcare Access (Project Analysis)', icon: Baby, action: () => { setAccOpen((current) => ({ ...current, analysis: true })); return 'print-section-childcare'; } },
            { label: 'Childcare Demographics', icon: Users, action: () => { setAccOpen((current) => ({ ...current, analysis: true })); return 'print-section-childcare-demographics'; } },
          ] : []),
          { label: 'Short-Term Rentals (Airbnb)', icon: Home, action: () => { setSectionOpen('developmentPotential', true); setSectionOpen('airbnb', true); return 'section-airbnb'; } },
          { label: 'Market Rent Estimates', icon: DollarSign, action: () => { setSectionOpen('developmentPotential', true); setSectionOpen('rentcast', true); return 'section-rentcast'; } },
          { label: 'Upcoming Real Estate Developments', icon: HardHat, action: () => { setAccOpen((m) => ({ ...m, development: true })); return 'development-proposed'; } },
          { label: 'ZBA Activity', icon: Gavel, action: () => { setAccOpen((m) => ({ ...m, development: true })); return 'development-zba'; } },
            { label: 'New Construction', icon: HardHat, action: () => { setAccOpen((m) => ({ ...m, development: true })); return 'print-section-new-construction'; } },
          { label: 'Neighborhood Amenities', icon: Star, action: () => { setSectionOpen('entertainment', true); setAccOpen((m) => ({ ...m, entCulture: true })); return 'print-section-entertainment-culture'; } },
          { label: 'Michelin Star Restaurants', icon: Star, action: () => { setAccOpen((m) => ({ ...m, entCulture: true })); setSectionOpen('entertainment', true); return 'ec-michelin'; } },
          { label: 'Public Art & Murals', icon: Palette, action: () => { setAccOpen((m) => ({ ...m, entCulture: true })); setSectionOpen('entertainment', true); return 'ec-murals'; } },
          { label: 'Designated Landmarks Nearby', icon: Landmark, action: () => { setAccOpen((m) => ({ ...m, entCulture: true })); setSectionOpen('entertainment', true); return 'ec-landmarks'; } },
          { label: 'Area News', icon: Newspaper, action: () => { setSectionOpen('addressNews', true); return 'print-section-address-news'; } },
          { label: 'Neighborhood News', icon: Newspaper, action: () => { setSectionOpen('neighborhoodNews', true); return 'print-section-neighborhood-news'; } },
          { label: 'LoopNet Listings', icon: Building, action: () => { setSectionOpen('developmentPotential', true); setSectionOpen('loopnetSection', true); return 'section-loopnet'; } },
          ...((googlePlacesSearchTerm || (isDaycare && placesConfirmed)) ? [{ label: 'Nearby Competitors (Google Maps)', icon: MapPin, action: () => {
            setAccOpen((m) => ({ ...m, analysis: true }));
            setAccHidden((m) => ({ ...m, analysis: false }));
            setAccOpen((current) => ({ ...current, analysis: true }));
            setSectionOpen(isDaycare ? 'googlePlacesDaycareSection' : 'googlePlacesSection', true);
            return isDaycare ? 'section-google-places-daycare' : 'section-google-places-inline';
          } }] : []),
          { label: 'Development Potential & Rental Market', icon: Building2, action: () => { setSectionOpen('developmentPotential', true); return 'print-section-development-potential'; } },
        ];
        const q = sectionSearchQuery.toLowerCase();
        const filtered = q.length > 0 ? jumpSections.filter(s => s.label.toLowerCase().includes(q)) : jumpSections;
        const handleSelect = (s: typeof jumpSections[0]) => {
          const scrollId = s.action();
          setSectionSearchOpen(false);
          const tryScroll = (attempts: number) => {
            setTimeout(() => {
              const el = document.getElementById(scrollId);
              if (el) {
                revealAnchor(scrollId);
              } else if (attempts > 0) {
                tryScroll(attempts - 1);
              }
            }, attempts === 3 ? 80 : 150);
          };
          tryScroll(3);
        };
        return (
          <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4" data-testid="section-search-overlay">
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setSectionSearchOpen(false)} />
            <div className="relative bg-white border border-[#eae8e2] rounded-[14px] shadow-[0_20px_46px_rgba(20,20,20,0.12),0_6px_16px_rgba(20,20,20,0.06)] w-full max-w-lg overflow-hidden">
              <div className="flex items-center gap-3 px-4 py-3 border-b border-[#eae8e2]">
                <Search className="w-4 h-4 text-muted-foreground shrink-0" />
                <input
                  autoFocus
                  type="text"
                  placeholder="Search sections... (e.g. Michelin, Transit, Tax)"
                  value={sectionSearchQuery}
                  onChange={e => setSectionSearchQuery(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Escape') setSectionSearchOpen(false);
                    if (e.key === 'Enter' && filtered.length > 0) handleSelect(filtered[0]);
                  }}
                  className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground text-foreground"
                  data-testid="input-section-search"
                />
                <button onClick={() => setSectionSearchOpen(false)} className="text-muted-foreground hover:text-foreground">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="max-h-80 overflow-y-auto py-1">
                {filtered.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-6">No sections match your search.</p>
                ) : filtered.map((s, i) => {
                  const Icon = s.icon;
                  return (
                    <button
                      key={i}
                      onClick={() => handleSelect(s)}
                      className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-[#2b3a9e]/5 transition-colors"
                      data-testid={`item-section-search-${i}`}
                    >
                      <Icon className="w-4 h-4 text-muted-foreground shrink-0" />
                      <span className="text-sm text-foreground">{s.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="px-4 py-2 border-t border-[#eae8e2] bg-[#faf9f6] flex items-center justify-between">
                <p className="text-xs text-muted-foreground">Press <kbd className="px-1 py-0.5 rounded bg-muted text-xs font-jbmono">↵</kbd> to jump · <kbd className="px-1 py-0.5 rounded bg-muted text-xs font-jbmono">Esc</kbd> to close</p>
                <p className="text-xs text-muted-foreground"><kbd className="px-1 py-0.5 rounded bg-muted text-xs font-jbmono">⌘K</kbd> to toggle</p>
              </div>
            </div>
          </div>
        );
      })()}

      <main className="flex-1 flex flex-col overflow-hidden print:overflow-visible">
        {isStandaloneReport ? (
          <div className="flex items-center justify-between px-4 md:px-6 py-3 border-b border-border no-print">
            <span className="font-jbmono text-sm font-bold tracking-widest uppercase">KNOW YOUR PROPERTY</span>
            <span className="text-xs font-body text-muted-foreground uppercase tracking-widest">
              {(run as any)?.linkExpiresAt
                ? `Shared report · link works until ${new Date((run as any).linkExpiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`
                : "Property Report"}
            </span>
          </div>
        ) : (
          <div className="md:hidden flex items-center justify-between p-4 border-b border-border no-print">
            <button onClick={() => setSidebarOpen(true)} data-testid="button-mobile-menu">
              <Menu className="w-6 h-6" />
            </button>
            <span className="font-jbmono text-sm font-bold tracking-tight">KNOW YOUR PROPERTY</span>
            <div className="w-6" />
          </div>
        )}

        <div id="print-section-location-facts" className="flex-shrink-0 border-b z-10" style={{background:'rgba(255,255,255,0.96)', borderColor:'var(--sb-line)'}}>
          <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-4">

            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col gap-1"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h1
                    className="text-2xl md:text-3xl font-serif flex items-center gap-3 md:cursor-default cursor-pointer"
                    style={{color:'var(--sb-ink)', letterSpacing:'-0.01em'}}
                    onClick={() => { if (typeof window !== 'undefined' && window.innerWidth < 768) setMobileFactsCollapsed(v => !v); }}
                  >
                    <span style={{width:'12px', height:'12px', borderRadius:'50%', background:'var(--ref-blue)', flexShrink:0, boxShadow:'0 0 0 3px rgba(43,58,158,.14)', display:'inline-block'}} />
                    {formatAddress(run.address)}
                    {!isEditingLabel && (run as any).label && (
                      <button
                        type="button"
                        className="text-[11px] font-bold rounded-full px-2.5 py-1 flex-shrink-0 font-sans"
                        style={{background:'#eef0fb', color:'#2b3a9e', letterSpacing:'0'}}
                        title={isStandaloneReport ? undefined : 'Click to rename this scenario label'}
                        onClick={(e) => {
                          if (isStandaloneReport) return;
                          e.stopPropagation();
                          setLabelDraft((run as any).label || '');
                          setIsEditingLabel(true);
                        }}
                        data-testid="tag-run-label"
                      >
                        {(run as any).label}
                      </button>
                    )}
                    {!isEditingLabel && !(run as any).label && !isStandaloneReport && (
                      <button
                        type="button"
                        className="no-print text-[11px] font-medium rounded-full px-2.5 py-1 flex-shrink-0 border font-sans"
                        style={{borderColor:'var(--sb-line)', color:'var(--sb-muted)', letterSpacing:'0'}}
                        onClick={(e) => { e.stopPropagation(); setLabelDraft(''); setIsEditingLabel(true); }}
                        data-testid="button-add-run-label"
                      >
                        + Label
                      </button>
                    )}
                    {isEditingLabel && (
                      <span className="no-print flex items-center gap-1.5 flex-shrink-0 font-sans" onClick={(e) => e.stopPropagation()}>
                        <input
                          autoFocus
                          value={labelDraft}
                          maxLength={60}
                          placeholder="e.g. Event Space scenario"
                          className="text-sm border rounded-md px-2 py-1 w-52"
                          style={{borderColor:'var(--sb-line)'}}
                          onChange={(e) => setLabelDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              updateRunLabel.mutate({ id: run.id, label: labelDraft.trim() || null });
                              setIsEditingLabel(false);
                            }
                            if (e.key === 'Escape') setIsEditingLabel(false);
                          }}
                          onBlur={() => {
                            updateRunLabel.mutate({ id: run.id, label: labelDraft.trim() || null });
                            setIsEditingLabel(false);
                          }}
                          data-testid="input-run-label"
                        />
                      </span>
                    )}
                    <button
                      type="button"
                      className="md:hidden no-print flex-shrink-0 rounded-md border p-1"
                      style={{borderColor:'var(--sb-line)', color:'var(--sb-muted)'}}
                      onClick={(e) => { e.stopPropagation(); setMobileFactsCollapsed(v => !v); }}
                      aria-label={mobileFactsCollapsed ? "Show property details" : "Hide property details"}
                      data-testid="button-toggle-mobile-facts"
                    >
                      <ChevronDown className={cn("w-4 h-4 transition-transform duration-300", !mobileFactsCollapsed && "rotate-180")} />
                    </button>
                  </h1>
                  {market && listingSnapshot && (
                    <div className="kyp-market" data-testid="text-market-status">
                      <span className={`kyp-pill ${market.state === 'sold' || market.state === 'not_listed' ? 'ctx' : 'ind'}`}>{market.label}</span>
                      <span>
                        {market.detail && <>{market.detail} · </>}
                        {market.sourceUrl && <><a href={market.sourceUrl} target="_blank" rel="noopener noreferrer">{market.sourceName || 'Listing source'}</a> · </>}
                        {listingChecking ? 'checking again now' : `checked ${listingCheckedDate}`}
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    variant="outline"
                    onClick={toggleAllSections}
                    className="flex items-center gap-2 no-print border-[#ddd4c6] text-[#565651] hover:bg-[#f5f3ef] hover:border-[#141414] hover:text-[#141414]"
                    title={allSectionsExpanded ? "Collapse all sections" : "Expand all sections"}
                    data-testid="button-toggle-all"
                  >
                    {allSectionsExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    <span className="hidden sm:inline">{allSectionsExpanded ? 'Collapse All' : 'Expand All'}</span>
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      if (!run?.id) return;
                      const shareUrl = shareKey
                        ? Promise.resolve(window.location.href)
                        : fetch(`/api/runs/${run.id}/share-link`, { credentials: 'include', headers: listingSnapshotAuthHeaders() })
                            .then(async res => {
                              const body = await res.json().catch(() => ({}));
                              if (!res.ok) throw new Error(body.message || "Please try again.");
                              return body;
                            })
                            .then(({ path }) => `${window.location.origin}${path}`);
                      shareUrl.then(url => navigator.clipboard.writeText(url)).then(() => {
                        trackEvent("report_shared", { method: "copy_link" });
                        toast({
                          title: "Link copied to clipboard!",
                          description: "Anyone with this link can view this report for 30 days. The PDF and insight report aren't included.",
                        });
                      }).catch((err: any) => {
                        toast({ title: "Could not create a share link", description: err?.message || "Please try again.", variant: "destructive" });
                      });
                    }}
                    className="flex items-center gap-2 no-print border-[#ddd4c6] text-[#565651] hover:bg-[#f5f3ef] hover:border-[#141414] hover:text-[#141414]"
                    data-testid="button-share-report"
                  >
                    <Link2 className="w-4 h-4" />
                    <span className="hidden sm:inline">Share</span>
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      trackEvent("report_export_started", { format: "pdf_or_print" });
                      setPrintDialogOpen(true);
                    }}
                    className="flex items-center gap-2 no-print border-[#ddd4c6] text-[#565651] hover:bg-[#f5f3ef] hover:border-[#141414] hover:text-[#141414]"
                    data-testid="button-print-detail"
                  >
                    <Printer className="w-4 h-4" />
                    <span className="hidden sm:inline">Print / Save PDF</span>
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => { setSectionSearchOpen(true); setSectionSearchQuery(''); }}
                    className="flex items-center gap-2 no-print border-[#ddd4c6] text-[#565651] hover:bg-[#f5f3ef] hover:border-[#141414] hover:text-[#141414]"
                    data-testid="button-section-search"
                    title="Jump to section (⌘K)"
                  >
                    <Search className="w-4 h-4" />
                    <span className="hidden sm:inline">Find Section</span>
                  </Button>
                </div>
              </div>
            </motion.div>

            <div
              className={cn(
                "transition-all duration-300 ease-in-out md:!max-h-none md:!opacity-100 md:!overflow-visible md:!mt-4",
                mobileFactsCollapsed ? "max-h-0 opacity-0 overflow-hidden -mt-4" : "max-h-96 opacity-100 overflow-hidden"
              )}
            >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.1 }}
              className="flex flex-wrap"
              style={{border:'1px solid var(--sb-line)', borderRadius:'10px', overflow:'hidden'}}
            >
              <div style={{padding:'9px 16px', borderRight:'1px solid var(--sb-line)', flexGrow:1, minWidth:'120px'}}>
                <div className="font-jbmono text-[9px] font-bold uppercase tracking-wider mb-1" style={{color:'var(--sb-muted)', display:'flex', alignItems:'center', gap:'4px'}}>
                  <MapPin className="w-3 h-3" />Neighborhood
                </div>
                {isLoadingFacts ? <Skeleton className="h-5 w-3/4" /> : (
                  <div className="font-jbmono font-bold text-sm truncate" style={{color:'var(--sb-ink)'}} title={facts?.neighborhood && facts.neighborhood.toLowerCase() !== facts?.communityArea?.toLowerCase() ? `${facts.communityArea} - ${facts.neighborhood}` : facts?.communityArea || 'N/A'}>
                    {facts?.neighborhood && facts.neighborhood.toLowerCase() !== facts?.communityArea?.toLowerCase()
                      ? `${facts.communityArea} - ${facts.neighborhood}`
                      : facts?.communityArea || "N/A"}
                  </div>
                )}
              </div>
              <div style={{padding:'9px 16px', borderRight:'1px solid var(--sb-line)', flexGrow:1, minWidth:'100px'}}>
                <div className="font-jbmono text-[9px] font-bold uppercase tracking-wider mb-1" style={{color:'var(--sb-muted)', display:'flex', alignItems:'center', gap:'4px'}}>
                  <MapIcon className="w-3 h-3" />Tract
                </div>
                {isLoadingFacts ? <Skeleton className="h-5 w-3/4" /> : (
                  <div className="font-jbmono font-bold text-sm truncate" style={{color:'var(--sb-ink)'}}>{facts?.tractGeoid || "N/A"}</div>
                )}
              </div>
              <div style={{padding:'9px 16px', borderRight:'1px solid var(--sb-line)', flexGrow:1, minWidth:'100px'}}>
                <div className="font-jbmono text-[9px] font-bold uppercase tracking-wider mb-1" style={{color:'var(--sb-muted)', display:'flex', alignItems:'center', gap:'4px'}}>
                  <Layers className="w-3 h-3" />TIF
                </div>
                {isLoadingFacts ? <Skeleton className="h-5 w-3/4" /> : (
                  <div className="font-jbmono font-bold text-sm truncate" style={{color:'var(--sb-ink)'}}>{facts?.tifName || "None"}</div>
                )}
              </div>
              <div style={{padding:'9px 16px', borderRight:'1px solid var(--sb-line)', flexGrow:1, minWidth:'100px'}}>
                <div className="font-jbmono text-[9px] font-bold uppercase tracking-wider mb-1" style={{color:'var(--sb-muted)', display:'flex', alignItems:'center', gap:'4px'}}>
                  <Ruler className="w-3 h-3" />Zoning
                </div>
                {isLoadingFacts ? <Skeleton className="h-5 w-3/4" /> : (
                  <div className="font-jbmono font-bold text-sm truncate" style={{color:'var(--sb-ink)'}} title={selectedProjectType ? `${facts?.zoning}: ${selectedProjectType}` : facts?.zoning || "N/A"}>
                    {facts?.zoning || "N/A"}{selectedProjectType ? `: ${selectedProjectType}` : ''}
                  </div>
                )}
              </div>
              <div style={{padding:'9px 16px', borderRight:'1px solid var(--sb-line)', flexGrow:1, minWidth:'100px'}}>
                <div className="font-jbmono text-[9px] font-bold uppercase tracking-wider mb-1" style={{color:'var(--sb-muted)', display:'flex', alignItems:'center', gap:'4px'}}>
                  <Building2 className="w-3 h-3" />Opp Zone
                </div>
                {isLoadingFacts ? <Skeleton className="h-5 w-3/4" /> : (
                  <div className="font-jbmono font-bold text-sm truncate" style={{color:'var(--sb-ink)'}}>{facts?.opportunityZone == null ? "Couldn't check" : facts.opportunityZone ? "Yes" : "No"}</div>
                )}
              </div>
              <button
                onClick={() => run && toggleFavorite.mutate(run.id)}
                className="transition-colors flex flex-col items-center justify-center"
                style={{
                  padding:'9px 16px', borderRight:'1px solid var(--sb-line)', minWidth:'68px',
                  background: run?.isFavorite ? 'rgba(43,58,158,.06)' : 'transparent'
                }}
                title={run?.isFavorite ? "Remove from favorites" : "Add to favorites"}
                data-testid="button-header-favorite"
              >
                <Star className={cn(
                  "w-5 h-5 transition-colors",
                  run?.isFavorite
                    ? "fill-[#2b3a9e] text-[#2b3a9e]"
                    : ""
                )} style={run?.isFavorite ? {} : {color:'var(--sb-muted)'}} />
                <span className="text-xs font-jbmono font-bold mt-0.5" style={{color: run?.isFavorite ? '#2b3a9e' : 'var(--sb-muted)'}}>
                  {run?.isFavorite ? "Saved" : "Save"}
                </span>
              </button>
              {run?.sourceListingUrl && (
                <a
                  href={run.sourceListingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="transition-colors hover:bg-[#f5f3ef]"
                  style={{padding:'9px 16px', minWidth:'100px', display:'block'}}
                  data-testid="link-header-source-listing"
                >
                  <div className="font-jbmono text-[9px] font-bold uppercase tracking-wider mb-1" style={{color:'var(--sb-muted)', display:'flex', alignItems:'center', gap:'4px'}}>
                    <Globe className="w-3 h-3" />Source
                  </div>
                  <div className="font-jbmono font-bold text-sm truncate flex items-center gap-1" style={{color:'var(--sb-ink)'}}>
                    {(() => {
                      try {
                        const url = new URL(run.sourceListingUrl);
                        return url.hostname.replace('www.', '');
                      } catch {
                        return 'View Listing';
                      }
                    })()}
                    <ExternalLink className="w-3 h-3 flex-shrink-0" />
                  </div>
                </a>
              )}
            </motion.div>
            </div>

          </div>
        </div>

        {/* Scrollable Content Section */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden subsection-text relative" onScroll={handleReportScroll}>
          {shouldLockReport && (
            <div className="sticky top-0 z-20 bg-white border-b-2 border-black">
              <div className="max-w-7xl mx-auto px-4 md:px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <div className="text-xs uppercase tracking-widest font-body text-muted-foreground mb-0.5">Full Report</div>
                  <h2 className="font-jbmono text-base font-bold text-foreground">{authUser ? 'Unlock This Analysis' : 'Sign In to View This Report'}</h2>
                  <p className="text-xs font-body text-muted-foreground mt-0.5 hidden sm:block">
                    {authUser
                      ? 'Purchase for one-time access to all data, or subscribe for unlimited reports.'
                      : 'You\u2019re signed out — subscribers get full access after signing in from the menu. Note: signing in on a second device signs out the first.'}
                  </p>
                </div>
                {authUser && (
                <div className="flex items-center gap-3 flex-shrink-0">
                  <Button
                    onClick={() => navigateTo('/checkout?type=subscription')}
                    variant="outline"
                    className="font-jbmono text-sm border-black text-foreground hover:bg-secondary"
                    data-testid="button-subscribe-overlay"
                  >
                    Unlimited — $99/mo
                  </Button>
                  <Button
                    onClick={() => purchaseMutation.mutate()}
                    disabled={purchaseMutation.isPending}
                    className="bg-foreground text-background hover:bg-foreground/90 font-jbmono font-bold text-sm"
                    data-testid="button-purchase-overlay"
                  >
                    <CreditCard className="w-4 h-4 mr-2" />
                    {purchaseMutation.isPending ? "Redirecting..." : "Single Report — $29"}
                  </Button>
                </div>
                )}
              </div>
            </div>
          )}
          <div className={shouldLockReport ? "report-locked-uniform" : ""}>
          <div className="max-w-7xl mx-auto p-4 md:p-6 lg:p-8 space-y-8">


          {/* Property Map — rendered via module-level MapCard so project-type
               changes cannot cause a re-render or Mapbox reset */}
          {facts?.lat && facts?.lon && facts?.zipCode && facts?.communityArea && (
            <MapCard
              lat={facts.lat}
              lon={facts.lon}
              zipCode={facts.zipCode}
              communityArea={facts.communityArea}
              ward={facts.ward}
              address={formatAddress(run.address)}
              neighborhood={facts.neighborhood}
              tractGeoid={facts.tractGeoid}
            />
          )}

          {/* Multi-Parcel Banner */}
          {relatedParcels.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
            >
              <div className="rounded-[14px] border border-[#d7dcf3] bg-[#ecedf9] px-[22px] py-5" data-testid="banner-multi-parcel">
                <div className="flex items-center flex-wrap gap-x-[11px] gap-y-2 mb-3">
                  <span className="inline-flex items-center gap-1.5 rounded-[7px] bg-[#2b3a9e] px-2.5 py-[5px] font-jbmono text-[10.5px] font-bold uppercase tracking-[0.04em] text-white">
                    <Copy className="w-3 h-3" /> {relatedParcels.length + 1} Parcels
                  </span>
                  <span className="font-jbmono text-[12.5px] font-bold uppercase tracking-[0.06em] text-[#141414]">
                    Multi-Parcel Property Detected
                  </span>
                  <span className="ml-auto inline-flex items-center gap-2">
                    {assemblage && (
                      <button type="button" onClick={scrollToCompanionParcel} className="text-[11.5px] font-semibold text-[#2b3a9e] hover:underline" data-testid="link-banner-companion-parcel">
                        See Sale & Ownership History ↓
                      </button>
                    )}
                    <span className="inline-flex items-center gap-[5px] rounded-full bg-[#edf6ef] px-[11px] py-1 text-[11px] font-bold text-[#2f7d3f]">
                      ✓ Included · no extra charge
                    </span>
                  </span>
                </div>
                <p className="text-[13.5px] leading-[1.55] text-[#565651] mb-2.5">
                  We found {relatedParcels.length === 1 ? 'an adjacent parcel' : `${relatedParcels.length} adjacent parcels`} linked to this property in Cook County records.
                  {' '}{relatedParcels.length === 1 ? 'Its' : 'Their'} sale history is already folded into the{' '}
                  <b className="font-semibold text-[#141414]">Sale History</b> section below, so you're seeing the complete picture without running a second search.
                </p>
                <p className="text-[12.5px] leading-[1.5] text-[#565651] mb-4">
                  {relatedParcels.some(rp => rp.matchReason?.startsWith('Same deed'))
                    ? `Detected via a shared deed — the same recorded instrument covered ${relatedParcels.length === 1 ? 'both' : `all ${relatedParcels.length + 1}`} parcels in a prior transaction, confirming they were assembled or sold together.`
                    : relatedParcels.some(rp => rp.matchReason?.startsWith('Shared ownership'))
                      ? 'Detected via shared ownership history — the current owner of this property appears in the adjacent parcel\'s recorded sale history, indicating the parcels were held together at some point.'
                      : 'Multi-parcel properties are common with mixed-use buildings, double-lots, and assemblage sites where adjacent addresses share a single ownership entity.'
                  }
                </p>
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3.5 rounded-[11px] border border-[#d7dcf3] bg-white px-[17px] py-[15px]">
                  <div>
                    <div className="font-jbmono text-[9.5px] font-bold uppercase tracking-[0.05em] text-[#8b8a84] mb-[5px]">You searched</div>
                    <div className="text-sm font-semibold text-[#141414]">{run?.address?.split(',')[0]}</div>
                    {submittedPin && (
                      <div className="font-jbmono text-[11.5px] text-[#565651] mt-[3px]">
                        PIN {submittedPin.replace(/(\d{2})(\d{2})(\d{3})(\d{3})(\d{4})/, '$1-$2-$3-$4-$5')}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col items-center gap-[3px] text-[#2b3a9e]">
                    <Copy className="w-4 h-4" />
                    <span className="font-jbmono text-[8.5px] uppercase tracking-[0.05em] text-[#8b8a84]">
                      {relatedParcels.some(rp => rp.matchReason?.startsWith('Same deed')) ? 'Shared deed' : 'Linked'}
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {relatedParcels.map((rp, i) => (
                      <div key={i} data-testid={`related-parcel-${i}`}>
                        <div className="font-jbmono text-[9.5px] font-bold uppercase tracking-[0.05em] text-[#8b8a84] mb-[5px]">Co-parcel{relatedParcels.length > 1 ? ` ${i + 1}` : ''}</div>
                        <div className="text-sm font-semibold text-[#141414]">{rp.formattedAddress}</div>
                        <div className="font-jbmono text-[11.5px] text-[#565651] mt-[3px]">
                          PIN {rp.pin.replace(/(\d{2})(\d{2})(\d{3})(\d{3})(\d{4})/, '$1-$2-$3-$4-$5')}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* Ward & Alderman + Zoning Details Side-by-Side */}
          {(facts?.ward && facts?.alderman) || facts?.zoning ? (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.13 }}
            >
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Ward & Alderperson context card */}
                {facts?.ward && facts?.alderman && (
                  <div className="kyp-ctxc" id="print-section-ward">
                    <div className="top" role="button" tabIndex={0} aria-expanded={wardCardOpen}
                      onClick={() => setWardCardOpen((o) => !o)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setWardCardOpen((o) => !o); } }}
                      data-testid="toggle-ward-card">
                      <div className="crest"><span className="n">{facts.ward}</span><span className="u">Ward</span></div>
                      <div className="mid">
                        <div className="k">Alderperson</div>
                        <div className="nm">{facts.alderman}</div>
                        <div className="sub" data-testid="ward-card-abridged">
                          {facts.aldermanYearsInOffice && <><b>{yearsTile(facts.aldermanYearsInOffice).n} yrs</b> in office</>}
                          {facts.aldermanYearsInOffice && facts.aldermanAttendance && <> · </>}
                          {facts.aldermanAttendance && <>{facts.aldermanAttendance} attendance</>}
                          {!facts.aldermanYearsInOffice && !facts.aldermanAttendance && (facts.aldermanWardOffice || null)}
                        </div>
                      </div>
                      <div className="chev">{wardCardOpen ? '⌃' : '⌄'}</div>
                    </div>
                    <div className={`body${wardCardOpen ? '' : ' closed'}`}>
                      <div className="kyp-cxrows">
                        {facts.aldermanPhone && (
                          <div className="kyp-cxrow"><span className="i">✆</span><a href={`tel:${facts.aldermanPhone.replace(/[^0-9+]/g, '')}`} data-testid="link-alderman-phone">{facts.aldermanPhone}</a></div>
                        )}
                        {facts.aldermanEmail && (
                          <div className="kyp-cxrow"><span className="i">✉</span><a href={`mailto:${facts.aldermanEmail}`} data-testid="link-alderman-email">{facts.aldermanEmail}</a></div>
                        )}
                        {facts.aldermanWardOffice && (
                          <div className="kyp-cxrow"><span className="i">⌖</span><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(facts.aldermanWardOffice)}`} target="_blank" rel="noopener noreferrer" data-testid="link-alderman-office">{facts.aldermanWardOffice}</a></div>
                        )}
                      </div>
                      {(facts.aldermanYearsInOffice || facts.aldermanAttendance) && (
                        <div className="kyp-cxstats">
                          {facts.aldermanYearsInOffice && (
                            <div className="kyp-cxstat ind">
                              <span className="n" data-testid="text-alderman-years">{yearsTile(facts.aldermanYearsInOffice).n}</span>
                              <span><div className="l">Years in office</div><div className="s">{yearsTile(facts.aldermanYearsInOffice).sub}</div></span>
                            </div>
                          )}
                          {facts.aldermanAttendance && (
                            <div className="kyp-cxstat dark">
                              <span className="n" data-testid="text-alderman-attendance">{facts.aldermanAttendance}</span>
                              <span><div className="l">Attendance</div><div className="s">this council session</div></span>
                            </div>
                          )}
                        </div>
                      )}
                      <a className="kyp-cxcta" href={facts.aldermanCouncilmaticUrl || "https://chicago.councilmatic.org/compare-council-members/"} target="_blank" rel="noopener noreferrer" data-testid="link-alderman-councilmatic">
                        <span><span className="h" style={{display:'block'}}>Legislation &amp; donors</span><span className="s" style={{display:'block'}}>Voting record &amp; campaign finance · via Councilmatic</span></span>
                        <span className="arr">↗</span>
                      </a>
                      <div className="kyp-cxwtm">
                        <div className="kyp-cxwtmh">Why this matters</div>
                        <div className="kyp-cxb"><span className="dot"></span><span><b>Zoning changes start here.</b> Your alderperson introduces the rezoning or Planned Development ordinance, and City Council almost always follows their lead — a custom known as aldermanic prerogative.</span></div>
                        <div className="kyp-cxb"><span className="dot"></span><span><b>Local permits need their support.</b> Special-use permits, liquor licenses, signs, sidewalk cafés, and curb cuts.</span></div>
                        <div className="kyp-cxb"><span className="dot"></span><span><b>They control $1.5M a year</b> in discretionary ward funds for streets, lighting, and sidewalks.</span></div>
                        <div className="kyp-cxb"><span className="dot"></span><span><b>It's custom, not law.</b> By-right projects don't need their approval — DPD, the Zoning Board of Appeals, and the Plan Commission make the official decisions.</span></div>
                      </div>
                      {facts.aldermanUrl && (
                        <a className="kyp-cxlink" href={facts.aldermanUrl} target="_blank" rel="noopener noreferrer" data-testid="link-alderman-page">View full Ward {facts.ward} page ↗</a>
                      )}
                    </div>
                  </div>
                )}

                {/* Zoning card: the header only. A click opens the zoning section. */}
                {facts?.zoning && (() => {
                  const open = () => {
                    setAccHidden((m) => ({ ...m, zoning: false }));
                    setAccOpen((m) => ({ ...m, zoning: true }));
                    setTimeout(() => document.getElementById("print-section-project-type")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
                  };
                  const lot = facts.officialAreas?.lot;
                  return (
                    <div className="kyp-ctxc" id="print-section-zoning-details">
                      <div className="top" role="button" tabIndex={0} onClick={open}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }}
                        data-testid="toggle-zoning-card">
                        <div className="crest zone"><span className="n">{isPlannedDevelopment ? 'PD' : facts.zoning}</span><span className="u">Zoning</span></div>
                        <div className="mid">
                          <div className="k">Zoning district</div>
                          <div className="nm">{isPlannedDevelopment ? facts.zoning.replace(/^PD\s*-?\s*/i, 'Planned Development ') : zoningInfo?.name || facts.zoning}</div>
                          <div className="sub" data-testid="zoning-card-abridged">
                            {isPlannedDevelopment ? 'Set by its own ordinance' : [
                              zoningInfo?.maxFAR && `${zoningInfo.maxFAR} FAR`,
                              lot?.pedestrianStreet && 'pedestrian street',
                              lot?.specialDistricts.length && 'special district',
                            ].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                        <div className="chev">↓</div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </motion.div>
          ) : null}

          {/* Step 5 — Shape-your-report setup zone (3 optional steps) + accordion top bar */}
          {run && <CondoUnitNotice
            address={run.address}
            pin={countyRecords.pin || undefined}
            matchedUnit={pinLookupData?.matchedUnit}
            error={submittedPin ? undefined : pinLookupData?.error}
            unitCandidates={pinLookupData?.unitCandidates}
            isLoading={isLoadingPinLookup}
          />}
          {isReportUnlocked && run?.id && (() => {
            const useType = selectedProjectType || (run as any)?.lastProjectType || null;
            const s1 = !!useType;
            const s2 = !!((run as any)?.lastFreeformDescription || (run as any)?.lastRole || (run as any)?.lastTransactionType);
            const s3 = !!(valuationPurchasePrice || sbaBusinessPrice || sbaRealEstatePrice || (run?.reportContext as any)?.valuation?.purchasePrice);
            const done = [s1, s2, s3].filter(Boolean).length;
            return (
              <div className="kyp-setup" data-testid="setup-zone">
                <div className="top">
                  <div className="h">Shape your report <b>— optional, but it sharpens everything</b></div>
                  <div className="kyp-meter">
                    <div className="dots">{[0, 1, 2].map((i) => <i key={i} className={i < done ? "on" : ""} />)}</div>
                    <span className="t">{done} of 3 · tailored</span>
                  </div>
                </div>
                <div className="kyp-step">
                  <span className={`n ${s1 ? "done" : "open"}`}>{s1 ? "✓" : "1"}</span>
                  <div className="mid">
                    <div className="st">Step One · Your intended use</div>
                    {s1 ? (
                      <div className="ln">{String(useType)}{effectiveCompatibility?.permission === "permitted" && <span className="kyp-usechip">✓ Allowed by right</span>}</div>
                    ) : (<>
                      <div className="ln">What do you plan to do with this property?</div>
                      <div className="pay">See if your use is allowed here, and which incentives you qualify for.</div>
                    </>)}
                  </div>
                  <button type="button" className={`cta ${s1 ? "ghost" : "pri"}`} data-testid="setup-step1"
                     onClick={() => setCypModalOpen(true)}>
                    {s1 ? "Change use" : "Choose use →"}
                  </button>
                </div>
                <div className="kyp-step">
                  <span className={`n ${s2 ? "done" : "open"}`}>{s2 ? "✓" : "2"}</span>
                  <div className="mid">
                    <div className="st">Step Two · Project context</div>
                    {s2 ? (() => {
                      const roleLabel = ROLES.find((r) => r.id === (run as any)?.lastRole)?.label || (run as any)?.lastRole;
                      const txnLabel = TRANSACTION_TYPES.find((t) => t.id === (run as any)?.lastTransactionType)?.label?.replace(/\n/g, " ") || (run as any)?.lastTransactionType;
                      const freeform = ((run as any)?.lastFreeformDescription || "").trim();
                      const refs = (((run as any)?.lastReferralNeeds || []) as string[])
                        .map((id) => REFERRAL_OPTIONS.find((o) => o.id === id)?.label.replace(/ Recommendations$/, "") || id);
                      return (
                        <>
                          <div className="ln">{[roleLabel, txnLabel].filter(Boolean).join(" · ") || "Saved from intake"} <span className="em">· saved</span></div>
                          {freeform && <div className="pay" data-testid="step2-freeform">“{freeform.length > 110 ? freeform.slice(0, 110) + "…" : freeform}”</div>}
                          {refs.length > 0 && <div className="pay" data-testid="step2-referrals">Referrals: {refs.join(", ")}</div>}
                        </>
                      );
                    })() : (<>
                      <div className="ln">Tell us your goals — 5 quick questions, skip anytime</div>
                      <div className="pay">Sharpens every takeaway and the Insight Report around your situation.</div>
                    </>)}
                  </div>
                  <button type="button" className={`cta ${s2 ? "ghost" : "pri"}`} data-testid="setup-step2" onClick={() => setShowFunnelEdit(true)}>
                    {s2 ? "Edit context" : "Start →"}
                  </button>
                </div>
                <div className="kyp-step">
                  <span className={`n ${s3 ? "done" : "open"}`}>{s3 ? "✓" : "3"}</span>
                  <div className="mid">
                    <div className="st">Step Three · Your numbers</div>
                    {s3 ? (
                      <div className="ln">Your numbers are in <span className="em">— cap rate, cash flow and DSCR use them</span></div>
                    ) : (<>
                      <div className="ln">Add your price &amp; financing.</div>
                      <div className="pay">Unlocks a live cap rate, cash flow and DSCR at your actual terms — and a sharper Insight Report.</div>
                    </>)}
                  </div>
                  <button type="button" className={`cta ${s3 ? "ghost" : "pri"}`} data-testid="setup-step3"
                    onClick={() => { setAccHidden((m) => ({ ...m, valuation: false })); setAccOpen((m) => ({ ...m, valuation: true })); setTimeout(() => document.getElementById("valuation-calculator-section")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60); }}>
                    {s3 ? "Edit the deal" : "Enter the deal →"}
                  </button>
                </div>
              </div>
            );
          })()}

          <div className="kyp-instr" data-testid="acc-instr">
            <span>☰</span>
            <span><b>Drag ⠿</b> to re-rank sections, hover a row to preview, tap the <b>eye</b> to hide, or click a row to collapse it to one line. <b>Color = verdict.</b> Sections start collapsed — open only what you need, or use Expand All.</span>
          </div>
          <div className="kyp-rbtop">
            <div className="kyp-legend">
              <span className="lg"><span className="d g" /> Good</span>
              <span className="lg"><span className="d o" /> Needs a look</span>
              <span className="lg"><span className="d c" /> Context / neutral</span>
            </div>
            <button type="button" className="kyp-reset" onClick={accReset} data-testid="acc-reset">↺ Reset order</button>
          </div>
          <div className="kyp-acc" data-testid="acc-list">

          {/* Check Your Project Use - Full Width Section */}
          <AccordionSection {...accProps("zoning")}>
            {facts?.zoning && (
            <motion.div
              id="print-section-project-type"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.13 }}
            >
                <div className="space-y-4">
                  {businessUsesData && (
                    <div className="space-y-2">
                      <div className="kyp-checkbar screen-only" data-testid="trigger-project-type">
                        <div className="l">
                          {selectedProjectType ? (
                            <span data-testid="text-selected-project-type">
                              Checking: <b>{selectedProjectType}</b>
                              {confirmedFreeform && <span> — "{confirmedFreeform}"</span>}
                            </span>
                          ) : (
                            <span>Pick your intended use to test it against this district.</span>
                          )}
                        </div>
                        <button
                          type="button"
                          className={`cyp-upd${selectedProjectType ? " quiet" : ""}`}
                          onClick={() => setCypModalOpen(true)}
                          disabled={isProjectTypeLocked}
                          data-testid="button-open-project-type"
                        >
                          {selectedProjectType ? "Edit Project Use" : "Choose Project Use"}
                        </button>
                      </div>

                      {/* Print fallback — the combobox doesn't render its value in print */}
                      <div className="print-only hidden font-semibold text-sm border border-border rounded px-3 py-2">
                        {selectedProjectType
                          ? <><span className="text-muted-foreground font-normal">Selected Use: </span>{selectedProjectType}</>
                          : <span className="text-muted-foreground italic">No project use selected</span>
                        }
                      </div>
                      {isProjectTypeLocked && (
                        <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                          <Lock className="w-3 h-3 flex-shrink-0" />
                          Project use is locked — this report is past its 90-day active window. Data is fixed and the project use can no longer be changed.
                        </p>
                      )}
                    </div>
                  )}

                  <ZoningSection
                    zoning={facts.zoning}
                    info={zoningInfo}
                    areas={facts.officialAreas}
                    use={selectedProjectType}
                    answer={effectiveCompatibility}
                    isAdu={isAduProjectType}
                    license={useLicenseChip(selectedProjectType)}
                    nearbyCount={(() => {
                      const scan = isDaycare ? googlePlacesDaycareData : googlePlacesData;
                      return placesConfirmed && scan?.status !== 'pending' && Array.isArray(scan?.places)
                        ? scan.places.filter((place: any) => place.distanceMiles != null && place.distanceMiles <= 0.5).length : '—';
                    })()}
                    ward={wardNumber}
                    filings={wardFilings}
                    filingsError={isWardFilingsError}
                    similar={similarCases}
                    searchBy={submittedPin ? submittedPin.replace(/(\d{2})(\d{2})(\d{3})(\d{3})(\d{4})/, '$1-$2-$3-$4-$5') : run?.address}
                  />
                </div>

              {/* Choose Project Use — pop-up, matches the funnel modal look */}
              {cypModalOpen && ReactDOM.createPortal(
                <div
                  className="no-print fixed inset-0 z-[9999] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
                  style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0 }}
                  role="dialog"
                  aria-modal="true"
                  aria-label="Choose Project Use"
                  onClick={(e) => { if (e.target === e.currentTarget) setCypModalOpen(false); }}
                >
                  <div className="bg-white border border-[#eae8e2] rounded-[14px] shadow-[0_20px_46px_rgba(20,20,20,0.12),0_6px_16px_rgba(20,20,20,0.06)] w-full max-w-lg relative overflow-hidden" data-testid="modal-project-type">
                    <button
                      onClick={() => setCypModalOpen(false)}
                      className="absolute top-2 right-2 p-2 text-[#8b8a84] hover:text-foreground transition-colors"
                      aria-label="Close"
                      data-testid="button-close-project-type"
                    >
                      <XCircle className="w-4 h-4" />
                    </button>
                    <div className="px-6 pt-6 pb-5 space-y-4">
                      <div>
                        <div className="chead chead-tight">Choose Project Use</div>
                        <p className="text-xs text-muted-foreground mt-1.5">
                          Pick your intended use to see whether <b className="text-foreground">this specific use</b> is permitted here. Your pick also sets the zoning check, incentives, the nearby-competition scan, your Insight Report and the valuation calculator’s mode.
                        </p>
                      </div>
                      {businessUsesData && (
                        <>
                          <div>
                            <div className="cyp-fldl">Intended use</div>
                            <div className="flex items-center gap-1">
                              <ProjectTypeCombobox
                                uses={businessUsesData.uses}
                                categories={businessUsesData.categories}
                                value={selectedProjectType}
                                onValueChange={handleProjectTypeChange}
                                placeholder="Select or type to search a use type..."
                                disabled={isProjectTypeLocked}
                              />
                              {selectedProjectType && !isProjectTypeLocked && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  data-testid="button-clear-project-type"
                                  onClick={() => handleProjectTypeChange(null)}
                                  title="Clear project use"
                                >
                                  <XCircle className="w-4 h-4 text-foreground" />
                                </Button>
                              )}
                            </div>
                          </div>
                          <div>
                            <div className="cyp-fldl">Get specific — your concept</div>
                            <input
                              type="text"
                              className="cyp-txt"
                              aria-label="Get specific — your concept"
                              placeholder={conceptPlaceholder(selectedProjectType)}
                              value={drillDownText}
                              onChange={(e) => setDrillDownText(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Enter' && selectedProjectType && !isProjectTypeLocked) { handleDrillDownSubmit(); setCypModalOpen(false); } }}
                              disabled={isProjectTypeLocked || !selectedProjectType}
                              data-testid="input-drill-down"
                            />
                            <div className="cyp-hint">
                              The more specific, the sharper the <b>competition scan</b> and <b>tailoring</b>. Restaurant → cuisine · daycare → program / language · café → format · retail → category.
                            </div>
                            {selectedProjectType && placesConfirmed && (
                              <div className="cyp-hint" data-testid="text-concept-status">
                                {confirmedFreeform
                                  ? <>Scanning nearby for <b>"{confirmedFreeform}"</b>. Edit above and click Update to change.</>
                                  : <>Scanning nearby for <b>"{selectedProjectType}"</b>. Add a concept above and click Update to narrow the scan.</>}
                              </div>
                            )}
                          </div>
                          <div className="flex justify-end">
                            <button
                              type="button"
                              className="cyp-upd"
                              onClick={() => { handleDrillDownSubmit(); setCypModalOpen(false); }}
                              disabled={isProjectTypeLocked || !selectedProjectType || updateProjectType.isPending}
                              data-testid="button-drill-down-submit"
                            >
                              {placesConfirmed ? "Update" : drillDownText.trim() ? "Save" : "Skip"}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>,
                document.body
              )}
            </motion.div>
            )}
          </AccordionSection>

          {/* Active Listing Snapshot — automatic initial check, cached results, manual re-check.
              THIRD-PARTY LISTING CLAIMS, not verified data — labeled prominently as such. */}
          <AccordionSection {...accProps("listing")}>
          <motion.div
            id="print-section-listing-snapshot"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.18 }}
          >
             <div data-testid="listing-snapshot-body" className="lsnwrap space-y-4">
                    {isListingSnapshotError && !listingSnapshot && !generateListingSnapshot.isPending && (
                      <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800" data-testid="listing-snapshot-load-error">
                        <p className="font-medium">We couldn’t load the saved listing check.</p>
                        <p className="mt-1 text-xs">{(listingSnapshotError as Error)?.message || 'Please try again.'}</p>
                         <button type="button" className="kyp-morelink no-print" onClick={() => void retryListingSnapshot()}>Retry loading saved check</button>
                      </div>
                    )}

                    {!listingSnapshot && !isListingSnapshotError && !generateListingSnapshot.isPending && (
                      <div className="flex flex-col items-start gap-2">
                        <Button
                          onClick={() => generateListingSnapshot.mutate({})}
                          data-testid="button-check-listing"
                          className="bg-[#2b3a9e] hover:bg-[#22307f] text-white no-print"
                        >
                          <Search className="w-4 h-4 mr-2" />
                          {generateListingSnapshot.isError ? "Retry listing check" : "Check for active listing"}
                        </Button>
                        {generateListingSnapshot.isError && (
                          <p className="text-xs text-red-600">{(generateListingSnapshot.error as Error)?.message || 'Lookup failed — please try again.'}</p>
                        )}
                        <p className="text-xs text-muted-foreground">Searches the web for this address's live listing. Takes ~30-60 seconds.</p>
                      </div>
                    )}

                    {generateListingSnapshot.isPending && !listingSnapshot && (
                      <div className="space-y-3">
                        <p className="text-sm text-muted-foreground flex items-center gap-2"><RefreshCw className="w-4 h-4 animate-spin" /> Searching listing sites for this address…</p>
                        <Skeleton className="h-6 w-2/3" />
                        <Skeleton className="h-4 w-full" />
                        <Skeleton className="h-4 w-5/6" />
                      </div>
                    )}

                    {listingSnapshot && (() => {
                      const violationDates = ((violationsData as any)?.violations ?? [])
                        .map((violation: any) => new Date(violation.violationDate || violation.date || violation.openDate).getTime())
                        .filter((time: number) => Number.isFinite(time));
                      const latestFinding = violationDates.length ? Math.max(...violationDates) : null;
                      const validatedArmLengthSale = latestFinding !== null
                        && hasValidatedArmLengthSaleAfterFinding(saleDerivation?.journey, latestFinding);
                      const disclosures = listingSnapshot.status === 'not_found'
                        ? []
                        : classifyDisclosures(listingSnapshot.disclosures, {
                            hasArmLengthSaleAfterFinding: validatedArmLengthSale,
                            hasPermittedWorkAfterFinding: false,
                          });
                      const checkedDate = listingSnapshot.checkedAt && !Number.isNaN(new Date(listingSnapshot.checkedAt).getTime())
                        ? new Date(listingSnapshot.checkedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                        : 'date unavailable';
                      const sourceLabel = listingSnapshot.sourceName || 'Listing source';
                      const hasRemarks = Boolean(listingSnapshot.remarksSummary);
                      const hasHighlights = listingSnapshot.keyFacts.length > 0;
                      const subsectionNumbers = buildSubsectionNumbers([
                        ['disclosures', disclosures.length > 0],
                        ['checks', listingChecks.length > 0],
                        ['listing', hasRemarks || hasHighlights || Boolean(listingData)],
                      ]);
                      const heroBlocks = [
                        listingSnapshot.listPrice != null,
                        listingMaterialCheck !== null,
                        listingSnapshot.daysOnMarket != null,
                      ].filter(Boolean).length;
                      const heroLayout = heroBlocks === 1 ? 'one' : heroBlocks === 2 ? 'two' : '';
                      const comparisonNote = listingChecks.length === 0 ? null : listingWrongChecks.length > 0
                        ? <> <b>Red means the record settles it. Orange means it doesn’t.</b> {listingWrongChecks.map((check) => listingClaimLabel(check.field)).join(' and ')} {listingWrongChecks.length === 1 ? 'is wrong' : 'are wrong'} where the public record is authoritative. {listingDiffersChecks.length > 0 && <>{listingDiffersChecks.map((check) => listingClaimLabel(check.field)).join(' and ')} {listingDiffersChecks.length === 1 ? 'needs' : 'need'} confirmation because the listing and record measure different things. </>}Get the certificate of occupancy and the current tax bill before you price this.</>
                        : listingDiffersChecks.length > 0
                          ? <> <b>Red means the record settles it. Orange means it doesn’t.</b> {listingDiffersChecks.map((check) => listingClaimLabel(check.field)).join(' and ')} {listingDiffersChecks.length === 1 ? 'needs' : 'need'} confirmation: the listing and record differ, but neither alone settles the question. Get the certificate of occupancy and the current tax bill before you price this.</>
                          : listingChecks.every((check) => check.result === 'match')
                            ? <>Every claim we can check against a public record matches it. That is not a clean bill of health — rents, condition, and lease terms are not public.</>
                            : null;
                      const oldListing = listingData as any;
                      const oldUnitTypes = Array.isArray(oldListing?.unitTypes) ? oldListing.unitTypes : [];
                      const shownHighlights = listingHighlightsExpanded ? listingSnapshot.keyFacts : listingSnapshot.keyFacts.slice(0, 6);
                      const legacyListingFacts = oldListing ? <div className="kyp-listingfacts" data-testid="legacy-listing-facts">
                        {(listingSnapshot.status === 'not_found' || listingSnapshot.listPrice == null) && oldListing.listPrice != null && <div><span>List price</span><b>${Number(oldListing.listPrice).toLocaleString()}</b></div>}
                        {oldListing.unitCount != null && <div><span>Units</span><b>{oldListing.unitCount}</b></div>}
                        {oldListing.totalAnnualRent != null && <div><span>Annual rent</span><b>${Number(oldListing.totalAnnualRent).toLocaleString()}/yr</b></div>}
                        {oldListing.totalMonthlyRent != null && <div><span>Monthly rent</span><b>${Number(oldListing.totalMonthlyRent).toLocaleString()}/mo</b></div>}
                        {oldListing.propertyType && <div><span>Property type</span><b>{oldListing.propertyType}</b></div>}
                        {oldUnitTypes.length > 0 && <div className="wide"><span>Unit breakdown</span><b>{oldUnitTypes.map((unit: any, index: number) => `${unit.floorNumber ? `Floor ${unit.floorNumber}` : `Unit ${index + 1}`}${unit.bedrooms != null ? ` · ${unit.bedrooms}BR` : ''}${unit.bathrooms != null ? `/${unit.bathrooms}BA` : ''}${unit.monthlyRent != null ? ` · $${Number(unit.monthlyRent).toLocaleString()}/mo` : ''}`).join(' · ')}</b></div>}
                        {(listingSnapshot.status === 'not_found' || !listingSnapshot.sourceUrl) && run?.sourceListingUrl && <div className="wide"><span>Original source</span><b><a href={run.sourceListingUrl} target="_blank" rel="noopener noreferrer">View listing ↗</a></b></div>}
                      </div> : null;
                      return (
                        <div>
                          <div className="kyp-lstat" data-testid="text-listing-currency">
                            <span className={`kyp-pill ${market?.state === 'sold' || market?.state === 'not_listed' ? 'ctx' : 'ind'}`}>{market?.label}</span>
                            {market?.detail && <span>{market.detail}</span>}
                            <span><b>Seller-side listing claims</b>{listingSnapshot.listedDate ? ` · listed ${listingSnapshot.listedDate}` : ''} · status checked {checkedDate}{listingSnapshot.detailsCheckedAt ? ` · details read ${new Date(listingSnapshot.detailsCheckedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}</span>
                            {listingSnapshot.sourceUrl && <a href={listingSnapshot.sourceUrl} target="_blank" rel="noopener noreferrer" data-testid="link-original-listing">{sourceLabel} ↗</a>}
                            <button type="button" className="rc no-print" disabled={listingChecking} onClick={() => generateListingSnapshot.mutate({ force: true })} data-testid="button-recheck-listing">{listingChecking ? "Checking…" : "Re-check now"}</button>
                          </div>

                           {listingSnapshot.status === 'not_found' ? (
                             <>
                               {listingSnapshot.whyHistorical && <div className="kyp-note"><b>Why this reads as historical.</b> {listingSnapshot.whyHistorical}</div>}
                                {legacyListingFacts && <><KypSubhead subsection={subsectionNumbers.listing}><span className="lbl">What the prior listing says</span><span className="ct">saved listing details</span></KypSubhead><div>{legacyListingFacts}</div></>}
                             </>
                           ) : <>
                             {heroBlocks > 0 && <div className={`kyp-blocks hero ${heroLayout}`} data-testid="listing-hero-facts">
                               {listingSnapshot.listPrice != null && <div className="kyp-block ind">
                                 <span className="bclaim">Claimed</span><div className="bv">${listingSnapshot.listPrice.toLocaleString()}</div>
                                 <div className="bl">Asking price</div><div className="bd">No verdict — we don’t appraise; see Valuation.</div>
                               </div>}
                               {listingMaterialCheck && <div className={`kyp-block ${listingMaterialCheck.result === 'wrong' ? 'bad' : 'orange'}`}>
                                 <span className="bclaim">Claimed · disputed</span><div className="bv">{listingMaterialCheck.claimLabel}</div>
                                 <div className="bl">{listingClaimLabel(listingMaterialCheck.field)} — county records {listingMaterialCheck.recordLabel}</div>
                                 <div className="bd">{listingMaterialCheck.result === 'wrong' ? 'The public record settles this conflict.' : 'The listing and record differ; neither alone settles this question.'}</div>
                               </div>}
                               {listingSnapshot.daysOnMarket != null && <div className={`kyp-block ${listingDom?.tone === 'red' ? 'bad' : listingDom?.tone === 'orange' ? 'orange' : 'ind'}`}>
                                 <span className={`bclaim${listingDom?.tone === 'indigo' ? '' : ''}`}>Claimed{listingDom && listingDom.tone !== 'indigo' ? ' · above benchmark' : ''}</span>
                                 <div className="bv">{listingSnapshot.daysOnMarket}</div><div className="bl">Days on market</div>
                                 <div className="bd">{listingDom?.note ?? 'No verdict without a listing date.'}</div>
                               </div>}
                             </div>}

                              {disclosures.length > 0 && <><KypSubhead subsection={subsectionNumbers.disclosures}><span className="lbl">What the seller disclosed</span><span className="ct">{disclosures.length} item{disclosures.length === 1 ? '' : 's'} · {disclosures.filter((d) => d.resolution).length} resolved, {disclosures.filter((d) => !d.resolution).length} outstanding</span></KypSubhead><div>{disclosures.map((disclosure, index) => (
                              <div key={index} className={`kyp-disc ${disclosure.kind === 'standard' ? 'noted' : disclosure.resolution ? 'cleared' : ''}`}>
                                <span className="ic">{disclosure.resolution ? 'Cleared' : disclosure.kind === 'standard' ? 'Noted' : 'Finding'}</span>
                                 <div className="tx"><b>{disclosure.text}</b><div>{disclosure.consequence}</div>{disclosure.resolution && <div className="kyp-resolution"><span>{disclosure.resolution.because}</span> <button type="button" onClick={() => revealAnchor('section-permits')}>See Permits &amp; Violations ↓</button></div>}</div>
                              </div>
                            ))}</div></>}

                              {listingChecks.length > 0 && <><KypSubhead subsection={subsectionNumbers.checks}><span className="lbl">Claims checked against the record</span><span className="ct">{listingChecks.filter((check) => check.result !== 'unavailable').length} of {listingChecks.length} checked automatically</span></KypSubhead><div>
                               {listingChecks.map((check, index) => <div className="kyp-xrow" key={`${check.field}-${index}`}>
                                 <div><span className="k">THE LISTING CLAIMS</span><div className="v">{check.claimLabel}</div></div>
                                <div><span className="k">{check.recordSource}</span><div className={`v ${check.result === 'unavailable' ? 'na' : ''}`}>{check.recordLabel}</div>{check.note && <div className="text-xs text-muted-foreground mt-1">{check.note}</div>}</div>
                                 <span className={`res ${check.result === 'match' ? 'ok' : check.result === 'differs' ? 'diff' : check.result === 'wrong' ? 'bad' : check.result === 'unavailable' ? 'none' : 'perm'}`}>{check.result === 'unavailable' ? "CAN'T CHECK" : check.result === 'match' ? 'MATCHES' : check.result === 'differs' ? 'DIFFERS' : check.result === 'wrong' ? 'WRONG' : 'PERMITTED'}</span>
                              </div>)}
                               {comparisonNote && <div className="kyp-note" data-testid="listing-comparison-note">{comparisonNote}</div>}
                             </div></>}

                              {(hasRemarks || hasHighlights || listingData) && <><KypSubhead subsection={subsectionNumbers.listing}><span className="lbl">What the listing says</span><span className="ct">{hasRemarks ? "the broker's own words" : ""}{hasRemarks && hasHighlights ? ' · ' : ''}{hasHighlights ? `${listingSnapshot.keyFacts.length} highlights` : ''}</span></KypSubhead><div>
                               {listingSnapshot.remarksSummary && <div className="lede">{listingSnapshot.remarksSummary}</div>}
                               {hasHighlights && <><div className="kyp-hl screen-only">{shownHighlights.map((fact, index) => <div key={index}>{fact}</div>)}</div><div className="kyp-hl print-only">{listingSnapshot.keyFacts.map((fact, index) => <div key={index}>{fact}</div>)}</div>{listingSnapshot.keyFacts.length > 6 && <button type="button" className="kyp-hlmore no-print" onClick={() => setListingHighlightsExpanded((expanded) => !expanded)}>{listingHighlightsExpanded ? 'Show fewer highlights ↑' : `Show all ${listingSnapshot.keyFacts.length} highlights →`}</button>}</>}
                               {legacyListingFacts}
                             </div></>}
                            {(listingSnapshot.status === 'off_market') && listingSnapshot.whyHistorical && <div className="stale" data-testid="text-why-historical"><b>Why this reads as historical:</b> {listingSnapshot.whyHistorical}</div>}
                            {(listingSnapshot.soldPrice != null && (listingSnapshot.status === 'off_market' || listingSnapshot.status === 'pending')) && <div className="stale"><b>Sold{listingSnapshot.soldDate ? ` ${listingSnapshot.soldDate}` : ''}:</b> ${listingSnapshot.soldPrice.toLocaleString()}</div>}
                             <div className="kyp-note tight" data-testid="listing-seller-note"><b>This is the seller’s side.</b> Everything above is listing marketing, not official data. “Can’t check” means the public record does not expose that fact. A claim is marked <b>wrong</b> only where the public record is authoritative on that exact question.</div>
                             {listingSnapshot.daysOnMarket != null && <div className="kyp-method"><b>How we read days on market.</b> The 46-day median and 45-day convention are citywide, all-residential benchmarks. There is no public 2–4 / 5+ unit split, and Wicker Park runs 21–35 days while New Eastside runs 28–60, so this benchmark is context rather than a verdict.</div>}
                            <div className="kyp-src">Source: {sourceLabel}{listingSnapshot.sourceUrl ? ` · ${listingSnapshot.sourceUrl}` : ''}</div>
                          </>}
                        </div>
                      );
                    })()}
             </div>
          </motion.div>
          </AccordionSection>

          {/* Address-scoped City of Chicago business license record. */}
          <AccordionSection {...accProps("businessLicenses")}>
            <motion.div
              id="print-section-business-licenses"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.19 }}
            >
              {isLoadingBizLicenseHistory ? (
                <div className="space-y-3" data-testid="business-licenses-loading" aria-label={REPORT_SECTION_TITLES.businessLicenses}>
                  <Skeleton className="h-24 w-full" />
                  <Skeleton className="h-28 w-full" />
                  <Skeleton className="h-28 w-full" />
                </div>
              ) : bizLicenseGroups.length > 0 ? (() => {
                const activeGroups = bizLicenseGroups.filter((group: any) => group.effectiveStatus === 'active');
                const activeNames = activeGroups.map((group: any) => group.businessName).join(', ');
                const recordYears = bizSinceYear != null ? Math.max(0, new Date().getFullYear() - bizSinceYear) : null;
                const heroLayout = bizLongestYears == null ? 'two' : '';
                const readDate = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
                return (
                  <>
                    <div className={`kyp-blocks hero ${heroLayout}`} data-testid="business-licenses-hero">
                      <div className="kyp-block ind">
                        <div className="bv">{bizLicenseGroups.length}</div>
                        <div>
                          <div className="bl">Businesses licensed here</div>
                          <div className="bd">{bizSinceYear != null ? `Since ${bizSinceYear}${recordYears != null ? ` — ${recordYears} years of city record` : ''}, deduplicated by operator` : 'City records deduplicated by operator'}</div>
                        </div>
                      </div>
                      <div className={`kyp-block ${bizActiveCount > 0 ? 'grn' : 'orange'}`}>
                        <div className="bv">{bizActiveCount}</div>
                        <div>
                          <div className="bl">Holding a license today</div>
                          <div className="bd">{bizActiveCount === 0
                            ? 'No license in force. The commercial space is unlicensed today.'
                            : bizActiveCount === 1
                              ? `${activeNames}${activeGroups[0].latestExpiry ? `, through ${fmtBizDate(activeGroups[0].latestExpiry)}` : ''}. The storefront is occupied and licensed.`
                              : `${activeNames}. ${bizActiveCount} operators hold licenses in force.`}</div>
                        </div>
                      </div>
                      {bizLongestYears != null && bizLongestGroup && (
                        <div className="kyp-block ind">
                          <div className="bv">{bizLongestYears}</div>
                          <div>
                            <div className="bl">Years — longest tenancy</div>
                            <div className="bd">{bizLongestGroup.businessName}, {fmtBizDate(bizLongestGroup.earliestIssued)}–{bizLongestGroup.effectiveStatus === 'active' ? 'today' : fmtBizDate(bizLongestGroup.latestExpiry)}. {bizLicenseGroups.length} operator{bizLicenseGroups.length === 1 ? '' : 's'} across the record period.</div>
                          </div>
                        </div>
                      )}
                    </div>

                    <div data-testid="business-license-records">
                      {bizLicenseGroups.map((group: any, index: number) => {
                        const revoked = group.latestStatus === 'REV';
                        const statusClass = group.effectiveStatus === 'active' ? 'good' : revoked ? 'bad' : '';
                        const cityStatus = group.latestStatus || 'Not recorded';
                        const cityStatusReading = group.discrepancy
                          ? `${cityStatus} — contradicts the term; we show the term`
                          : `${cityStatus} — agrees with the term`;
                        return (
                          <div className={`kyp-permit ${statusClass}`} key={`${group.businessName}-${index}`} data-testid={`row-biz-license-${index}`}>
                            <div className="ph">
                              <span className="pscope">{group.businessName}</span>
                              {group.tenureYears != null && <span className="pcost">{group.tenureYears}<u>yrs</u></span>}
                            </div>
                            <div className="ptags">
                              <span className={`ptag ${statusClass}`} data-testid={`badge-biz-status-${index}`}>{group.effectiveLabel}</span>
                              {group.licenseTypes.map((licenseType: string) => (
                                <span className="kyp-liccat" key={licenseType} title={licenseType}>{bizLicenseTypeLabel(licenseType)}</span>
                              ))}
                            </div>
                            <div className="pmeta">
                              <div>
                                <div className="pml">Term</div>
                                <div className="pmv">{fmtBizDate(group.earliestIssued)} – {group.effectiveStatus === 'active' && !group.latestExpiry ? 'today' : fmtBizDate(group.latestExpiry)}</div>
                              </div>
                              <div>
                                <div className="pml">City status</div>
                                <div className="pmv dim">{cityStatusReading}</div>
                              </div>
                              {group.rawNameCount > 1 && (
                                <div>
                                  <div className="pml">Records merged</div>
                                  <div className="pmv dim">{group.rawNameCount} — {Array.from(group.rawNames).join(' · ')}</div>
                                </div>
                              )}
                              {group.recordCount > 1 && (
                                <div>
                                  <div className="pml">Licenses held</div>
                                  <div className="pmv dim">{group.recordCount} across {group.tenureYears ?? 'unrecorded'} year{group.tenureYears === 1 ? '' : 's'}</div>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="kyp-src">
                      Source: City of Chicago Business Licenses (r5kz-chrr), matched on the address of record · read {readDate}. Status is read from the license term, not the city's status field, which lags; records are grouped by operator, so a legal suffix does not split one tenant in two.
                    </div>
                  </>
                );
              })() : null}
            </motion.div>
          </AccordionSection>

          {/* Zoning History — first-class evidence section. */}
          <AccordionSection {...accProps("zoningHistory")}>
            <motion.div id="print-section-zoning-history" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.145 }}>
              {isLoadingZoningHistory ? (
                <div className="seccard space-y-3" data-testid="zoning-history-loading" aria-label={REPORT_SECTION_TITLES.zoningHistory}>
                  <Skeleton className="h-24 w-full" />
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-28 w-full" />
                </div>
              ) : (() => {
                const view = zoningHistoryView;
                const filing = view.rezoning;
                const pendingDpd = zoningHistoryData?.pendingDpd || [];
                const countyUnitCount = unitInputs.county?.dwellings ?? null;
                const filingIsChecked = filing?.enriched === true;
                // One card per person. Someone who changed firms is still one person.
                const namedContacts = new Map<string, { role: 'ZONING COUNSEL' | 'ARCHITECT'; contact: any; rows: any[]; firms: string[] }>();
                for (const row of view.rows) {
                  for (const [role, contact] of [['ZONING COUNSEL', row.zoningAttorney], ['ARCHITECT', row.architect]] as const) {
                    if (!contact?.name) continue;
                    const key = `${role}|${String(contact.name).trim().toLowerCase()}`;
                    const known = namedContacts.get(key) ?? { role, contact, rows: [], firms: [] };
                    known.rows.push(row);
                    if (contact.firm && !known.firms.includes(contact.firm)) known.firms.push(contact.firm);
                    namedContacts.set(key, known);
                  }
                }
                const contacts = Array.from(namedContacts.values());
                const statement = filingIsChecked
                  ? [['Property at the time', filing?.existingPropertyContext], ['Reason given', filing?.applicationReason], ['Proposed use', filing?.proposedUse]].filter(([, text]) => !!text)
                  : [];
                const hasNarrative = !!view.boardConfiguration || statement.length > 0;
                const sameZone = (a: unknown, b: unknown) => String(a || '').replace(/\s+/g, '').toUpperCase() === String(b || '').replace(/\s+/g, '').toUpperCase();
                const mapMatchesFiling = !!filing?.toZone && !!facts?.zoning && sameZone(filing.toZone, facts.zoning);
                const hasPending = pendingDpd.length > 0;
                const subsection = buildSubsectionNumbers([
                  ['establishes', hasNarrative],
                  ['record', view.rows.length > 0],
                  ['filed', contacts.length > 0],
                  ['pending', hasPending],
                ]);
                const actionCountLabel = `${view.actionCount} action${view.actionCount === 1 ? '' : 's'}${view.actionCount > 1 ? ' · newest first' : ''}`;
                const formatCountPhrase = (front?: number, rear?: number) => {
                  if (front != null && rear != null) return `${front} front and ${rear} rear dwelling unit${front + rear === 1 ? '' : 's'}`;
                  if (front != null) return `${front} front dwelling unit${front === 1 ? '' : 's'}`;
                  if (rear != null) return `${rear} rear dwelling unit${rear === 1 ? '' : 's'}`;
                  return null;
                };
                const boardYear = String(view.boardConfiguration?.date || '').slice(0, 4);
                const boardFinding = view.boardConfiguration?.description
                  ? `The ${boardYear || 'dated'} Board order addressed the existing front and rear buildings${view.boardUnitCount != null ? ` and kept ${formatCountPhrase(view.boardUnitBreakdown?.front, view.boardUnitBreakdown?.rear) || `${view.boardUnitCount} dwelling units`}` : ''}.`
                  : null;
                const reliefFor = (item: any) => {
                  const base = item.description || item.title || 'Zoning action';
                  const caseLabel = item.type !== 'zba' ? '' : item.ordinanceId ? ` · Case ${item.ordinanceId}` : ' · case number unclear in the scan';
                  const appLabel = item.type === 'legistar' && item.applicationNumber ? ` · application ${item.applicationNumber}` : '';
                  return `${base}${caseLabel}${appLabel}`;
                };
                const typeFor = (item: any) => item.type === 'legistar'
                  ? 'REZONING'
                  : /special\s*use/i.test(`${item.title || ''} ${item.description || ''}`)
                    ? 'SPECIAL USE'
                    : 'VARIATION';
                const decisionFor = (item: any) => item.type === 'legistar'
                  ? (item.passedDate ? 'Passed' : item.status || 'Filed')
                  : item.decision || item.status || 'Recorded';
                const decisionClass = (item: any) => item.type === 'legistar'
                  ? ''
                  : item.decision === 'Approved' ? 'ok' : item.decision === 'Denied' ? 'no' : '';
                const targetPermitAddress = view.developmentElsewhere && view.developmentAddress
                  ? view.developmentAddress
                  : coParcelAddress || run?.address;
                const permitRowsForTarget = (permitsData?.permits || []).filter((permit: any) =>
                  !targetPermitAddress || normalizedZoningAddress(permit.sourceAddress || permit.address) === normalizedZoningAddress(targetPermitAddress),
                );
                const permitLookupResolved = !!coParcelAddress
                  && !!combinedPermitViolations?.addresses?.some((address: string) => normalizedZoningAddress(address) === normalizedZoningAddress(coParcelAddress))
                  && !!permitsData && !permitsData.apiError && !permitsData.parseError
                  && Object.prototype.hasOwnProperty.call(permitsData.addressBreakdown || {}, coParcelAddress);
                const permitDatesAvailable = permitRowsForTarget.every((permit: any) => !permit.issueDate || !Number.isNaN(new Date(permit.issueDate).getTime()));
                // Only the rezoning behind today's district can still lapse.
                const lapseNote = (item: any) => {
                  if (item !== filing || !mapMatchesFiling || !/T-?1$/i.test(String(item.applicationNumber || '')) || !item.passedDate) return null;
                  const ends = new Date(`${String(item.passedDate).slice(0, 10)}T12:00:00`);
                  ends.setFullYear(ends.getFullYear() + 2);
                  const day = ends.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
                  const over = ends.getTime() < Date.now();
                  return <div className="zlapse" data-testid="zoning-history-type1"><b>Type 1 rezoning: it can lapse.</b> The City Council can change the district back when no building permit was obtained within 2 years (<a href={TYPE1_LAPSE_EXAMPLE} target="_blank" rel="noopener noreferrer">§17-13-0311, as applied in 2025 ↗</a>). The 2 years here {over ? 'ended' : 'end'} <b>{day}</b>. Ask the city whether a permit was obtained in time or an extension was granted.</div>;
                };
                const renderRecordRow = (item: any, index: number) => {
                  const date = item.passedDate || item.date;
                  const continued = item.type === 'zba' && item.hearingDates?.length
                    ? ` · continued from ${zoningHistoryDate(item.hearingDates[item.hearingDates.length - 1], true)}`
                    : '';
                  return (
                    <div className="zr" key={`${item.type}-${item.ordinanceId || item.title}-${date}-${index}`} data-testid={`zoning-history-row-${index}`}>
                      <div className="zr1">
                        <span className={`zt ${item.type === 'zba' ? 'zba' : ''}`}>{typeFor(item)}</span>
                        <span className={`zs ${decisionClass(item)}`}>{decisionFor(item)}</span>
                        <span className="zd">{zoningHistoryDate(date, true)}</span>
                      </div>
                      <div className="z2">{reliefFor(item)}{continued && <span className="app">{continued}</span>}</div>
                      {lapseNote(item)}
                      {(item.filedBy || item.zoningAttorney) && <div className="z2">{item.filedBy ?? `Filed by ${[item.zoningAttorney.name, item.zoningAttorney.firm].filter(Boolean).join(', ')}`}</div>}
                      {item.matchedBy === 'map' && <div className="z2">This lot sits inside the area the city drew for this case.</div>}
                      <div className="z3">
                        {item.attachmentUrl && <a className="inline-flex items-center gap-1" href={item.attachmentUrl} target="_blank" rel="noopener noreferrer"><FileText className="h-3 w-3" />{item.type === 'zba' ? 'Decision PDF' : 'Filed PDF'} ↗</a>}
                        {item.recordUrl && <>{item.attachmentUrl && <span className="sep">·</span>}<a href={item.recordUrl} target="_blank" rel="noopener noreferrer">City Clerk record ↗</a></>}
                        {!item.attachmentUrl && !item.recordUrl && <span>{item.source || 'Official public record'}</span>}
                      </div>
                    </div>
                  );
                };
                const renderPendingRow = (application: any, index: number) => (
                  <div className="zr" key={application.id || index} data-testid={`zoning-history-pending-row-${index}`}>
                    <div className="zr1">
                      <span className="zt">PENDING APPLICATION</span>
                      <span className="zs">{application.status || 'Filed'}</span>
                      <span className="zd">{zoningHistoryDate(application.hearingDate, true)}</span>
                    </div>
                    <div className="z2"><a href={application.applicationUrl || application.hearingUrl} target="_blank" rel="noopener noreferrer">{application.address}</a> · {application.applicationType}</div>
                    {application.applicant && <div className="z2">Applicant: {application.applicant}</div>}
                    <div className="z2">{application.proposal}</div>
                    <div className="z3">
                      {application.applicationUrl && <a href={application.applicationUrl} target="_blank" rel="noopener noreferrer">Application ↗</a>}
                      {application.hearingUrl && <><span className="sep">·</span><a href={application.hearingUrl} target="_blank" rel="noopener noreferrer">Official hearing page ↗</a></>}
                    </div>
                  </div>
                );
                return (
                  <div className="seccard" data-testid="zoning-history-content">
                    {view.actionCount === 0 ? (
                      <div className="kyp-empty" data-testid="zoning-history-empty">
                        {zoningHistorySearchStatus.empty}
                      </div>
                    ) : (
                      <>
                        {view.developmentElsewhere && view.developmentAddress && (
                          <div className="kyp-caveat" data-testid="zoning-history-development-address">
                            <b>Named development address:</b> {view.developmentAddress}. Permit activity on this parcel is not used as an outcome for that stated development.
                          </div>
                        )}
                        <div className={`kyp-blocks hero ${(filing || view.hasUnenactedMapFiling) && view.caseRows.length > 0 ? '' : 'two'}`} data-testid="zoning-history-hero-facts">
                          <div className="kyp-block ind">
                            <div><div className="bv">{facts?.zoning || 'Not in the record'}</div><div className="bl">Today’s designation</div></div>
                            <div className="bbreak">
                              {mapMatchesFiling && <div className="br"><b>Set by</b><span>the {String(filing.passedDate || filing.date || '').slice(0, 4)} rezoning</span></div>}
                              <div className="br"><b>Allows</b><span>{zoningInfo?.description || zoningInfo?.category || 'the district’s listed use classes'}</span></div>
                            </div>
                          </div>
                          {(filing || view.hasUnenactedMapFiling) && (
                            <div className="kyp-block ind">
                              <div><div className="bv">{filing ? `${filing.fromZone ? `${filing.fromZone} → ` : ''}${filing.toZone || facts?.zoning || '—'}` : 'Filed'}</div><div className="bl">{filing ? `Rezoned in ${String(filing.passedDate || filing.date || '').slice(0, 4)}` : 'Rezoning filed — no passage recorded'}</div></div>
                              <div className="bbreak">
                                {filing ? (
                                  <>
                                    {filing.introducedDate && <div className="br"><b>Filed</b><span>{zoningHistoryDate(filing.introducedDate, true)}</span></div>}
                                    <div className="br"><b>Passed</b><span>{zoningHistoryDate(filing.passedDate || filing.date, true)}</span></div>
                                    {filing.applicant && <div className="br"><b>For</b><span>{filing.applicant}</span></div>}
                                  </>
                                ) : <div className="br"><b>Status</b><span>passage not recorded</span></div>}
                              </div>
                            </div>
                          )}
                          {view.caseRows.length > 0 && <div className="kyp-block ind">
                            <div><div className="bv">{view.boardUnitCount ?? view.caseRows.length}</div><div className="bl">{view.boardUnitCount != null ? `Dwelling units the ${boardYear || 'dated'} order kept here` : `Zoning Board case${view.caseRows.length === 1 ? '' : 's'}`}</div></div>
                            <div className="bbreak">
                              {view.boardUnitBreakdown ? (
                                <>
                                  {view.boardUnitBreakdown.front != null && <div className="br"><b>Front</b><span>{view.boardUnitBreakdown.front} dwelling unit{view.boardUnitBreakdown.front === 1 ? '' : 's'}</span></div>}
                                  {view.boardUnitBreakdown.rear != null && <div className="br"><b>Rear</b><span>{view.boardUnitBreakdown.rear} dwelling unit{view.boardUnitBreakdown.rear === 1 ? '' : 's'}</span></div>}
                                </>
                              ) : view.caseRows.map((item: any) => <div className="br" key={item.ordinanceId || item.title}><b>{item.decision || 'Record'}</b><span>{item.ordinanceId || 'number unclear in the scan'}</span></div>)}
                            </div>
                          </div>}
                        </div>

                        {filing?.toZone && facts?.zoning && !mapMatchesFiling && (
                          <div className="kyp-caveat" data-testid="zoning-history-map-differs"><b>The city map shows {facts.zoning}, not {filing.toZone}.</b> The {String(filing.passedDate || filing.date || '').slice(0, 4)} rezoning was to {filing.toZone}. Confirm the current district with the city before relying on either.</div>
                        )}

                        {hasNarrative && (
                          <>
                            <KypSubhead subsection={subsection.establishes}><span className="lbl">What the filings say</span><span className="ct">{statement.length > 0 ? `${String(filing?.passedDate || filing?.date || '').slice(0, 4)} rezoning, in the applicant’s words as scanned` : ''}{statement.length > 0 && view.boardConfiguration?.ordinanceId ? ' · ' : ''}{view.boardConfiguration?.ordinanceId ? `Board order ${view.boardConfiguration.ordinanceId}` : ''}</span><span className="rule" /></KypSubhead>
                            <div>
                            <div className="kyp-says lg" style={view.boardConfiguration ? undefined : { gridTemplateColumns: '1fr' }}>
                              <div className="sc">
                                {view.boardConfiguration && <div className="sh">Found in the record</div>}
                                <ul>
                                  {boardFinding && <li><b>{view.boardUnitCount != null ? `${view.boardUnitCount} dwelling units in the ${boardYear || 'dated'} order.` : 'The existing front and rear buildings are described here.'}</b> {boardFinding} <span className="gate">Board order, not a certificate of occupancy</span></li>}
                                  {statement.map(([label, text]) => <li key={label}><b>{label}:</b> {text}</li>)}
                                  {filing?.developmentAddress && !view.developmentElsewhere && <li><b>Named development address:</b> {filing.developmentAddress}</li>}
                                </ul>
                              </div>
                              {view.boardConfiguration && <div className="sc">
                                <div className="sh">Still to confirm</div>
                                <ul>
                                  {view.boardConfiguration && <li><b>Whether the rear unit is legally established.</b> A Board order is strong evidence, but it is not a certificate of occupancy.</li>}
                                  {view.caseRows.some((item: any) => item.decision === 'Approved') && <li><b>Whether a permit application was filed but never issued.</b> The permit record is issuance-led, so a filed-and-stalled application would not appear.</li>}
                                  {countyUnitCount != null && view.boardUnitCount != null && countyUnitCount !== view.boardUnitCount && <li><b>The recorded unit count.</b> Cook County lists {countyUnitCount}; the Board order states {view.boardUnitCount}.<span className="gate">county: {countyUnitCount} · Board order: {view.boardUnitCount}</span></li>}
                                </ul>
                              </div>}
                            </div>
                            </div>
                          </>
                        )}

                        {view.rows.length > 0 && (
                          <>
                            <KypSubhead subsection={subsection.record} data-testid="zoning-history-records"><span className="lbl">Every action</span><span className="ct">{actionCountLabel}</span><span className="rule" /></KypSubhead>
                            <div>
                            <div className="kyp-zrec">
                              {view.matters.length >= 2 ? view.matters.map((matter: any) => {
                                const approved = matter.rows.filter((item: any) =>
                                  item.type === 'zba'
                                  && item.decision === 'Approved'
                                  && !/special\s*use/i.test(`${item.title || ''} ${item.description || ''}`),
                                );
                                const decisionDate = approved.map((item: any) => item.date).filter((date: string) => date?.length === 10).sort().pop();
                                const expiry = decisionDate ? new Date(`${decisionDate}T12:00:00`) : null;
                                if (expiry) expiry.setFullYear(expiry.getFullYear() + 1);
                                const hasPermitInWindow = expiry && permitRowsForTarget.some((permit: any) => {
                                  const issued = new Date(permit.issueDate).getTime();
                                  const start = new Date(`${decisionDate}T00:00:00`).getTime();
                                  return Number.isFinite(issued) && issued >= start && issued <= expiry.getTime();
                                });
                                const hasLaterPermit = expiry && permitRowsForTarget.some((permit: any) => {
                                  const issued = new Date(permit.issueDate).getTime();
                                  return Number.isFinite(issued) && issued > expiry.getTime();
                                });
                                return <Fragment key={matter.key}>{(matter.rows.length > 1 || matter.label) && <div className="zgrp">{matter.label ? `For ${matter.label}` : 'Decided together'}<span className="ztrack">{matter.track}</span></div>}{matter.rows.map(renderRecordRow)}{approved.length > 0 && permitLookupResolved && permitDatesAvailable && expiry && <div className="zgnote"><b>{hasPermitInWindow ? 'Issued permit activity was found in the 12-month window.' : 'No issued permit was found in the checked 12-month window.'}</b> Under §17-13-1106, a variation is void unless a building permit is applied for within 12 months; this window ended <b>{expiry.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</b>. {hasPermitInWindow ? 'The public permit record supports timely activity, but confirm the application date with the City.' : hasLaterPermit ? <>Later issued-permit activity exists at <b>{targetPermitAddress}</b>, but it does not establish that this variation was exercised on time.</> : <>The issuance-led permit record does not establish timely exercise; a filed but unissued application would not appear.</>}</div>}</Fragment>;
                              }) : <>{view.rows.map(renderRecordRow)}</>}
                            </div>
                            </div>
                          </>
                        )}

                        {view.caseRows.some((item: any) => item.decision === 'Approved') && (
                          <div className="kyp-caveat" data-testid="zoning-history-board-lapse"><b>A Zoning Board approval can lapse.</b> It covers one proposal, and it ends if the owner did not follow through with a permit in time. Check the permit record before relying on it.</div>
                        )}

                        {contacts.length > 0 && (
                          <>
                            <KypSubhead subsection={subsection.filed} data-testid="zoning-history-professionals"><span className="lbl">Who filed them</span><span className="ct">{contacts.length} named</span><span className="rule" /></KypSubhead>
                            <div>
                            {contacts.map(({ role, contact, rows: contactRows, firms }, index) => {
                              const newestDocument = contactRows.find((row: any) => row.attachmentUrl)?.attachmentUrl;
                              const kinds = contactRows.map((row: any) => `${typeFor(row).toLowerCase()} ${String(row.passedDate || row.date || '').slice(0, 4)}`.trim());
                              const what = Array.from(new Set(kinds)).map((kind) => { const n = kinds.filter((k) => k === kind).length; return n > 1 ? `${kind} (${n})` : kind; }).join(', ');
                              return <div className="kyp-procard" key={`${role}-${contact.name}`} data-testid={`zoning-history-professional-${index}`}>
                                <div className="ptop"><span className="prole">{role}</span><span className="pnm">{contact.name}</span><span className="pera">Named in filing</span></div>
                                {firms.length > 0 && <div className="pfirm">{firms[0]}{firms.length > 1 ? ` · earlier filings here: ${firms.slice(1).join(', ')}` : ''}</div>}
                                <div className="phere"><b>Here</b> · <span className="n">{contactRows.length}</span> of {view.actionCount} action{view.actionCount === 1 ? '' : 's'} — {what}</div>
                                <div className="pcity"><span>{contact.citywide ? `Named on ${contact.citywide} zoning filing${contact.citywide === 1 ? '' : 's'} citywide since January ${contact.citywideSince}.` : 'Showing this parcel’s filings only.'}</span>{newestDocument && <a className="pview" href={newestDocument} target="_blank" rel="noopener noreferrer">Newest filing ↗</a>}</div>
                              </div>;
                            })}
                            </div>
                          </>
                        )}
                        {contacts.length > 0 && <div className="kyp-footnote">Every professional named in a zoning filing is listed — a starting point, not a recommendation. Some records name no one, so a missing name is not evidence that no one was involved.</div>}
                        <div className="kyp-src">Source: Office of the City Clerk for rezoning records and applications · City of Chicago Zoning Board docket and signed decisions{view.caseRows.some((item: any) => item.decision === 'Approved') ? ' · variation time limit: Chicago Zoning Ordinance §17-13-1106' : ''} · today’s designation from the City of Chicago zoning map{zoningHistoryCoverage ? ` · ${zoningHistoryCoverage}` : ''}</div>
                      </>
                    )}
                    {hasPending && (
                      <>
                        <KypSubhead subsection={subsection.pending}><span className="lbl">Pending applications</span><span className="ct">{pendingDpd.length}</span><span className="rule" /></KypSubhead>
                        <div>
                        <div className="kyp-zrec" data-testid="zoning-history-dpd-context">
                          {pendingDpd.map(renderPendingRow)}
                          {zoningHistoryData?.dpdCoverage?.note && <div className="zgnote">{zoningHistoryData.dpdCoverage.note}</div>}
                        </div>
                        <div className="kyp-caveat">This is a filed application signal, not an approval, permit, or proof of construction.</div>
                        </div>
                      </>
                    )}
                  </div>
                );
              })()}
            </motion.div>
          </AccordionSection>
          {/* Project Use Specific Analysis - Collapsible Section */}
          <AccordionSection {...accProps("analysis")}>
          {projectAnalysisApplicable ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.15 }}
          >
            <OpenStatusContext.Provider value={openStatusPlace}>
            {isDaycare ? (
              <DaycareAnalysis
                scope={areaViewMode}
                onScopeChange={setAreaViewMode}
                areaData={areaViewMode === "zip" ? childcareData : communityChildcareData}
                enhancedData={areaViewMode === "zip" ? childcareEnhancedZipData : childcareEnhancedData}
                capacityData={areaViewMode === "zip" ? childcareCapacityZipData : childcareCapacityData}
                communityArea={facts?.communityArea}
                zipCode={facts?.zipCode}
                ward={facts?.ward}
                isAccessLoading={areaViewMode === "zip" ? isLoadingChildcare : isLoadingCommunityChildcare}
                isAccessError={areaViewMode === "zip" ? isChildcareError : isCommunityChildcareError}
                onAccessRetry={areaViewMode === "zip" ? () => refetchChildcare() : () => refetchCommunityChildcare()}
                isEnhancedLoading={areaViewMode === "zip" ? isLoadingChildcareEnhancedZip : isLoadingChildcareEnhanced}
                isEnhancedError={areaViewMode === "zip" ? isChildcareEnhancedZipError : isChildcareEnhancedError}
                onEnhancedRetry={areaViewMode === "zip" ? () => refetchChildcareEnhancedZip() : () => refetchChildcareEnhanced()}
                isCapacityLoading={areaViewMode === "zip" ? isLoadingCapacityZip : isLoadingCapacity}
                isCapacityError={areaViewMode === "zip" ? isChildcareCapacityZipError : isChildcareCapacityError}
                onCapacityRetry={areaViewMode === "zip" ? () => refetchChildcareCapacityZip() : () => refetchChildcareCapacity()}
                nearbyData={isDaycare ? nearbyDayCaresData : undefined}
                isNearbyLoading={isDaycare && isLoadingNearbyDayCares}
                isNearbyError={isDaycare && isNearbyDayCaresError}
                onNearbyRetry={() => refetchNearbyDayCares()}
                googleData={isDaycare ? googlePlacesDaycareData : undefined}
                isGoogleLoading={isDaycare && isLoadingGooglePlacesDaycare}
                isGoogleError={isDaycare && isGooglePlacesDaycareError}
                onGoogleRetry={() => refetchGooglePlacesDaycare()}
                googleConfirmed={isDaycare && !!daycareSearchTerm && placesConfirmed}
                googleSearchTerm={daycareSearchTerm || undefined}
                buildingSqFt={run?.manualBuildingSqFt ?? propertyTaxData?.buildingSquareFeet ?? pinLookupData?.commercialData?.bldgSf ?? null}
                buildingType={propertyTaxData?.buildingType ?? null}
                landSqFt={run?.manualLandSqFt ?? propertyTaxData?.landSquareFeet ?? pinLookupData?.commercialData?.landSf ?? null}
                stories={run?.manualStories ?? propertyTaxData?.stories ?? null}
                buildingSource={run?.manualBuildingSqFt != null ? (run.sourceListingUrl ? "Manual entry or listing" : "Manual entry") : propertyTaxData?.buildingSquareFeet != null ? "Cook County Assessor" : pinLookupData?.commercialData?.bldgSf != null ? "Commercial property record" : undefined}
                landSource={run?.manualLandSqFt != null ? (run.sourceListingUrl ? "Manual entry or listing" : "Manual entry") : propertyTaxData?.landSquareFeet != null ? "Cook County Assessor" : pinLookupData?.commercialData?.landSf != null ? "Commercial property record" : undefined}
                storiesSource={run?.manualStories != null ? (run.sourceListingUrl ? "Manual entry or listing" : "Manual entry") : propertyTaxData?.stories != null ? "Cook County Assessor" : undefined}
                updateProperty={({ id: propertyId, data }) => updateManualProperty.mutateAsync({ id: propertyId, data: data as any })}
                updatePending={updateManualProperty.isPending}
                runId={run?.id}
                daycareScenarioKey={daycareScenarioKey}
                onDaycareScenarioKeyChange={setDaycareScenarioKey}
                daycareRevenueRate={daycareRevenueRate}
                onDaycareRevenueRateChange={setDaycareRevenueRate}
              />
            ) : (
            <React.Fragment>
          {(
            (isGrocery && !!(groceryData || communityGroceryData))
            || (isSeniorCare && !!(seniorsData || seniorsZipData))
            || (isDaycareOrSchool && !isDaycare && !!(
              childcareData || communityChildcareData
              || childcareEnhancedZipData || childcareEnhancedData
              || childcareCapacityZipData || childcareCapacityData
            ))
          ) && (
            <ProjectUseAreaControl
              value={areaViewMode}
              onChange={setAreaViewMode}
              zipCode={facts?.zipCode}
              communityArea={facts?.communityArea}
              ward={facts?.ward}
            />
          )}

          {/* Childcare Access Section - Only shown when Day Care or School is selected */}
          {isDaycareOrSchool && !isDaycare && (
          <div id="print-section-childcare">
            <KypSubhead subsection={projectUseSubsections.childcareAccess}><span className="lbl">Childcare access</span></KypSubhead>
              <div>
                {childcareAccessTabs}
                {!((areaViewMode === "zip" ? childcareData : communityChildcareData))
                  && !(areaViewMode === "zip" ? isLoadingChildcare : isLoadingCommunityChildcare) && (
                  <div className="kyp-src">Scope: ZIP {facts?.zipCode ?? "unavailable"} or {facts?.communityArea ?? "community area"}, per the selected area control. Source detail is unavailable because no childcare-access response was returned.</div>
                )}
              </div>
          </div>
          )}

          {/* Enhanced Childcare Demographics - Age Breakdown & Parent Labor Force */}
          {isDaycareOrSchool && !isDaycare && (childcareEnhancedZipData || childcareEnhancedData) && (
          <div id="print-section-childcare-demographics">
            <KypSubhead subsection={projectUseSubsections.childcareDemographics}><span className="lbl">Childcare demographics</span></KypSubhead>
              <div className="space-y-6">
                {(areaViewMode === 'zip' ? isLoadingChildcareEnhancedZip : isLoadingChildcareEnhanced) ? (
                  <div className="space-y-3">
                    <Skeleton className="h-6 w-2/3" />
                    <Skeleton className="h-4 w-full" />
                  </div>
                ) : (() => {
                  const enhancedData = areaViewMode === 'zip' ? childcareEnhancedZipData : childcareEnhancedData;
                  if (!enhancedData) return null;
                  return (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="bg-secondary rounded-lg border border-border p-4">
                        <p className="text-xs font-jbmono text-muted-foreground uppercase font-semibold">Ages 0-2 (Infants/Toddlers)</p>
                        <p className="text-2xl font-bold text-primary">{enhancedData.children0to2?.toLocaleString() ?? "—"}</p>
                        <p className="text-sm text-muted-foreground">{enhancedData.pct0to2}% of under-5</p>
                      </div>
                      <div className="bg-secondary rounded-lg border border-border p-4">
                        <p className="text-xs font-jbmono text-muted-foreground uppercase font-semibold">Ages 3-4 (Preschool)</p>
                        <p className="text-2xl font-bold text-primary">{enhancedData.children3to4?.toLocaleString() ?? "—"}</p>
                        <p className="text-sm text-muted-foreground">{enhancedData.pct3to4}% of under-5</p>
                      </div>
                    </div>

                  </>
                  );
                })()}
              </div>
              <div className="kyp-src">Scope: ZIP {facts?.zipCode ?? "unavailable"} or {facts?.communityArea ?? "community area"}, per the selected area control. Source: American Community Survey 5-Year Estimates, table B09001.</div>
          </div>
          )}

          {/* Parents in Labor Force */}
          {isDaycareOrSchool && !isDaycare && (childcareEnhancedZipData || childcareEnhancedData) && (
          <div id="print-section-parents-labor">
            <KypSubhead subsection={projectUseSubsections.parentsLabor}><span className="lbl">Parents in labor force</span></KypSubhead>
              <div className="space-y-4">
                {(() => {
                  const enhancedData = areaViewMode === 'zip' ? childcareEnhancedZipData : childcareEnhancedData;
                  if (!enhancedData) return null;
                  return (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="bg-secondary rounded-xl border border-border p-4">
                        <p className="text-xs font-jbmono text-muted-foreground uppercase font-semibold">Children 0-5 Years</p>
                        <p className="text-2xl font-bold text-foreground">{enhancedData.parentsInLaborForcePct0to5 == null ? "—" : `${enhancedData.parentsInLaborForcePct0to5}%`}</p>
                        <p className="text-sm text-muted-foreground">Source-reported children: {enhancedData.parentsInLaborForce0to5?.toLocaleString() ?? "—"}</p>
                      </div>
                      <div className="bg-secondary rounded-xl border border-border p-4">
                        <p className="text-xs font-jbmono text-muted-foreground uppercase font-semibold">Children 6-17 Years</p>
                        <p className="text-2xl font-bold text-foreground">{enhancedData.parentsInLaborForcePct6to17 == null ? "—" : `${enhancedData.parentsInLaborForcePct6to17}%`}</p>
                        <p className="text-sm text-muted-foreground">Parents in labor force</p>
                      </div>
                    </div>

                    <ProjectUseCountBlocks counts={[{ value: enhancedData.laborForceDelta == null ? "—" : `${enhancedData.laborForceDelta} pts`, label: "Difference between age cohorts" }]} />

                  </>
                  );
                })()}
              </div>
              <div className="kyp-src">Scope: ZIP {facts?.zipCode ?? "unavailable"} or {facts?.communityArea ?? "community area"}, per the selected area control. Source: Census ACS, {(areaViewMode === "zip" ? childcareEnhancedZipData : childcareEnhancedData)?.dataYear}, direct for ZIPs and via IECAM for community areas. The count is source-reported children under 6 with all resident parents in the labor force, not a count proxy. Community-area 6–17 and delta values are unavailable in the official export. Difference is the older-minus-younger percentage-point gap, not a demand classification.</div>
          </div>
          )}

          {/* Day Care Needs Estimator - Right after Childcare Demographics */}
          {isDaycareOrSchool && !isDaycare && (childcareData || communityChildcareData) && (
          <div id="print-section-daycare-estimator">
            <KypSubhead subsection={projectUseSubsections.daycareEstimator}><span className="lbl">Day care needs estimator</span></KypSubhead>
              <div>
                {(() => {
                  // Use same data source as Childcare Access for consistency
                  const accessData = areaViewMode === 'zip' ? childcareData : communityChildcareData;

                  if (!accessData) return <p className="text-sm text-muted-foreground">Insufficient data for estimator.</p>;

                  const totalChildren = accessData.childrenUnder5;
                  const totalSlots = accessData.licensedSlots;
                  const childrenPerSlot = totalSlots > 0 ? totalChildren / totalSlots : 0;
                  const avgCapacity = 78;

                  // 1:1 ratio calculation (1 slot per child)
                  const gap1to1 = totalChildren - totalSlots;
                  const daycares1to1 = gap1to1 > 0 ? Math.ceil(gap1to1 / avgCapacity) : 0;

                  // 1:1.5 ratio calculation (1.5 children per slot)
                  const targetSlots1to1_5 = totalChildren / 1.5;
                  const gap1to1_5 = targetSlots1to1_5 - totalSlots;
                  const daycares1to1_5 = gap1to1_5 > 0 ? Math.ceil(gap1to1_5 / avgCapacity) : 0;

                  // 1:1.75 ratio calculation (1.75 children per slot)
                  const targetSlots1to1_75 = totalChildren / 1.75;
                  const gap1to1_75 = targetSlots1to1_75 - totalSlots;
                  const daycares1to1_75 = gap1to1_75 > 0 ? Math.ceil(gap1to1_75 / avgCapacity) : 0;

                  return (
                    <div className="space-y-4">
                      {/* Key Metrics */}
                      <div className="grid grid-cols-3 gap-3">
                        <div className="bg-secondary rounded-xl border border-border p-3 text-center">
                          <p className="text-xs font-jbmono text-muted-foreground uppercase font-semibold">Children Under 5</p>
                          <p className="text-xl font-bold text-foreground">{totalChildren.toLocaleString()}</p>
                        </div>
                        <div className="bg-secondary rounded-xl border border-border p-3 text-center">
                          <p className="text-xs font-jbmono text-muted-foreground uppercase font-semibold">Total Slots</p>
                          <p className="text-xl font-bold text-foreground">{totalSlots.toLocaleString()}</p>
                        </div>
                        <div className="bg-secondary rounded-xl border border-border p-3 text-center">
                          <p className="text-xs font-jbmono text-muted-foreground uppercase font-semibold">Children per Slot</p>
                          <p className="text-xl font-bold text-foreground">
                            {childrenPerSlot > 0 ? childrenPerSlot.toFixed(1) : 'N/A'}
                          </p>
                        </div>
                      </div>

                      {/* Daycares Needed - Three Targets */}
                      <div className="grid grid-cols-3 gap-3">
                        {/* 1:1 Target */}
                        <div className="rounded-lg p-3 text-center bg-secondary border border-border">
                          <p className="text-xs font-jbmono text-muted-foreground uppercase font-semibold mb-1">1:1 Ratio</p>
                          <p className="text-xs text-muted-foreground mb-2">(1 slot per child)</p>
                          {daycares1to1 > 0 ? (
                            <>
                              <p className="text-2xl font-bold text-muted-foreground">~{daycares1to1}</p>
                              <p className="text-xs text-muted-foreground">daycares needed</p>
                              <p className="text-xs text-muted-foreground mt-1">(~{gap1to1.toLocaleString()} slot gap)</p>
                            </>
                          ) : (
                            <>
                              <p className="text-xs font-medium text-foreground">0 modeled sites</p>
                            </>
                          )}
                        </div>

                        {/* 1:1.5 Target */}
                        <div className="rounded-lg p-3 text-center bg-secondary border border-border">
                          <p className="text-xs font-jbmono text-muted-foreground uppercase font-semibold mb-1">1:1.5 Ratio</p>
                          <p className="text-xs text-muted-foreground mb-2">(1.5 children per slot)</p>
                          {daycares1to1_5 > 0 ? (
                            <>
                              <p className="text-2xl font-bold text-muted-foreground">~{daycares1to1_5}</p>
                              <p className="text-xs text-muted-foreground">daycares needed</p>
                              <p className="text-xs text-muted-foreground mt-1">(~{Math.round(gap1to1_5).toLocaleString()} slot gap)</p>
                            </>
                          ) : (
                            <>
                              <p className="text-xs font-medium text-foreground">0 modeled sites</p>
                            </>
                          )}
                        </div>

                        {/* 1:1.75 Target */}
                        <div className="rounded-lg p-3 text-center bg-secondary border border-border">
                          <p className="text-xs font-jbmono text-muted-foreground uppercase font-semibold mb-1">1:1.75 Ratio</p>
                          <p className="text-xs text-muted-foreground mb-2">(1.75 children per slot)</p>
                          {daycares1to1_75 > 0 ? (
                            <>
                              <p className="text-2xl font-bold text-muted-foreground">~{daycares1to1_75}</p>
                              <p className="text-xs text-muted-foreground">daycares needed</p>
                              <p className="text-xs text-muted-foreground mt-1">(~{Math.round(gap1to1_75).toLocaleString()} slot gap)</p>
                            </>
                          ) : (
                            <>
                              <p className="text-xs font-medium text-muted-foreground">0 modeled sites</p>
                            </>
                          )}
                        </div>
                      </div>

                    </div>
                  );
                })()}
                <div className="kyp-src">Model only: scenario targets use the displayed 1:1, 1:1.5, and 1:1.75 ratios and an app-set planning assumption of 78 children per site. Formula: positive target-slot gap ÷ 78. This is not a licensed-capacity determination. Inputs are the selected ZIP or community-area access estimates.</div>
              </div>
          </div>
          )}

          {/* Site Specific Day Care Details - Always show when day care is selected */}
          {isDaycareOrSchool && !isDaycare && (
          <div id="print-section-site-daycare-details">
            <KypSubhead subsection={projectUseSubsections.siteDetails}><span className="lbl">Site details</span></KypSubhead>
              <div>
                {(() => {
                  // Priority: manual/listing data first, then property tax API, then commercial data (primary then co-parcel)
                  const buildingSqFt = run?.manualBuildingSqFt || propertyTaxData?.buildingSquareFeet || pinLookupData?.commercialData?.bldgSf || 0;
                  const landSqFt = run?.manualLandSqFt || propertyTaxData?.landSquareFeet || pinLookupData?.commercialData?.landSf || 0;
                  const stories = (run?.manualStories ? parseFloat(String(run.manualStories)) : null) || propertyTaxData?.stories || 1;

                  // Show form if no data OR if user is editing
                  if (!buildingSqFt || isEditingDaycareDetails) {
                    return (
                      <div className="space-y-4">
                        {!buildingSqFt && (
                          <div className="p-4 rounded-lg bg-secondary border border-border">
                            <div className="flex items-start gap-3">
                              <AlertTriangle className="w-5 h-5 text-muted-foreground mt-0.5 flex-shrink-0" />
                              <div className="space-y-2">
                                <p className="text-sm font-medium text-foreground">
                                  Building information needed for capacity calculations
                                </p>
                                <p className="text-sm text-muted-foreground">
                                  To calculate daycare capacity, we need the building square footage. This data couldn't be retrieved automatically.
                                </p>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Inline manual entry form */}
                        <div className="p-4 rounded-lg bg-secondary border border-border space-y-4">
                          <p className="text-sm font-medium text-foreground">
                            {isEditingDaycareDetails ? 'Edit property details:' : 'Enter property details from your listing or records:'}
                          </p>
                          <div className="grid grid-cols-3 gap-3">
                            <div>
                              <Label htmlFor="daycare-building-sqft" className="text-xs text-muted-foreground">Building Sq Ft *</Label>
                              <Input
                                id="daycare-building-sqft"
                                type="number"
                                placeholder="e.g. 5000"
                                value={manualBuildingSqFt}
                                onChange={(e) => setManualBuildingSqFt(e.target.value)}
                                className="mt-1 bg-white"
                                data-testid="input-daycare-building-sqft"
                              />
                            </div>
                            <div>
                              <Label htmlFor="daycare-land-sqft" className="text-xs text-muted-foreground">Land Sq Ft</Label>
                              <Input
                                id="daycare-land-sqft"
                                type="number"
                                placeholder="e.g. 10000"
                                value={manualLandSqFt}
                                onChange={(e) => setManualLandSqFt(e.target.value)}
                                className="mt-1 bg-white"
                                data-testid="input-daycare-land-sqft"
                              />
                            </div>
                            <div>
                              <Label htmlFor="daycare-stories" className="text-xs text-muted-foreground">Stories</Label>
                              <Input
                                id="daycare-stories"
                                type="number"
                                placeholder="e.g. 2"
                                value={manualStories}
                                onChange={(e) => setManualStories(e.target.value)}
                                className="mt-1 bg-white"
                                data-testid="input-daycare-stories"
                              />
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              onClick={async () => {
                                if (!id || !manualBuildingSqFt) return;
                                await updateManualProperty.mutateAsync({
                                  id,
                                  data: {
                                    manualBuildingSqFt: manualBuildingSqFt ? parseInt(manualBuildingSqFt) : null,
                                    manualLandSqFt: manualLandSqFt ? parseInt(manualLandSqFt) : null,
                                    manualStories: manualStories ? parseInt(manualStories) : null,
                                  }
                                });
                                setIsEditingDaycareDetails(false);
                              }}
                              disabled={updateManualProperty.isPending || !manualBuildingSqFt}
                              className="bg-foreground hover:bg-foreground/80"
                              data-testid="button-save-daycare-details"
                            >
                              {updateManualProperty.isPending ? 'Saving...' : (isEditingDaycareDetails ? 'Update Capacity' : 'Calculate Capacity')}
                            </Button>
                            {isEditingDaycareDetails && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setIsEditingDaycareDetails(false)}
                                data-testid="button-cancel-daycare-edit"
                              >
                                Cancel
                              </Button>
                            )}
                          </div>
                        </div>

                      </div>
                    );
                  }

                  const efficientCapacity = Math.floor(buildingSqFt / 75);
                  const comfortableCapacity = Math.floor(buildingSqFt / 90);

                  const buildingFootprint = stories > 0 ? Math.round(buildingSqFt / stories) : buildingSqFt;
                  const estimatedOutdoorSpace = Math.max(0, landSqFt - buildingFootprint);

                  return (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                        <div className="rounded-lg p-4 bg-secondary border border-border text-center">
                          <p className="text-xs font-jbmono text-muted-foreground uppercase font-semibold mb-1">75 sq ft / child</p>
                          <p className="text-xs text-muted-foreground mb-2">planning assumption</p>
                          <p className="text-3xl font-bold text-foreground">{efficientCapacity.toLocaleString()}</p>
                          <p className="text-xs text-muted-foreground">max children</p>
                        </div>

                        <div className="rounded-lg p-4 bg-secondary border border-border text-center">
                          <p className="text-xs font-jbmono text-muted-foreground uppercase font-semibold mb-1">90 sq ft / child</p>
                          <p className="text-xs text-muted-foreground mb-2">planning assumption</p>
                          <p className="text-3xl font-bold text-foreground">{comfortableCapacity.toLocaleString()}</p>
                          <p className="text-xs text-muted-foreground">max children</p>
                        </div>
                      </div>


                      <div className="grid grid-cols-2 gap-4 text-sm">
                        <div className="space-y-1">
                          <p className="text-muted-foreground">Building Size</p>
                          <p className="font-medium">{buildingSqFt.toLocaleString()} sq ft</p>
                        </div>
                        <div className="space-y-1">
                          <p className="text-muted-foreground">Building Type</p>
                          <p className="font-medium">{propertyTaxData?.buildingType || 'Unknown'}</p>
                        </div>
                      </div>

                      {/* Edit button */}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          // Pre-populate form with current values
                          setManualBuildingSqFt(String(run?.manualBuildingSqFt || propertyTaxData?.buildingSquareFeet || ''));
                          setManualLandSqFt(String(run?.manualLandSqFt || propertyTaxData?.landSquareFeet || ''));
                          setManualStories(String(run?.manualStories || propertyTaxData?.stories || ''));
                          setIsEditingDaycareDetails(true);
                        }}
                        data-testid="button-edit-daycare-details"
                      >
                        <Pencil className="w-3 h-3 mr-1" />
                        Edit Building Details
                      </Button>

                      {landSqFt > 0 && (
                        <div className="border-t pt-4 mt-4">
                          <div className="flex items-center gap-2 mb-3">
                            <TreePine className="w-4 h-4 text-[#2b3a9e]" />
                            <p className="font-jbmono text-[11px] font-bold uppercase tracking-[0.14em] text-[#565651]">Outdoor Space Potential</p>
                          </div>

                          <div className="grid grid-cols-3 gap-3 text-sm">
                            <div className="space-y-1">
                              <p className="text-muted-foreground text-xs">Land Size</p>
                              <p className="font-medium">{landSqFt.toLocaleString()} sq ft</p>
                            </div>
                            <div className="space-y-1">
                              <p className="text-muted-foreground text-xs">Building Footprint</p>
                              <p className="font-medium">~{buildingFootprint.toLocaleString()} sq ft</p>
                            </div>
                            <div className="space-y-1">
                              <p className="text-muted-foreground text-xs">Est. Outdoor Space</p>
                              <p className="font-medium text-foreground">~{estimatedOutdoorSpace.toLocaleString()} sq ft</p>
                            </div>
                          </div>

                          {stories > 1 && (
                            <p className="text-xs text-muted-foreground mt-2">
                              <span className="font-medium">Note:</span> Building footprint estimated from {stories}-story structure ({buildingSqFt.toLocaleString()} ÷ {stories} = ~{buildingFootprint.toLocaleString()} sq ft).
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
                <div className="kyp-src">Field values use available Cook County property/assessor records or manually entered listing data. Missing building area, land area, and stories are not inferred; stories default to one for the footprint estimate. Capacity at 75 and 90 sq ft per child is an app planning model, not a licensing or occupancy determination.</div>
              </div>
          </div>
          )}

          {/* Childcare Capacity & Quality Section */}
          {hasSchoolCcap && (
          <div id="print-section-childcare-capacity">
            <KypSubhead subsection={projectUseSubsections.ccap}><span className="lbl">CCAP participation</span></KypSubhead>
              <div className="space-y-4">
                {(() => {
                  const capData = areaViewMode === 'zip' ? childcareCapacityZipData : childcareCapacityData;
                  if (!capData) return (
                    <>
                      <p className="text-sm text-muted-foreground">No CCAP data available for this {areaViewMode === 'zip' ? 'ZIP code' : 'community area'}.</p>
                      <div className="kyp-src">Scope: ZIP {facts?.zipCode ?? "unavailable"} or {facts?.communityArea ?? "community area"}, per the selected area control. Expected source: Illinois DCFS ECE Service Data, FY2024; no data response was returned.</div>
                    </>
                  );

                  const localCount = capData.ccap_children_total;
                  const cityCount = capData.citywide_ccap_children;

                  return (
                    <div className="space-y-4">
                      {/* Main CCAP Percentage Display */}
                      <div className="rounded-lg p-6 border bg-secondary border-border">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm text-muted-foreground mb-1">Children ages 0–5 receiving CCAP</p>
                            <p className="text-4xl font-bold">{localCount == null ? "Undisclosed / unavailable" : localCount.toLocaleString()}</p>
                          </div>
                          {cityCount != null && (
                            <div className="text-right">
                              <p className="text-sm text-muted-foreground mb-1">Chicago total</p>
                              <p className="text-2xl font-semibold text-muted-foreground">{cityCount.toLocaleString()}</p>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="kyp-src">CCAP = Child Care Assistance Program. Scope: ZIP {facts?.zipCode ?? "unavailable"} or {facts?.communityArea ?? "community area"}, per the selected area control. Source: IECAM official CCAP workbook, FY {capData.ccapYear ?? "unavailable"}, October reference month, by provider location. Counts are not occupied licensed slots or annual unique children. Suppressed counts remain undisclosed; incomplete city totals are withheld. {capData.ccapRefreshWarning}</div>
                    </div>
                  );
                })()}
              </div>
          </div>
          )}

          {/* Google Maps leads for every non-daycare use: it drops closed stores sooner than city licenses do. */}
          {!isDaycare && selectedProjectType && (
            <div id="section-google-places-inline">
              <KypSubhead subsection={projectUseSubsections.google}>
                <span className="lbl">Nearby {selectedProjectType} · Google Maps</span>
              </KypSubhead>
              <ProjectUseGoogleMaps
                data={googlePlacesData}
                isLoading={isLoadingGooglePlaces}
                isError={isGooglePlacesError}
                confirmed={!!googlePlacesSearchTerm}
                searchTerm={googlePlacesSearchTerm || undefined}
                projectUse={selectedProjectType || run?.lastProjectType || undefined}
                onRetry={() => refetchGooglePlaces()}
              />
            </div>
          )}

          {/* Grocery Access Section - Only shown when Grocery is selected */}
          {isGrocery && (
            <div id="print-section-grocery">
              <KypSubhead subsection={projectUseSubsections.grocery}><span className="lbl">Food Access</span></KypSubhead>
                <div>
                  <FoodAccessPanel data={areaViewMode === "zip" ? groceryData : communityGroceryData} loading={areaViewMode === "zip" ? isLoadingGrocery : isLoadingCommunityGrocery} error={areaViewMode === "zip" ? isGroceryError : isCommunityGroceryError} onRetry={areaViewMode === "zip" ? () => refetchGrocery() : () => refetchCommunityGrocery()} scope={areaViewMode} areaLabel={areaViewMode === "zip" ? facts?.zipCode ?? "unavailable" : facts?.communityArea ?? "unavailable"} />
                </div>
            </div>
          )}

          {isGrocery && (
            <div id="print-section-grocery-licenses">
              <KypSubhead subsection={projectUseSubsections.groceryLicenses}><span className="lbl">Licensed Grocery Stores</span></KypSubhead>
              <div>
                <GroceryLicenseList
                  data={areaViewMode === "zip" ? groceryData : communityGroceryData}
                  loading={areaViewMode === "zip" ? isLoadingGrocery : isLoadingCommunityGrocery}
                  error={areaViewMode === "zip" ? isGroceryError : isCommunityGroceryError}
                  onRetry={areaViewMode === "zip" ? () => refetchGrocery() : () => refetchCommunityGrocery()}
                  scope={areaViewMode}
                  areaLabel={areaViewMode === "zip" ? facts?.zipCode ?? "unavailable" : facts?.communityArea ?? "unavailable"}
                  coordinatesAvailable={facts?.lat != null && facts?.lon != null}
                />
              </div>
            </div>
          )}

          {/* Vehicle Ownership Section - Only shown for auto service project uses */}
          {hasAutoOwnershipPanel && (
            <div id="print-section-vehicle-ownership">
              <KypSubhead subsection={projectUseSubsections.vehicle}><span className="lbl">Vehicle ownership</span></KypSubhead>
              <div><VehicleOwnershipPanel data={vehicleData} loading={isLoadingVehicle} error={isVehicleError} onRetry={() => refetchVehicle()} areaLabel={facts?.communityArea ?? "unavailable"} /></div>
            </div>
          )}
          {/* Senior Population Section - Shown only for senior care project uses */}
          {isSeniorCare && (
            <div id="print-section-seniors">
              <KypSubhead subsection={projectUseSubsections.seniors}><span className="lbl">Senior population</span></KypSubhead>
              <div>
                <SeniorPopulationPanel
                  data={areaViewMode === "zip" ? seniorsZipData : seniorsData}
                  loading={areaViewMode === "zip" ? isLoadingSeniorsZip : isLoadingSeniors}
                  error={areaViewMode === "zip" ? isSeniorsZipError : isSeniorsError}
                  onRetry={areaViewMode === "zip" ? () => refetchSeniorsZip() : () => refetchSeniors()}
                  scope={areaViewMode}
                  areaLabel={areaViewMode === "zip" ? facts?.zipCode ?? "unavailable" : facts?.communityArea ?? "unavailable"}
                />
              </div>
            </div>
          )}
          {/* Existing Gas Stations Section - Only shown when Gas Station is selected - FIRST */}
          {isGasStation && (
            <div id="print-section-nearby-business">
              <KypSubhead subsection={projectUseSubsections.gasStations}><span className="lbl">Licensed Filling Stations</span></KypSubhead>
                <div>
                  {isLoadingGasStations ? (
                    <div className="space-y-3">
                      <Skeleton className="h-6 w-2/3" />
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-3/4" />
                    </div>
                  ) : gasStationsData && gasStationsData.stations.length > 0 ? (
                    <div className="space-y-4">
                      <ProjectUseCountBlocks counts={[
                        { value: gasStationsData.within1Mile ?? gasStationsData.stations.filter(s => s.distanceMiles != null && s.distanceMiles <= 1).length, label: "Within 1 mile" },
                        { value: gasStationsData.within2Miles ?? gasStationsData.stations.filter(s => s.distanceMiles != null && s.distanceMiles <= 2).length, label: "Within 2 miles" },
                        { value: gasStationsData.within3Miles ?? gasStationsData.totalFound, label: "Within 3 miles" },
                      ]} />
                      <LicensedBusinessList projectUse={selectedProjectType || run?.lastProjectType || undefined} listKey={`gas-${facts?.lat}-${facts?.lon}`} rows={gasStationsData.stations.filter(station => station.distanceMiles == null || station.distanceMiles <= 3).map(station => ({
                        name: station.name, address: `${station.address}${station.neighborhood ? `, ${station.neighborhood}` : ""}`,
                        distance: station.distanceMiles ?? null,
                      }))} />
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No filling stations found within 3 miles of this location.
                    </p>
                  )}
                  <div className="kyp-src">Scope: returned filling-station records within 3 miles plus any records with unknown distance; only known distances contribute to the radius counts. Source: Chicago Business Licenses, Filling Station permits. Names open Google Maps search results.</div>
                </div>
            </div>
          )}

          {hasEVRegistrationPanel && (
            <div id="print-section-ev-registrations">
              <KypSubhead subsection={projectUseSubsections.evRegistrations}><span className="lbl">EV registration trends</span></KypSubhead>
              <div><EVRegistrationTrends data={evRegistrationsData} loading={isLoadingEvRegistrations} error={isEvRegistrationsError} onRetry={() => refetchEvRegistrations()} zipCode={facts?.zipCode ?? "unavailable"} /></div>
            </div>
          )}
          {isGasStation && (
            <div id="print-section-nearby-business-ev">
              <KypSubhead subsection={projectUseSubsections.evStations}><span className="lbl">EV Charging</span>{!isLoadingEvStations && !isEvStationsError && evStationsData && <span className="ct">{getEVChargingSiteCount(evStationsData.stations)} sites within 3 miles</span>}</KypSubhead>
              <div><EVChargingTable stations={evStationsData?.stations} loading={isLoadingEvStations} error={isEvStationsError} onRetry={() => refetchEvStations()} /></div>
            </div>
          )}
          {/* Nearby Hotels Section - Only shown when Hotel is selected */}
          {isHotel && (
            <div id="print-section-nearby-business-hotels">
              <KypSubhead subsection={projectUseSubsections.hotels}><span className="lbl">Nearby hotels</span></KypSubhead>
                <div>
                  {isLoadingHotels ? (
                    <div className="space-y-3">
                      <Skeleton className="h-6 w-2/3" />
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-3/4" />
                    </div>
                  ) : isHotelsError ? (
                    <div className="kyp-status-empty" role="alert">Hotel license records could not be loaded.<div className="kyp-btnrow"><button type="button" className="kyp-btn ghost" onClick={() => refetchHotels()}>Retry</button></div></div>
                  ) : hotelsData ? (
                    <div className="space-y-4">
                      {/* Traditional Hotels/Motels */}
                      <div>
                        <p className="text-sm font-medium text-foreground mb-2">Hotels & Motels</p>
                        <ProjectUseCountBlocks counts={[
                          { value: hotelsData.within1Mile ?? hotelsData.locations.filter(l => l.distanceMiles != null && l.distanceMiles <= 1).length, label: "Within 1 mile" },
                          { value: hotelsData.within2Miles ?? hotelsData.locations.filter(l => l.distanceMiles != null && l.distanceMiles <= 2).length, label: "Within 2 miles" },
                          { value: hotelsData.within3Miles ?? hotelsData.totalFound, label: "Within 3 miles" },
                        ]} />
                      </div>

                      {hotelsData.locations.length > 0 && <LicensedBusinessList projectUse={selectedProjectType || run?.lastProjectType || undefined} listKey={`hotels-${facts?.lat}-${facts?.lon}`} rows={hotelsData.locations.filter(l => l.distanceMiles == null || l.distanceMiles <= 3).map(loc => ({
                        name: loc.name, address: `${loc.address}${loc.neighborhood ? `, ${loc.neighborhood}` : ""}`, distance: loc.distanceMiles ?? null,
                      }))} />}
                      {!hotelsData.locations.length && <div className="kyp-status-empty" role="status">No hotel license rows were returned.</div>}
                      {/* Rental totals have no corresponding listing rows. */}
                      {hotelsData.shortTermRentals && (
                        <HotelShortTermRentalGroup counts={hotelsData.shortTermRentals} />
                      )}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No hotels found within 3 miles of this location.
                    </p>
                  )}
                  <div className="kyp-src">Scope: hotel license matches within 3 miles plus records with unknown distance; unknown distances are excluded from radius counts. Source radius totals are retained even when the detail list is capped. Source: Chicago Business Licenses, Hotel permits. Airbnb, vacation rentals and shared housing are excluded from the hotel-permit list and counted separately. Short-term rental figures count matched listing records, with categories inferred heuristically from name patterns; they are not Airbnb units. Rental source details are not identified in this response. Names open Google Maps search results.</div>
                </div>
            </div>
          )}

          {(isRestaurant || isCoffeeShop) && (
            <div id={isRestaurant ? "print-section-nearby-business-restaurants" : "print-section-nearby-business-coffee"}>
              <KypSubhead subsection={isRestaurant ? projectUseSubsections.restaurants : projectUseSubsections.coffee}>
                <span className="lbl">{isRestaurant ? "Nearby restaurants" : "Nearby coffee shops"}</span>
              </KypSubhead>
              <div>
                <LicensedBusinessPanel
                  data={isRestaurant ? restaurantsData : coffeeShopsData}
                  loading={isRestaurant ? isLoadingRestaurants : isLoadingCoffeeShops}
                  error={isRestaurant ? isRestaurantsError : isCoffeeShopsError}
                  onRetry={isRestaurant ? () => refetchRestaurants() : () => refetchCoffeeShops()}
                  category={isRestaurant ? "Restaurant" : "Coffee and cafe"}
                  source={isRestaurant ? "Chicago Business Licenses, Retail Food Establishment and Limited Business License records, filtered for restaurants" : "Chicago Business Licenses, food-establishment records filtered for coffee/cafe names"}
                  listKey={`${isRestaurant ? "restaurants" : "coffee"}-${facts?.lat}-${facts?.lon}`}
                />
              </div>
            </div>
          )}
          {/* Nearby Bars/Taverns Section - Only shown when Bar/Tavern is selected */}
          {isBar && (
            <div id="print-section-nearby-business-bars">
              <KypSubhead subsection={projectUseSubsections.bars}><span className="lbl">Nearby bars</span></KypSubhead>
                <div>
                  {isLoadingBars ? (
                    <div className="space-y-3">
                      <Skeleton className="h-6 w-2/3" />
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-3/4" />
                    </div>
                  ) : barsData && barsData.locations.length > 0 ? (
                    <div className="space-y-4">
                      <ProjectUseCountBlocks counts={[
                        { value: barsData.locations.filter(l => l.distanceMiles != null && l.distanceMiles <= 1).length, label: "Within 1 mile" },
                        { value: barsData.locations.filter(l => l.distanceMiles != null && l.distanceMiles <= 2).length, label: "Within 2 miles" },
                        { value: barsData.locations.filter(l => l.distanceMiles != null && l.distanceMiles <= 3).length, label: "Within 3 miles" },
                      ]} />
                      <LicensedBusinessList projectUse={selectedProjectType || run?.lastProjectType || undefined} listKey={`bars-${facts?.lat}-${facts?.lon}`} rows={barsData.locations.filter(l => l.distanceMiles == null || l.distanceMiles <= 3).map(loc => ({
                        name: loc.name, address: `${loc.address}${loc.neighborhood ? `, ${loc.neighborhood}` : ""}`,
                        distance: loc.distanceMiles ?? null,
                      }))} />
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No bars/taverns found within 3 miles of this location.
                    </p>
                  )}
                  <div className="kyp-src">Scope: tavern license rows within 3 miles plus records with unknown distance; unknown distances are excluded from radius counts. Source: Chicago Business Licenses, Tavern permits. Names open Google Maps search results.</div>
                </div>
            </div>
          )}

          {/* Cannabis Dispensary Section */}
          {isCannabis && (
            <div id="print-section-cannabis">
              <KypSubhead subsection={projectUseSubsections.cannabis}><span className="lbl">Licensed dispensaries</span></KypSubhead>
                <div>
                  {isLoadingCannabis ? (
                    <div className="space-y-3">
                      <Skeleton className="h-6 w-2/3" />
                      <Skeleton className="h-20 w-full" />
                    </div>
                  ) : cannabisData && cannabisData.locations.length > 0 ? (
                    <div className="space-y-4">
                      <ProjectUseCountBlocks counts={[{ value: cannabisData.locations.length, label: `In ZIP ${facts?.zipCode ?? "—"}` }]} />
                      <LicensedBusinessList projectUse={selectedProjectType || run?.lastProjectType || undefined} listKey={`cannabis-${facts?.zipCode ?? ""}`} rows={cannabisData.locations.map(loc => ({
                        name: loc.name, address: loc.address, distance: null,
                      }))} />
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No cannabis dispensaries found in this ZIP code.
                    </p>
                  )}
                  <div className="kyp-src">Scope: licensed dispensary records in ZIP {facts?.zipCode ?? "unavailable"}; this is not a radius count. Source: Illinois IDFPR Licensed Dispensaries. Names open Google Maps search results.</div>
                </div>
            </div>
          )}


            </React.Fragment>
            )}
            </OpenStatusContext.Provider>
          </motion.div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {selectedProjectType
                ? "Project-specific analysis is not available for this selected use."
                : "Select a use to see project-specific analysis."}
            </p>
          )}
          </AccordionSection>

          {/* Location Based Incentives - Collapsible Section */}
          <AccordionSection {...accProps("incentives")}>
          <motion.div
            id="print-section-location-incentives"
            className="incwrap"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.15 }}
          >
                  <div className="pt-0 flex flex-col gap-2">

                    {/* One hierarchy: availability (likely → confirm → not applicable) then incentive type.
                        CSS order = stateBase(1000/2000/3000) + type*100 + idx; headers/labels slot in between. */}
                    {/* Glance tiles — compact one-line rows: marker → number → label.
                        Counts are computed from the same map that renders the cards, so they can never drift */}
                    {<div className="kyp-blocks" style={{ order: -1 }}>
                        <div className="kyp-block grn"><div className="bv">{incMeta.counts.likely}</div>
                          <div><div className="bl">Likely relevant</div><div className="bd">of {incMeta.counts.likely + incMeta.counts.confirm + incMeta.counts.na} checked</div></div></div>
                        <div className="kyp-block orange"><div className="bv">{incMeta.counts.confirm}</div><span className="chip">Verify to claim</span>
                          <div><div className="bl">Needs confirmation</div><div className="bd">may qualify</div></div></div>
                        <div className="kyp-block slate"><div className="bv">{incMeta.counts.na}</div><span className="chip">No fit</span>
                          <div><div className="bl">Not applicable</div><div className="bd">parcel / project data</div></div></div>
                      </div>}

                    {/* Availability group headers — each folds its group of cards */}
                    {incMeta.counts.likely > 0 && (
                      <button type="button" id="inc-group-relevant" className={`kyp-group on${likelyIncOpen ? ' openg' : ''}`} style={{ order: 999 }}
                        onClick={() => setLikelyIncOpen(o => !o)} aria-expanded={likelyIncOpen} data-testid="button-toggle-likely-incentives">
                        {<>
                          <span className="kyp-gcount">{incMeta.counts.likely}</span>
                          <span className="kyp-glabel">Likely relevant</span>
                          <span className="kyp-grule" />
                          <svg className="chev" viewBox="0 0 24 24" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: 8, width: 14, height: 14, stroke: "var(--kyp-muted)", fill: "none" }}><path d="m6 9 6 6 6-6" /></svg>
                        </>}
                      </button>
                    )}
                    {incMeta.counts.confirm > 0 && (
                      <button type="button" className={`kyp-group warn${confirmIncOpen ? ' openg' : ''}`} style={{ order: 1999 }}
                        onClick={() => setConfirmIncOpen(o => !o)} aria-expanded={confirmIncOpen} data-testid="button-toggle-confirm-incentives">
                        {<>
                          <span className="kyp-gcount">{incMeta.counts.confirm}</span>
                          <span className="kyp-glabel">Needs confirmation</span>
                          <span className="kyp-grule" />
                          <svg className="chev" viewBox="0 0 24 24" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: 8, width: 14, height: 14, stroke: "var(--kyp-muted)", fill: "none" }}><path d="m6 9 6 6 6-6" /></svg>
                        </>}
                      </button>
                    )}
                    {incMeta.counts.na > 0 && (
                      <button type="button" className={`kyp-group off${naIncOpen ? ' openg' : ''}`} style={{ order: 2999 }}
                        onClick={() => setNaIncOpen(o => !o)} aria-expanded={naIncOpen} data-testid="button-toggle-na-incentives">
                        {<>
                          <span className="kyp-gcount">{incMeta.counts.na}</span>
                          <span className="kyp-glabel">Not applicable</span>
                          <span className="kyp-grule" />
                          <svg className="chev" viewBox="0 0 24 24" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: 8, width: 14, height: 14, stroke: "var(--kyp-muted)", fill: "none" }}><path d="m6 9 6 6 6-6" /></svg>
                        </>}
                      </button>
                    )}

                    {/* Type sub-labels: only within the Not Applicable group — eligible groups list flat by eligibility (each card keeps its type pill) */}
                    {naIncOpen && (
                      <span className="contents">
                        {incMeta.typeHas(3, 1) && <IncentiveTypeLabel order={3100} variant={"hybrid"}>Property Tax</IncentiveTypeLabel>}
                        {incMeta.typeHas(3, 2) && <IncentiveTypeLabel order={3200} variant={"hybrid"}>Financing &amp; Investor Credits</IncentiveTypeLabel>}
                        {incMeta.typeHas(3, 3) && <IncentiveTypeLabel order={3300} variant={"hybrid"}>Grants &amp; Direct Funding</IncentiveTypeLabel>}
                        {incMeta.typeHas(3, 4) && <IncentiveTypeLabel order={3400} variant={"hybrid"}>Zoning &amp; Development Rights</IncentiveTypeLabel>}
                        {incMeta.typeHas(3, 5) && <IncentiveTypeLabel order={3500} variant={"hybrid"}>Context / Clean Energy</IncentiveTypeLabel>}
                      </span>
                    )}

                    {/* TIF District card (moved out of the old takeaway list) */}
                    <IncentiveCard applicabilityNote={incMeta.purposeNote('tif')} variant={"hybrid"} id="print-section-tif" className={incMeta.hiddenCls('tif', naIncOpen)} style={{ order: incMeta.order('tif') }}
                        state={incMeta.state('tif') === 0 ? "good" : incMeta.state('tif') === 1 ? "caution" : "na"}
                        name="TIF District (Tax Increment Financing)" type="Zoning" pill_label={incMeta.badge('tif')}
                        verdict={tifDistrictName ? <>This parcel is inside the <em>{tifDistrictName}</em> TIF district.</> : facts?.tifName === "Couldn't check" ? "The City's TIF map did not respond, so this could not be checked." : 'This parcel is not inside a TIF district.'}
                        verdict_sub={tifDistrictName ? 'TIF districts fund local improvement programs (like SBIF) and can support redevelopment agreements negotiated with the City.' : 'TIF-funded programs (like SBIF) are unavailable here.'}
                        note={{ icon: 'clock', text: facts?.officialAreas?.tif.expires ? `This district is set to expire on ${new Date(facts.officialAreas.tif.expires).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' })}. Funding also needs a program application or a negotiated agreement.` : 'TIF status is a geographic fact — specific funding requires a program application or a negotiated agreement.' }}
                        links={[{ label: 'Chicago TIF districts', href: 'https://www.chicago.gov/city/en/depts/dcd/provdrs/tif.html' }]}
                        source={officialSource(facts?.officialAreas?.tif)} />

                    {/* Opportunity Zone card (moved out of the old takeaway list) */}
                    <IncentiveCard applicabilityNote={incMeta.purposeNote('opportunity-zone')} variant={"hybrid"} id="print-section-opportunity-zone" className={incMeta.hiddenCls('opportunity-zone', naIncOpen)} style={{ order: incMeta.order('opportunity-zone') }}
                        state={incMeta.state('opportunity-zone') === 0 ? "good" : incMeta.state('opportunity-zone') === 1 ? "caution" : "na"}
                        name="Federal Opportunity Zone" type="Tax Credit" pill_label={incMeta.badge('opportunity-zone')}
                        verdict={facts?.opportunityZone ? 'This parcel is inside a federal Opportunity Zone.' : facts?.opportunityZone == null ? 'The official maps did not respond, so this could not be checked.' : 'This parcel is not inside a federal Opportunity Zone.'}
                        verdict_sub={facts?.opportunityZone ? <>
                          {facts.officialAreas?.oz1.status === 'yes' && <>First-round zone. {facts.officialAreas.oz1.detail} </>}
                          {facts.officialAreas?.oz2.status === 'yes' && <>Second-round zone. {facts.officialAreas.oz2.detail} </>}
                          The tax benefit goes to investors who invest through a Qualified Opportunity Fund.
                        </> : undefined}
                        note={{ icon: 'clock', text: 'Benefits accrue to investors via Qualified Opportunity Funds — consult a tax advisor for structuring.' }}
                        links={[{ label: 'Opportunity Zones (IRS)', href: 'https://www.irs.gov/credits-deductions/businesses/opportunity-zones' }]}
                        source={officialSource(facts?.officialAreas?.oz1)} />

                    {/* Footer disclaimer */}
                    <p className="text-[11px] text-muted-foreground leading-relaxed border-t pt-3 mt-2" style={{ order: 9999 }}>
                      Informational only — not legal, tax, or financial advice. A geographic or zoning match means the parcel may be inside a program's footprint, which is necessary but usually not sufficient for eligibility. Confirm each program with the administering agency before taking action.
                    </p>
                    {/* TOD Status - order based on eligibility */}
                    {isLoadingTOD ? (
                      <div id="print-section-tod" className={incMeta.hiddenCls('tod', naIncOpen)} style={{ order: incMeta.order('tod') }}><Skeleton className="h-16 w-full rounded-lg" /></div>
                    ) : todData ? (
                      <IncentiveCard applicabilityNote={incMeta.purposeNote('tod')} variant={"hybrid"} id="print-section-tod" className={incMeta.hiddenCls('tod', naIncOpen)} style={{ order: incMeta.order('tod') }}
                        state={incMeta.state('tod') === 0 ? "good" : incMeta.state('tod') === 1 ? "caution" : "na"}
                        name="Transit-Served Location (TOD)" type="Zoning" pill_label={incMeta.badge('tod')}
                        verdict={<span data-testid="text-tod-status">{todData.unavailable ? "The City's zoning map did not respond, so this could not be checked" : todData.inTOD ? "The City's zoning map marks this as a transit-served location" : "The City's zoning map does not mark this as a transit-served location"}</span>}
                        verdict_sub={todData.inTOD ? [
                          todData.nearestStation && `Nearest ${todData.stationType} station: ${todData.nearestStation}${todData.distance != null ? ` (${todData.distance} mi)` : ''}`,
                          todData.busCorridors.length > 0 && `Bus corridor: ${todData.busCorridors.join(', ')}`,
                        ].filter(Boolean).join(' · ') : undefined}
                        keyfacts={todData.inTOD && todData.parkingRelief ? [
                          { label: 'Parking', value: <span style={{ fontSize: 16 }}>{todData.parkingRelief.startsWith('No') ? 'No minimum' : 'Up to 50% less'}</span>, detail: todData.parkingRelief },
                        ] : undefined}
                        columns={[
                          { head: 'What counts', items: [
                            'Within half a mile of a CTA or Metra station',
                            'Within a quarter mile of a bus corridor the City lists',
                          ] },
                          { head: 'Extra units or height', items: [
                            'Not automatic. This applies only in some business and commercial districts.',
                            'It needs a zoning change, a planned development or on-site affordable units.',
                            'We do not add bonus units to the unit counts in this report.',
                          ] },
                        ]}
                        note={{ icon: 'clock', text: 'Parking rules come from City ordinance O2025-0015577, in effect since September 25, 2025. Confirm with the Zoning Department before you design around them.' }}
                        links={[
                          { label: 'City zoning map', href: 'https://gisapps.cityofchicago.org/zoning/' },
                          { label: 'City transit-oriented development', href: 'https://www.chicago.gov/city/en/sites/equitable-transit-oriented-development/home.html' },
                        ]}
                        source={`${todData.source}, checked ${new Date(todData.lastChecked).toLocaleDateString()}`} />
                    ) : null}

                    {/* SBIF Eligibility */}
                    {/* SBIF - order based on eligibility */}
                    {isLoadingSbif ? (
                      <div id="print-section-sbif" className={incMeta.hiddenCls('sbif', naIncOpen)} style={{ order: incMeta.order('sbif') }}><Skeleton className="h-16 w-full rounded-lg" /></div>
                    ) : sbifData ? (
                      <IncentiveCard applicabilityNote={incMeta.purposeNote('sbif')} variant={"hybrid"} id="print-section-sbif" className={incMeta.hiddenCls('sbif', naIncOpen)} style={{ order: incMeta.order('sbif') }}
                        state={incMeta.state('sbif') === 0 ? "good" : incMeta.state('sbif') === 1 ? "caution" : "na"}
                        name="SBIF — Small Business Improvement Fund" type="Grant" pill_label={incMeta.badge('sbif')}
                        verdict={sbifIneligibleUse ? <>Business type not eligible for SBIF</>
                          : (incMeta.badge('sbif') === 'Select Project Use' ? <>Select a project use to verify SBIF eligibility</> : sbifData.sbif.statusLabel)}
                        verdict_sub={incMeta.badge('sbif') === 'Select Project Use' ? <>
                          {sbifData.tif.districtName ? <>The property is in the <em>{sbifData.tif.districtName}</em> TIF{sbifData.sbif.authorized ? ', which is SBIF-authorized' : ''}. </> : null}
                          SBIF excludes certain business types (national chains, liquor stores, gas stations, hotels, banks, and others) — choose a project use in Project Context above and we'll check it for you.
                        </> : sbifIneligibleUse ? <>
                          The selected project use (<em>{selectedProjectType}</em>) is on the SBIF ineligible-use list (national chains, liquor stores, gas stations, hotels/motels, places of worship, currency exchanges, pawn shops, banks, storage warehouses, K-12 schools, start-up bars/taverns, and similar uses).
                          {sbifData.tif.districtName ? <> The property itself is in the <em>{sbifData.tif.districtName}</em> TIF{sbifData.sbif.authorized ? ', which is SBIF-authorized' : ''} — a different business use here could qualify.</> : null}
                        </> : <>
                          {sbifData.tif.districtName ? <>TIF District: <em>{sbifData.tif.districtName}</em>. </> : null}
                          {sbifData.sbif.notes || null}
                        </>}
                        columns={[
                          { head: 'Who can apply', items: [
                            'Commercial businesses with up to $9M gross annual sales',
                            'Property owners with up to $9M net worth',
                            'Industrial businesses with up to 200 employees',
                          ] },
                          { head: 'Eligible improvements', items: [
                            'Building renovations (windows, doors, roofing)',
                            'HVAC, electrical, plumbing upgrades',
                            'Interior remodeling and ADA improvements',
                          ] },
                        ]}
                        note={{ icon: 'x', text: 'National chains, franchises, and certain business types are not eligible.' }}
                        links={[
                          { label: 'Full Eligibility Details', href: 'https://www.chicago.gov/city/en/sites/small-business-improvement-fund/home/eligibility.html' },
                          ...(sbifData.sbif.verificationUrl ? [{ label: 'SomerCor Rollout Calendar', href: sbifData.sbif.verificationUrl }] : []),
                        ]}
                        source={sbifData.lastUpdated ? `Chicago DPD · SomerCor · Updated ${new Date(sbifData.lastUpdated).toLocaleDateString()}` : 'Chicago DPD · SomerCor'} />
                    ) : (
                      <p className={`text-sm text-muted-foreground ${incMeta.hiddenCls('sbif', naIncOpen)}`} style={{ order: incMeta.order('sbif') }}>
                        Unable to check SBIF eligibility for this location.
                      </p>
                    )}

                    {/* NMTC Eligibility */}
                    {/* NMTC - order based on eligibility */}
                    {isLoadingNmtc ? (
                      <div id="print-section-nmtc" className={incMeta.hiddenCls('nmtc', naIncOpen)} style={{ order: incMeta.order('nmtc') }}><Skeleton className="h-16 w-full rounded-lg" /></div>
                    ) : nmtcData ? (
                      <IncentiveCard applicabilityNote={incMeta.purposeNote('nmtc')} variant={"hybrid"} id="print-section-nmtc" className={incMeta.hiddenCls('nmtc', naIncOpen)} style={{ order: incMeta.order('nmtc') }}
                        state={incMeta.state('nmtc') === 0 ? "good" : incMeta.state('nmtc') === 1 ? "caution" : "na"}
                        name="New Markets Tax Credit (NMTC)" type="Financing" pill_label={incMeta.badge('nmtc')}
                        verdict={<>
                          {nmtcData.statusLabel}
                          {nmtcData.eligible && nmtcData.distressLabel && <> — <em>{nmtcData.distressLabel}</em></>}
                        </>}
                        verdict_sub={nmtcData.status === 'unknown'
                          ? 'The official source could not be verified. This is not a finding of ineligibility; confirm using the CDFI Fund map.'
                          : nmtcData.status === 'qualified'
                          ? 'Tract qualification is confirmed, not project approval. A certified CDE must evaluate the proposed business, financing, and community benefits.'
                          : 'The official dataset does not designate this tract as a qualifying low-income community. A CDE can advise on any other statutory eligibility pathway.'}
                        keyfacts={nmtcData.status !== 'unknown' && nmtcData.distressDetails ? [
                          ...(nmtcData.distressDetails.povertyRate !== null ? [{
                            label: 'Poverty Rate', value: `${nmtcData.distressDetails.povertyRate}%`,
                            detail: nmtcData.distressDetails.povertyRateQualified ? 'qualifies' : undefined,
                          }] : []),
                          ...(nmtcData.distressDetails.pctMedianFamilyIncome !== null ? [{
                            label: 'of Area Median Income', value: `${nmtcData.distressDetails.pctMedianFamilyIncome}%`,
                            detail: nmtcData.distressDetails.medianIncomeQualified ? 'qualifies' : undefined,
                          }] : []),
                          ...(nmtcData.distressDetails.unemploymentRate !== null ? [{
                            label: 'Unemployment', value: `${nmtcData.distressDetails.unemploymentRate}%`,
                            detail: nmtcData.distressDetails.ratioQualified && nmtcData.distressDetails.unemploymentRateRatio !== null
                              ? `${nmtcData.distressDetails.unemploymentRateRatio.toFixed(1)}x national rate — distress criterion`
                              : undefined,
                          }] : []),
                          ...(nmtcData.distressDetails.censusTractFips ? [{
                            label: 'Census Tract FIPS', value: <span style={{ fontSize: 14 }}>{nmtcData.distressDetails.censusTractFips}</span>,
                          }] : []),
                          ...(nmtcData.distressDetails.povertyPopulation !== null ? [{
                            label: 'Population Assessed for Poverty', value: nmtcData.distressDetails.povertyPopulation.toLocaleString(),
                          }] : []),
                          {
                            label: nmtcData.distressDetails.highMigration ? 'Metro — High Migration' : 'Metro Designation',
                            value: <span style={{ fontSize: 14 }}>{nmtcData.distressDetails.metroDesignation || 'N/A'}</span>,
                          },
                        ] : undefined}
                        columns={[
                          { head: 'Who can apply', items: [
                            'Community Development Entities (CDEs)',
                            'Real estate developers and businesses',
                            'Non-profit organizations serving low-income areas',
                          ] },
                          { head: 'Eligibility', items: [
                            'Project located in qualifying low-income census tract',
                            'Investment size and financing terms depend on the CDE',
                            'Project must create jobs or provide services in community',
                            'Must work with certified CDE to access credits',
                          ] },
                        ]}
                        note={{ icon: 'clock', text: 'NMTC provides 39% tax credit over 7 years on qualified equity investments.' }}
                        links={[
                          { label: 'NMTC Program Details', href: 'https://www.cdfifund.gov/programs-training/programs/new-markets-tax-credit' },
                          ...(nmtcData.verificationUrl ? [{ label: 'Verify on CIMS Map', href: nmtcData.verificationUrl }] : []),
                          ...(nmtcData.sourceDataUrl ? [{ label: 'Official Qualification Data', href: nmtcData.sourceDataUrl }] : []),
                        ]}
                        source={nmtcData.source}>
                        {nmtcData.eligible && facts?.zoning?.startsWith('R') && isCommercialProjectType && (
                          <div className="inc-v" style={{ marginTop: 12, background: 'var(--cautionSoft)', boxShadow: 'inset 3px 0 0 var(--caution)' }}>
                            <div className="vt">Maybe — Commercial Project in Residential Zone</div>
                            <div className="vs">
                              This property is in an NMTC-qualified census tract. Your selected use (<strong>{selectedProjectType}</strong>) needs separate project review by a certified CDE.
                              Current zoning is <strong>{facts.zoning}</strong>; verify whether the proposed use is permitted or needs zoning relief. Residential zoning does not change the tract's NMTC qualification.
                            </div>
                          </div>
                        )}
                        {nmtcData.eligible && facts?.zoning?.startsWith('R') && !isCommercialProjectType && (
                          <div className="inc-v" style={{ marginTop: 12, background: 'var(--cautionSoft)', boxShadow: 'inset 3px 0 0 var(--caution)' }}>
                            <div className="vt">Qualified Tract — Confirm Project Fit</div>
                            <div className="vs">
                              This property is zoned <strong>{facts.zoning}</strong> (Residential), but its tract qualification is independent of zoning.
                              Residential rental property is generally excluded from NMTC-qualified businesses; mixed-use and other proposals require CDE review.
                              Confirm the actual project use and any zoning approvals separately.
                            </div>
                          </div>
                        )}
                      </IncentiveCard>
                    ) : (
                      <p className={`text-sm text-muted-foreground ${incMeta.hiddenCls('nmtc', naIncOpen)}`} style={{ order: incMeta.order('nmtc') }}>
                        Unable to check NMTC eligibility for this location.
                      </p>
                    )}

                    {/* MMRP (Micro-Market Recovery Program) Sub-section */}
                    {/* MMRP - order based on eligibility */}
                    {isLoadingMmrp ? (
                      <div id="print-section-mmrp" className={incMeta.hiddenCls('mmrp', naIncOpen)} style={{ order: incMeta.order('mmrp') }}><Skeleton className="h-16 w-full rounded-lg" /></div>
                    ) : mmrpData ? (
                      <IncentiveCard applicabilityNote={incMeta.purposeNote('mmrp')} variant={"hybrid"} id="print-section-mmrp" className={incMeta.hiddenCls('mmrp', naIncOpen)} style={{ order: incMeta.order('mmrp') }}
                        state={incMeta.state('mmrp') === 3 ? "na" : "caution"}
                        name="Micro-Market Recovery Program (MMRP)" type="Grant" pill_label={incMeta.badge('mmrp')}
                        verdict={<span data-testid="text-mmrp-status">{mmrpData.inMmrpZone
                          ? <>Within MMRP Zone: <em>{mmrpData.zoneName}</em>{mmrpData.zoneType && <> ({mmrpData.zoneType})</>}</>
                          : 'Not in MMRP Zone'}</span>}
                        verdict_sub={MMRP_INTAKE_NOTICE}
                        columns={[
                          { head: 'Who can apply', items: [
                            'Property owners in designated MMRP micro-markets',
                            'Developers investing in targeted neighborhoods',
                            'Non-profit and for-profit organizations',
                          ] },
                          { head: 'Eligibility', items: [
                            'Property located within designated MMRP corridor',
                            'Project supports neighborhood stabilization goals',
                            'Must work with designated non-profit intermediaries',
                            'Commitment to improving property conditions',
                          ] },
                        ]}
                        note={{ icon: 'clock', text: 'MMRP strategically deploys public and private capital in well-defined micro-markets.' }}
                        links={[
                          ...(mmrpData.learnMoreUrl ? [{ label: 'MMRP Program Details', href: mmrpData.learnMoreUrl }] : []),
                          { label: 'NHS intake status', href: 'https://nhschicago.org/mmrp-purchase-assistance-grant/' },
                        ]}
                        source={mmrpData.source} />
                    ) : (
                      <p className={`text-sm text-muted-foreground ${incMeta.hiddenCls('mmrp', naIncOpen)}`} style={{ order: incMeta.order('mmrp') }}>
                        Unable to check MMRP eligibility for this location.
                      </p>
                    )}

                    {/* Enterprise Zone */}
                    {isLoadingLocationIncentives ? (
                      <div id="print-section-enterprise-zone" className={incMeta.hiddenCls('enterprise-zone', naIncOpen)} style={{ order: incMeta.order('enterprise-zone') }}><Skeleton className="h-16 w-full rounded-lg" /></div>
                    ) : locationIncentivesData ? (
                      <IncentiveCard applicabilityNote={incMeta.purposeNote('enterprise-zone')} variant={"hybrid"} id="print-section-enterprise-zone" className={incMeta.hiddenCls('enterprise-zone', naIncOpen)} style={{ order: incMeta.order('enterprise-zone') }}
                        state={incMeta.state('enterprise-zone') === 0 ? "good" : incMeta.state('enterprise-zone') === 1 ? "caution" : "na"}
                        name="Illinois Enterprise Zone" type="Property Tax" pill_label={incMeta.badge('enterprise-zone')}
                        verdict={<span data-testid="text-enterprise-zone-status">{locationIncentivesData.enterpriseZone.inZone
                          ? <>Within Enterprise Zone{locationIncentivesData.enterpriseZone.zoneName && <>: <em>{locationIncentivesData.enterpriseZone.zoneName}</em></>}</>
                          : 'Not in an Illinois Enterprise Zone'}</span>}
                        verdict_sub="Illinois Enterprise Zones offer a package of state and local tax incentives to businesses that locate or expand within designated areas, with the goal of stimulating investment and job creation."
                        columns={[
                          { head: 'Tax incentives available', items: [
                            'State sales tax exemption on building materials',
                            'Utility tax exemptions (gas, electric, telephone)',
                            'Corporate income tax investment credits',
                            'Property tax abatements (local, by ordinance)',
                            'Job creation / workforce training credits',
                          ] },
                          { head: 'Who can benefit', items: [
                            'Businesses locating or expanding in the zone',
                            'Developers constructing or rehabilitating buildings',
                            'Manufacturers and industrial users',
                            'Retailers and commercial operators',
                          ] },
                        ]}
                        links={[{ label: 'DCEO Enterprise Zone Program', href: 'https://dceo.illinois.gov/communityservices/economicdevelopment/enterprisezone.html' }]}
                        source="City of Chicago Open Data" />
                    ) : (
                      <p className={`text-sm text-muted-foreground ${incMeta.hiddenCls('enterprise-zone', naIncOpen)}`} style={{ order: incMeta.order('enterprise-zone') }}>
                        Unable to check Enterprise Zone eligibility for this location.
                      </p>
                    )}

                    {/* Neighborhood Opportunity Fund (NOF) */}
                    {facts?.communityArea ? (
                      <IncentiveCard applicabilityNote={incMeta.purposeNote('nof')} variant={"hybrid"} id="print-section-nof" className={incMeta.hiddenCls('nof', naIncOpen)} style={{ order: incMeta.order('nof') }}
                        state={incMeta.state('nof') === 0 ? "good" : incMeta.state('nof') === 1 ? "caution" : "na"}
                        name="Neighborhood Opportunity Fund (NOF)" type="Grant" pill_label={incMeta.badge('nof')}
                        verdict={<span data-testid="text-nof-status">{nofEligible
                          ? <><em>{facts.communityArea}</em> is a designated NOF community area</>
                          : <><em>{facts.communityArea}</em> is not a NOF designated community area</>}</span>}
                        verdict_sub={nofEligible
                          ? 'NOF grants are available on specific commercial corridors within this community area — not the entire neighborhood. Verify this address falls on an eligible corridor using the city\'s NOF map before pursuing an application.'
                          : 'NOF grants are targeted at historically underinvested neighborhoods on the South and West sides. This community area is not in the designated receiving area list.'}
                        keyfacts={nofEligible ? [
                          { label: 'Grant range', value: '$250K', detail: 'up to, per project (commercial use)' },
                          { label: 'Program type', value: <span style={{ fontSize: 16 }}>Forgivable Grant</span>, detail: 'funded by downtown density bonuses' },
                        ] : undefined}
                        columns={nofEligible ? [
                          { head: 'Who can apply', items: [
                            "For-profit and non-profit developers on Chicago's South and West sides",
                            'Property owners rehabilitating commercial or mixed-use buildings',
                            'Small businesses and entrepreneurs creating neighborhood-serving uses',
                            'Eligible uses: façade, interior rehab, new construction, tenant improvements',
                            'Must include ground-floor commercial space',
                          ] },
                          { head: 'Program conditions', items: [
                            'Project located in a designated NOF receiving area community',
                            'Project must be a revenue-generating commercial or mixed-use development',
                            'National chains, franchises, and residential-only projects are not eligible',
                            'Minimum project cost thresholds apply by grant tier',
                            'Competitive — DPD pre-application required before full application',
                          ] },
                        ] : [
                          { head: 'Who can apply', items: [
                            "For-profit and non-profit developers on Chicago's South and West sides",
                            'Property owners rehabilitating commercial or mixed-use buildings',
                            'Small businesses and entrepreneurs creating neighborhood-serving uses',
                          ] },
                          { head: 'Eligibility', items: [
                            'Project located in a designated NOF receiving area community',
                            'Project must be a revenue-generating commercial or mixed-use development',
                            'National chains, franchises, and residential-only projects are not eligible',
                            'Minimum project cost thresholds apply by grant tier',
                          ] },
                        ]}
                        note={{ icon: 'clock', text: 'NOF is funded by Affordable Requirements Ordinance (ARO) payments from downtown developments. Grant funds are disbursed on a reimbursement basis.' }}
                        links={[{ label: 'NOF Program Details', href: 'https://www.chicago.gov/city/en/depts/dcd/supp_info/neighborhood-opportunity-fund.html' }]}
                        source="City of Chicago DPD" />
                    ) : (
                      <p className={`text-sm text-muted-foreground ${incMeta.hiddenCls('nof', naIncOpen)}`} style={{ order: incMeta.order('nof') }}>Community area data unavailable for this property.</p>
                    )}

                    {/* Invest South/West */}
                    <IncentiveCard applicabilityNote={incMeta.purposeNote('invest-sw')} variant={"hybrid"} id="print-section-invest-sw" className={incMeta.hiddenCls('invest-sw', naIncOpen)} style={{ order: incMeta.order('invest-sw') }}
                      state={incMeta.state('invest-sw') === 0 ? "good" : incMeta.state('invest-sw') === 1 ? "caution" : "na"}
                      name="Invest South/West" type="Grant" pill_label={incMeta.badge('invest-sw')}
                      verdict="The City no longer runs a program under this name"
                      links={[
                        { label: 'Community Development Grant', href: 'https://www.chicago.gov/city/en/sites/community-development-grant/home.html' },
                        { label: 'Neighborhood Opportunity Fund', href: 'https://www.chicago.gov/city/en/sites/neighborhood-opportunity-fund/home.html' },
                      ]}
                      source="City of Chicago" />

                    {/* SBA HUBZone */}
                    {isCommercialProjectType && (
                    <IncentiveCard applicabilityNote={incMeta.purposeNote('hubzone')} variant={"hybrid"} id="print-section-hubzone" className={incMeta.hiddenCls('hubzone', naIncOpen)} style={{ order: incMeta.order('hubzone') }}
                      state={incMeta.state('hubzone') === 0 ? "good" : incMeta.state('hubzone') === 1 ? "caution" : "na"}
                      name="SBA HUBZone" type="Program" pill_label={incMeta.badge('hubzone')}
                      verdict={<span data-testid="text-hubzone-status">{isLoadingHubzone ? 'Checking HUBZone status…' : hubzoneData?.status === 'yes' ? 'This property is in an SBA HUBZone' : hubzoneData?.status === 'no' ? 'This property is not in an SBA HUBZone' : "The SBA map did not respond, so this could not be checked"}</span>}
                      verdict_sub={hubzoneData?.eligible ? [hubzoneData.zoneName, hubzoneData.detail].filter(Boolean).join('. ') || undefined : undefined}
                      keyfacts={hubzoneData?.eligible ? [
                        { label: 'Set-aside contracts', value: <span style={{ fontSize: 16 }}>Federal</span>, detail: 'contracts reserved for HUBZone-certified small businesses' },
                        { label: 'Sole-source awards', value: '$4.5M', detail: 'limit without competition; $7M for manufacturing' },
                        { label: 'Price preference', value: '10%', detail: 'against larger firms in open bidding' },
                      ] : undefined}
                      columns={[
                        { head: 'Who can apply', items: [
                          'Small businesses certified as HUBZone firms by the SBA',
                          'Business owners located in or hiring from HUBZone areas',
                          'Businesses seeking federal contracts in target categories',
                        ] },
                        { head: 'Eligibility', items: [
                          "The business's principal office is in a HUBZone",
                          'Business must qualify as a small business per SBA size standards',
                          '51%+ owned by U.S. citizens, community development corps, or tribal entities',
                          'At least 35% of employees must reside in a HUBZone',
                        ] },
                      ]}
                      note={{ icon: 'clock', text: 'A HUBZone address alone does not certify a business. The SBA certifies the business, which must recertify every three years.' }}
                      links={[
                        { label: 'SBA HUBZone Map', href: 'https://maps.certify.sba.gov/hubzone/map' },
                        { label: 'Federal HUBZone rules', href: 'https://www.law.cornell.edu/cfr/text/13/part-126' },
                        { label: 'HUBZone Program', href: 'https://www.sba.gov/federal-contracting/contracting-assistance-programs/hubzone-program' },
                      ]}
                      source={hubzoneData ? `${hubzoneData.source}, checked ${new Date(hubzoneData.lastChecked).toLocaleDateString()}` : 'SBA HUBZone map'} />
                    )}

                    {/* HUD Qualified Census Tract (QCT) */}
                    {!isCommercialProjectType && (
                    <IncentiveCard applicabilityNote={incMeta.purposeNote('qct')} variant={"hybrid"} id="print-section-qct" className={incMeta.hiddenCls('qct', naIncOpen)} style={{ order: incMeta.order('qct') }}
                      state={incMeta.state('qct') === 0 ? "good" : incMeta.state('qct') === 1 ? "caution" : "na"}
                      name="LIHTC Qualified Census Tract (QCT)" type="Tax Credit" pill_label={incMeta.badge('qct')}
                      verdict={<span data-testid="text-qct-status">{isLoadingQct ? 'Checking QCT status…' : qctData?.status === 'yes' ? 'This property is in a Qualified Census Tract' : qctData?.status === 'no' ? 'This property is not in a Qualified Census Tract' : "HUD's map did not respond, so this could not be checked"}</span>}
                      verdict_sub={qctData?.tractFips ? <>Tract FIPS: <span className="font-jbmono">{qctData.tractFips}</span>{qctData.detail ? ` · ${qctData.detail}` : ''}</> : qctData?.detail ?? undefined}
                      keyfacts={qctData?.eligible ? [
                        { label: 'LIHTC basis boost', value: '30%', detail: 'automatic — no allocation required' },
                        { label: 'CDFI lending', value: <span style={{ fontSize: 16 }}>Priority</span>, detail: 'CDFIs target QCT areas for affordable housing loans' },
                        { label: 'HOME program', value: <span style={{ fontSize: 16 }}>Preference</span>, detail: 'HUD HOME funds prioritize QCT locations' },
                        { label: 'NMTC stacking', value: <span style={{ fontSize: 16 }}>Likely</span>, detail: 'often overlaps with NMTC eligibility' },
                      ] : undefined}
                      columns={[
                        { head: 'Who can apply', items: [
                          'Affordable housing developers using LIHTC financing',
                          'Non-profit and for-profit housing developers',
                          'Community Development Financial Institutions (CDFIs)',
                        ] },
                        { head: 'Eligibility', items: [
                          'Project located in a HUD-designated Qualified Census Tract',
                          'Project must use Low-Income Housing Tax Credit (LIHTC) financing',
                          'Units must meet income and rent restrictions per LIHTC program rules',
                          '30% basis boost is automatic — no separate application needed',
                        ] },
                      ]}
                      note={{ icon: 'clock', text: 'The QCT basis boost increases the eligible basis for tax credit calculation by 30% without requiring a separate state agency allocation.' }}
                      links={[{ label: 'HUD QCT Dataset', href: 'https://www.huduser.gov/portal/datasets/qct.html' }]}
                      source={qctData?.source ?? 'HUD Qualified Census Tracts'} />
                    )}

                    {/* CHA Opportunity Area */}
                    {!isCommercialProjectType && (
                    <IncentiveCard variant={"hybrid"} id="print-section-cha-opportunity" className={incMeta.hiddenCls('cha-opportunity', naIncOpen)} style={{ order: incMeta.order('cha-opportunity') }}
                      state={incMeta.state('cha-opportunity') === 0 ? "good" : incMeta.state('cha-opportunity') === 1 ? "caution" : "na"}
                      name="CHA Opportunity Area" type="Program" pill_label={incMeta.badge('cha-opportunity')}
                      verdict={<span data-testid="text-cha-opportunity-status">{isLoadingChaOpportunity ? 'Checking CHA Opportunity Area status…' : chaOpportunityData?.isOpportunityArea ? 'This census tract is a CHA Opportunity Area' : 'This census tract is not a CHA Opportunity Area'}</span>}
                      verdict_sub={<>{chaOpportunityData?.povertyRate != null && <>
                        Tract poverty rate: <span className="font-jbmono font-bold">{chaOpportunityData.povertyRate.toFixed(1)}%</span>
                        {chaOpportunityData.isOpportunityArea ? ' (below 20% threshold)' : ' (at or above 20% threshold)'}
                      </>}<div>Potentially relevant if you later lease the condo to a Housing Choice Voucher household. This is rental-market context, not an owner-occupant purchase subsidy; CHA approval, inspections, rent approval and any grant occupancy restrictions still apply.</div></>}
                      keyfacts={chaOpportunityData?.isOpportunityArea ? [
                        { label: 'Housing Choice Vouchers', value: <span style={{ fontSize: 16 }}>Attractive</span>, detail: 'enhanced mobility counseling support draws HCV tenants' },
                        { label: 'Mobility counseling', value: <span style={{ fontSize: 16 }}>Prioritized</span>, detail: 'clients steered toward Opportunity Area moves' },
                        { label: 'Move incentives', value: <span style={{ fontSize: 16 }}>Available</span>, detail: 'relocation assistance for moves into Opportunity Areas' },
                        { label: 'Tenant pipeline', value: <span style={{ fontSize: 16 }}>Stronger</span>, detail: 'landlord outreach actively recruits Opportunity Area units' },
                      ] : undefined}
                      columns={[
                        { head: 'Who can apply', items: [
                          'Landlords and property owners with rental units',
                          'Real estate investors developing or rehabbing rental properties',
                          'Property managers seeking Section 8 / HCV tenants',
                        ] },
                        { head: 'Eligibility', items: [
                          'Property in a census tract with poverty rate below 20%',
                          'Units must meet HCV program rent and inspection standards',
                          'Landlord must participate in the Housing Choice Voucher program',
                          'Property must pass HQS (Housing Quality Standards) inspection',
                        ] },
                      ]}
                      note={{ icon: 'clock', text: 'CHA Opportunity Area status is updated annually based on ACS 5-Year poverty rate data. Landlord participation in the HCV program is voluntary.' }}
                      links={[{ label: 'CHA Opportunity Areas', href: 'https://www.thecha.org/housing-authority/moving-work/opportunity-areas' }]}
                      source={chaOpportunityData?.source ?? 'ACS 5-Year Estimates'} />
                    )}

                    {/* Class 6(b) Industrial Property Tax Incentive */}
                    {(() => {
                      const zoningUp = facts?.zoning?.toUpperCase() ?? '';
                      const class6bEligible = zoningUp.startsWith('M') || zoningUp.startsWith('PMD');
                      return (
                    <IncentiveCard applicabilityNote={incMeta.purposeNote('class6b')} variant={"hybrid"} id="print-section-class6b" className={incMeta.hiddenCls('class6b', naIncOpen)} style={{ order: incMeta.order('class6b') }}
                        state={incMeta.state('class6b') === 0 ? "good" : incMeta.state('class6b') === 1 ? "caution" : "na"}
                        name="Class 6(b) Industrial Tax Incentive" type="Property Tax" pill_label={incMeta.badge('class6b')}
                        verdict={<span data-testid="text-class6b-status">{class6bEligible
                          ? <>This property's <em>{facts?.zoning}</em> zoning may qualify for the Class 6(b) incentive</>
                          : <>This property's <em>{facts?.zoning ?? 'non-industrial'}</em> zoning does not qualify for Class 6(b)</>}</span>}
                        verdict_sub="Class 6(b) requires industrial use and either new construction, substantial rehabilitation, or rescue of an abandoned building."
                        keyfacts={class6bEligible ? [
                          { label: 'Years 1–10', value: '10%', detail: 'instead of the standard 25% industrial rate' },
                          { label: 'Year 11', value: '15%', detail: 'assessment level' },
                          { label: 'Year 12', value: '20%', detail: 'before returning to standard rate' },
                        ] : undefined}
                        columns={[
                          { head: 'Who can apply', items: [
                            'Industrial property owners and developers',
                            'Businesses undertaking new industrial construction',
                            'Owners rehabilitating existing industrial or vacant buildings',
                            ...(class6bEligible ? ['Rescuing an abandoned industrial building (vacant 24+ months) also qualifies'] : []),
                          ] },
                          { head: 'Eligibility', items: [
                            'Property must be used for industrial purposes',
                            'Project involves new construction, substantial rehab, or rescue of an abandoned building',
                            'Application must be filed before or within the defined window after construction',
                            'Property must retain industrial use for the full 12-year incentive term',
                            ...(class6bEligible ? ['Renewable for an additional 12 years'] : []),
                          ] },
                        ]}
                        note={{ icon: 'clock', text: 'Class 6(b) is administered by the Cook County Assessor in partnership with Chicago DPD. Apply through Submittable at FID_Intake@cityofchicago.org.' }}
                        links={[
                          { label: 'Cook County Class 6(b) Program', href: 'https://www.cookcountyassessor.com/class-6b' },
                          { label: 'Apply via DPD', href: 'mailto:FID_Intake@cityofchicago.org' },
                        ]}
                        source="Cook County Assessor / Chicago DPD" />
                      );
                    })()}

                    {/* Class 7(a)/(b) Commercial Property Tax Incentive */}
                    {isCommercialProjectType && (() => {
                      const inTif = !!tifDistrictName;
                      const inEnterpriseZone = locationIncentivesData?.enterpriseZone?.inZone ?? false;
                      const class7Eligible = inTif || inEnterpriseZone;
                      const qualifyingZones: string[] = [];
                      if (inTif) qualifyingZones.push(`TIF: ${tifDistrictName}`);
                      if (inEnterpriseZone) qualifyingZones.push('Enterprise Zone');
                      return (
                    <IncentiveCard applicabilityNote={incMeta.purposeNote('class7')} variant={"hybrid"} id="print-section-class7" className={incMeta.hiddenCls('class7', naIncOpen)} style={{ order: incMeta.order('class7') }}
                        state={incMeta.state('class7') === 0 ? "good" : incMeta.state('class7') === 1 ? "caution" : "na"}
                        name="Class 7(a)/(b) Commercial Tax Incentive" type="Property Tax" pill_label={incMeta.badge('class7')}
                        verdict={<span data-testid="text-class7-status">{class7Eligible
                          ? <>This property is in a qualifying zone for Class 7 (<em>{qualifyingZones.join(', ')}</em>)</>
                          : 'This property is not in a TIF district, Enterprise Zone, or other qualifying area'}</span>}
                        verdict_sub="Class 7 requires a commercial project in a Redevelopment Area (TIF), Federal Enterprise Zone, or Empowerment Zone."
                        keyfacts={class7Eligible ? [
                          { label: 'Years 1–10', value: '10%', detail: 'instead of the standard 25% commercial rate' },
                          { label: 'Year 11', value: '15%', detail: 'assessment level' },
                          { label: 'Year 12', value: '20%', detail: 'before returning to standard rate' },
                        ] : undefined}
                        columns={[
                          { head: 'Who can apply', items: [
                            'Commercial property owners and developers',
                            'Businesses investing in commercial buildings in qualifying zones',
                            'Mixed-use developers with ground-floor commercial components',
                          ] },
                          { head: 'Eligibility', items: [
                            'Property in a TIF district, Enterprise Zone, or Empowerment Zone',
                            'Project must be commercial use (office, retail, or mixed-use)',
                            'Class 7(a): total project cost under $2 million',
                            'Class 7(b): total project cost over $2 million — requires City Council approval',
                          ] },
                        ]}
                        note={{ icon: 'clock', text: 'Class 7 incentives require a City of Chicago resolution. Apply through Chicago DPD before construction begins.' }}
                        links={[
                          { label: 'Cook County Class 7 Program', href: 'https://www.cookcountyassessor.com/class-7' },
                          { label: 'Apply via DPD', href: 'mailto:FID_Intake@cityofchicago.org' },
                        ]}
                        source="Cook County Assessor / Chicago DPD">
                        {class7Eligible && qualifyingZones.length > 0 && (
                          <div className="flex flex-wrap gap-1.5" style={{ marginTop: 12 }}>
                            {qualifyingZones.map(z => (
                              <SectionDetailChip key={z}>{z}</SectionDetailChip>
                            ))}
                          </div>
                        )}
                      </IncentiveCard>
                      );
                    })()}

                    {/* Community Development Grant (CDG) */}
                    {(() => {
                      const z = facts?.zoning?.toUpperCase() ?? '';
                      const zl = z.charAt(0);
                      const isCommercialZoning = ['B','C','D'].includes(zl);
                      const isLightIndustrialZoning = z.startsWith('M1') || z.startsWith('PMD');
                      const isHeavyIndustrialZoning = z.startsWith('M2') || z.startsWith('M3');
                      const isResidentialZoning = zl === 'R';

                      const isCdgCultural = ['Cultural Exhibit / Library / Museum','Movie Theater','Performing Arts Venue / Live Theater'].includes(selectedProjectType ?? '');
                      const isCdgHealthcare = selectedProjectCategory === 'Commercial - Medical' || ['Hospital','Assisted Living (Elderly Custodial Care)','Nursing Home / Skilled Nursing Care','Residential Care Home'].includes(selectedProjectType ?? '');
                      const isCdgSocialService = ['Day Care Center','Emergency Shelter','Domestic Violence Residence / Shelter','Community Center / Recreation Building','Interim Housing','Residential Support Services'].includes(selectedProjectType ?? '');
                      const isCdgIndustrial = selectedProjectCategory === 'Industrial';
                      const isCdgCommercial = !!(selectedProjectCategory?.startsWith('Commercial') || selectedProjectCategory === 'Vehicular');

                      let smallEligible = false;
                      let medLargeEligible = false;

                      if (isCommercialZoning || isLightIndustrialZoning) {
                        smallEligible = true;
                        medLargeEligible = true;
                      } else if (isHeavyIndustrialZoning) {
                        medLargeEligible = true;
                      } else if (!isResidentialZoning || isCommercialProjectType) {
                        smallEligible = isCdgCommercial;
                        medLargeEligible = isCommercialProjectType;
                      }

                      if (isCdgCultural || isCdgHealthcare || isCdgSocialService) {
                        smallEligible = false;
                        if (!medLargeEligible) medLargeEligible = true;
                      }
                      if (isCdgIndustrial && !isLightIndustrialZoning && !isCommercialZoning) {
                        smallEligible = false;
                        medLargeEligible = true;
                      }
                      if (selectedProjectCategory === 'Residential' && !isCommercialZoning && !isLightIndustrialZoning && !isHeavyIndustrialZoning) {
                        smallEligible = false;
                        medLargeEligible = false;
                      }

                      const cdgEligible = smallEligible || medLargeEligible;

                      const allTiers = smallEligible && medLargeEligible;
                      const medLargeOnly = !smallEligible && medLargeEligible;

                      const tierLabel = !cdgEligible ? 'Not Eligible' : allTiers ? 'All Tiers (S/M/L)' : 'Medium & Large Only';

                      const tiers = [
                        {
                          id: 'small',
                          label: 'CDG — Small',
                          amount: 'Up to $250,000',
                          coverage: 'Up to 75% of eligible costs',
                          funding: 'HED Bond',
                          eligible: smallEligible,
                          uses: 'Commercial (office, retail), light industrial, mixed-use (residential ≤ 25%)',
                          link: 'https://www.chicago.gov/city/en/sites/community-development-grant/home/small_grants.html',
                          applyText: 'Apply — CDG Small',
                        },
                        {
                          id: 'medium',
                          label: 'CDG — Medium',
                          amount: '$300,001 – $5,000,000',
                          coverage: 'Up to 50% of eligible costs',
                          funding: 'TIF, NOF, HED Bond',
                          eligible: medLargeEligible,
                          uses: 'Commercial, cultural, industrial/manufacturing, institutional (healthcare), mixed-use (10+ units, 100% ground-floor commercial), social services',
                          link: 'https://www.chicago.gov/city/en/sites/community-development-grant/home/medium_grants.html',
                          applyText: 'Apply — CDG Medium',
                        },
                        {
                          id: 'large',
                          label: 'CDG — Large',
                          amount: 'Over $5,000,000',
                          coverage: '~25% of eligible costs',
                          funding: 'TIF, HED Bond',
                          eligible: medLargeEligible,
                          uses: 'Same as Medium — commercial, cultural, industrial, institutional, mixed-use, social services',
                          link: 'https://www.chicago.gov/city/en/sites/community-development-grant/home/large_grants.html',
                          applyText: 'Apply — CDG Large',
                        },
                      ];

                      return (
                      <IncentiveCard applicabilityNote={incMeta.purposeNote('cdg')} variant={"hybrid"} id="print-section-cdg" className={incMeta.hiddenCls('cdg', naIncOpen)} style={{ order: incMeta.order('cdg') }}
                        state={incMeta.state('cdg') === 0 ? "good" : incMeta.state('cdg') === 1 ? "caution" : "na"}
                        name="Community Development Grant (CDG)" type="Grant" pill_label={incMeta.badge('cdg')}
                        verdict={<span data-testid="text-cdg-status">{cdgEligible
                          ? medLargeOnly
                            ? <>This property/project use may qualify for <em>CDG Medium and Large</em> grants</>
                            : <>This property/project use may qualify for <em>all CDG grant tiers</em></>
                          : 'This property/project use does not appear eligible for CDG grants'}</span>}
                        verdict_sub={cdgEligible
                          ? 'Projects must be revenue-generating, involve new construction or rehabilitation, and not be completed at time of application. Funding is provided on a reimbursement basis.'
                          : 'CDG grants cover commercial, industrial, cultural, institutional, social service, and qualifying mixed-use projects. Purely residential projects are not eligible.'}
                        columns={[
                          { head: 'Who can apply', items: [
                            'Private and non-profit developers, property owners, and businesses',
                            'Tenants (Medium and Large grants, individually or jointly with owner)',
                            'Organizations located anywhere within the City of Chicago',
                          ] },
                          { head: 'Eligibility', items: [
                            'Project must be revenue-generating (commercial, industrial, cultural, or institutional)',
                            'Project must not be completed at time of application',
                            'Funding is disbursed on a reimbursement basis — costs paid upfront by applicant',
                            'National chains, franchises, and purely residential projects are not eligible',
                          ] },
                        ]}
                        note={{ icon: 'clock', text: 'Applications are reviewed semi-annually (February and August). CDG-Small hosts monthly informational webinars every second Wednesday at 10am.' }}
                        keyfacts={tiers.map(tier => ({
                          label: <span style={tier.eligible ? undefined : { textDecoration: 'line-through' }}>{tier.label}</span>,
                          value: tier.id === 'small' ? '≤ $250K' : tier.id === 'medium' ? '$300K–$5M' : '$5M+',
                          detail: <>{tier.coverage} · {tier.funding}{tier.eligible ? '' : ' · Not eligible for this project'}</>,
                        }))}
                        links={[
                          { label: 'CDG Program Overview', href: 'https://www.chicago.gov/city/en/sites/community-development-grant/home.html' },
                          ...tiers.filter(t => t.eligible).map(t => ({ label: t.applyText, href: t.link })),
                        ]}
                        source="Chicago Dept. of Planning & Development">
                              <div className="space-y-4" style={{ marginTop: 12 }}>
                                {cdgEligible && (
                                  <div className="bg-background border border-border rounded p-3 flex items-start gap-2">
                                    <Info className="w-4 h-4 text-muted-foreground mt-0.5 flex-shrink-0" />
                                    <p className="text-xs text-muted-foreground">
                                      <span className="font-semibold text-foreground">Project use classification: </span>
                                      {isCdgSocialService
                                        ? 'Social service uses (day care, emergency shelter, community center, interim housing) are eligible for CDG Medium and Large only. CDG Small is limited to commercial and light industrial uses.'
                                        : isCdgCultural
                                        ? 'Cultural uses (museum, library, movie theater, performing arts) are eligible for CDG Medium and Large only.'
                                        : isCdgHealthcare
                                        ? 'Healthcare / institutional uses (hospital, assisted living, nursing home, residential care) are eligible for CDG Medium and Large only.'
                                        : isCdgIndustrial
                                          ? (isLightIndustrialZoning || isCommercialZoning)
                                            ? 'Industrial use in commercial or M1/PMD zoning — all tiers including CDG Small are eligible.'
                                            : 'Industrial use in M2/M3 zoning — CDG Medium and Large only. CDG Small requires commercial or light industrial (M1/PMD) zoning.'
                                          : 'Commercial or mixed-use project use — all tiers including CDG Small are eligible.'}
                                    </p>
                                  </div>
                                )}

                                <div className="bg-background border border-border rounded p-3 space-y-1">
                                  <p className="text-xs font-bold">Eligible uses by tier</p>
                                  <div className="text-xs text-muted-foreground space-y-1">
                                    <p><span className="font-jbmono font-bold uppercase text-foreground">Small</span> — {tiers[0].uses}</p>
                                    <p><span className="font-jbmono font-bold uppercase text-foreground">Medium / Large</span> — {tiers[1].uses}</p>
                                  </div>
                                </div>

                                <div className="bg-background border border-border rounded p-3 space-y-1">
                                  <p className="text-xs font-bold">Eligible cost types</p>
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 text-xs text-muted-foreground">
                                    <span>• Hard costs (construction)</span>
                                    <span>• Soft costs (design, site prep)</span>
                                    <span>• Acquisition (≤ 25% of grant)</span>
                                  </div>
                                </div>

                                <div className="bg-background border border-border rounded p-3 space-y-1.5">
                                  <p className="text-xs font-bold">Labor &amp; Contractor Requirements</p>
                                  <ul className="text-xs text-muted-foreground space-y-1 list-disc list-inside">
                                    <li><span className="font-semibold text-foreground">Prevailing wage is mandatory for all CDG tiers.</span> Because CDG is publicly funded (HED bonds, TIF, NOF), the Illinois Prevailing Wage Act applies — all contractors and subcontractors must pay state-set wage rates by trade, equivalent to union scale.</li>
                                    <li>MBE/WBE contractor goals required (Minority Business Enterprise and Women Business Enterprise).</li>
                                    <li>Local hiring policy compliance required.</li>
                                    <li>Factor prevailing wage into project cost modeling — labor overhead typically runs 20–40% above non-union market rates and can significantly affect net grant benefit.</li>
                                  </ul>
                                </div>
                              </div>
                      </IncentiveCard>
                      );
                    })()}

                    {/* Config-driven checker programs — flattened into the same availability→type hierarchy */}
                    <IncentiveCheckerCards
                      results={incentivesData?.results}
                      isLoading={isLoadingIncentives}
                      naOpen={naIncOpen}
                      likelyOpen={likelyIncOpen}
                      confirmOpen={confirmIncOpen}
                      variant={"hybrid"}
                    />

                    {/* ADU (Accessory Dwelling Unit) Eligibility */}
                    <IncentiveCard applicabilityNote={incMeta.purposeNote('adu')} variant={"hybrid"} id="print-section-adu" className={incMeta.hiddenCls('adu', naIncOpen)} style={{ order: incMeta.order('adu') }}
                      state={incMeta.state('adu') === 0 ? "good" : incMeta.state('adu') === 1 ? "caution" : "na"}
                      name="Accessory Dwelling Unit (ADU) Eligibility" type="Zoning" pill_label={incMeta.badge('adu')}
                      verdict={<span data-testid="text-adu-status">{facts?.aduZone === 'Zoning-Eligible'
                        ? <>ADU Eligible — Permitted by Zoning (<em>{facts?.zoning}</em>)</>
                        : facts?.aduZone
                        ? <>ADU Eligible — RS Allowed Area: <em>{facts.aduZone}</em></>
                        : 'Not ADU Eligible'}</span>}
                      verdict_sub={facts?.aduZoneDisplay
                        ? facts.aduZoneDisplay
                        : facts?.aduZone === 'Zoning-Eligible'
                        ? 'RT, RM, B, C1, and C2 zoned properties are permitted ADUs by right under the Chicago Zoning Ordinance §17-7-0570.'
                        : facts?.aduZone
                        ? 'RS1/RS2/RS3 properties in a designated ADU-Allowed RS Area may apply for ADU permits.'
                        : facts?.zoning && /^RS-?[123]/i.test(facts.zoning)
                        ? 'This RS-zoned property is outside the ADU-Allowed RS Areas and is not currently eligible for ADU permits.'
                        : 'This zoning classification is not currently eligible for ADU permits under Chicago Zoning Ordinance §17-7-0570.'}
                      columns={!facts?.aduZone ? [
                        { head: 'ADU eligibility rules', items: [
                          <><strong>RT, RM, B, C1, C2:</strong> ADU permitted by zoning</>,
                          <><strong>RS1, RS2, RS3:</strong> ADU permitted only within ADU-Allowed RS Areas</>,
                        ] },
                        { head: 'Not currently eligible', items: [
                          'Other zoning classifications are not currently eligible',
                        ] },
                      ] : undefined}
                      note={{ icon: 'x', text: 'No additional parking required · No short-term rentals (Airbnb) permitted in ADUs.' }}
                      links={[
                        { label: 'ADU Ordinance Details', href: 'https://www.chicago.gov/city/en/sites/additional-dwelling-units-ordinance/home/requirements.html' },
                        { label: 'View ADU Zone Map', href: 'https://chicago.maps.arcgis.com/apps/instant/lookup/index.html?appid=9499e0bd623e42cda4e3af6b8382e866&filter=%7B%22layerId%22%3A%2219c29db8d66-layer-2%22%2C%22expressionId%22%3A%221773689160129%22%7D' },
                      ]}
                      source="City of Chicago">
                          <div className="space-y-4" style={{ marginTop: 12 }}>
                            {/* RS Area limitations banner */}
                            {facts?.aduZone && facts.aduZone !== 'Zoning-Eligible' && facts?.aduZoneLimitations && facts.aduZoneLimitations !== 'No Limitations' && (
                              <div className="inc-v" data-testid="adu-limitations-banner" style={{ background: 'var(--cautionSoft)', boxShadow: 'inset 3px 0 0 var(--caution)' }}>
                                <div className="vt">Additional Requirements</div>
                                <div className="vs">{facts.aduZoneLimitations}</div>
                              </div>
                            )}

                            {/* Number of ADUs allowed when eligible */}
                            {facts?.aduZone && (() => {
                              const existingUnits = homes.count;
                              const yearBuilt = propertyTaxData?.yearBuilt || null;
                              const buildingAge = yearBuilt ? (new Date().getFullYear() - Number(yearBuilt)) : null;
                              const conversionEligible = buildingAge !== null ? buildingAge >= 20 : null;
                              const conversionUnits =
                                existingUnits === null ? null :
                                existingUnits <= 4 ? 1 :
                                existingUnits <= 7 ? 2 :
                                existingUnits <= 10 ? 3 :
                                existingUnits <= 13 ? 4 : 5;
                              const lims = (facts as any)?.aduZoneLimitations || '';
                              const hasBlockCap = lims.toLowerCase().includes('annual');
                              const hasOwnerOcc = lims.toLowerCase().includes('owner');
                              const hasAdminAdj = lims.toLowerCase().includes('administrative') || lims.toLowerCase().includes('adjustment');
                              const zoningUpper = (facts?.zoning || '').toUpperCase();
                              const blockCapNum = /RS-?1/.test(zoningUpper) ? 1 : /RS-?2/.test(zoningUpper) ? 2 : /RS-?3/.test(zoningUpper) ? 3 : null;
                              return (
                                <div className="border border-border rounded-lg overflow-hidden">
                                  <div className="bg-secondary px-4 py-2 border-b border-border">
                                    <p className="font-jbmono text-[11px] font-bold uppercase tracking-[0.14em] text-[#565651]">Number of ADUs Allowed</p>
                                  </div>
                                  <div className="divide-y divide-border">
                                    {/* Coach house row — always 1 */}
                                    <div className="flex items-center justify-between px-4 py-3">
                                      <div>
                                        <p className="text-sm font-medium text-foreground">Coach House (Detached)</p>
                                        <p className="text-xs text-muted-foreground mt-0.5">No building age requirement · Must be built after principal building</p>
                                      </div>
                                      <Badge className="ml-4 shrink-0">1 unit</Badge>
                                    </div>
                                    {/* Conversion unit row */}
                                    <div className="flex items-center justify-between px-4 py-3">
                                      <div>
                                        <p className="text-sm font-medium text-foreground">Conversion Unit (Basement/Attic)</p>
                                        {existingUnits !== null && (
                                          <p className="text-xs text-muted-foreground mt-0.5">Based on {existingUnits} existing unit{existingUnits !== 1 ? 's' : ''}</p>
                                        )}
                                        {conversionEligible === false && (
                                          <p className="text-xs text-muted-foreground mt-0.5">Building ({yearBuilt}) is {buildingAge} yrs old — must be 20+ yrs for conversion units</p>
                                        )}
                                        {conversionEligible === null && (
                                          <p className="text-xs text-muted-foreground mt-0.5">Building must be 20+ years old</p>
                                        )}
                                      </div>
                                      {conversionEligible === false ? (
                                        <Badge className="ml-4 shrink-0">Not eligible</Badge>
                                      ) : conversionUnits !== null ? (
                                        <Badge className="ml-4 shrink-0">{conversionUnits} unit{conversionUnits !== 1 ? 's' : ''}</Badge>
                                      ) : (
                                        <Badge className="ml-4 shrink-0">See table</Badge>
                                      )}
                                    </div>
                                  </div>
                                  {/* Conversion unit count table if no existing unit data */}
                                  {existingUnits === null && (
                                    <div className="px-4 pb-3">
                                      <p className="text-xs text-muted-foreground mb-2">Conversion units by existing dwelling units:</p>
                                      <table className="w-full text-xs border border-border">
                                        <thead>
                                          <tr className="bg-secondary">
                                            <th className="text-left px-2 py-1 border-r border-border font-medium">Existing Units</th>
                                            <th className="text-left px-2 py-1 font-medium">Conversion Units Allowed</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border">
                                          {[['1–4', '1'], ['5–7', '2'], ['8–10', '3'], ['11–13', '4']].map(([range, count]) => (
                                            <tr key={range}>
                                              <td className="px-2 py-1 border-r border-border text-muted-foreground">{range}</td>
                                              <td className="px-2 py-1 text-muted-foreground">{count}</td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                  {/* Limitation details */}
                                  {(hasBlockCap || hasOwnerOcc || hasAdminAdj) && (
                                    <div className="border-t border-border px-4 py-3 space-y-2">
                                      <p className="text-xs font-semibold text-foreground uppercase tracking-wider">Zone Limitations</p>
                                      {hasBlockCap && (
                                        <div className="flex items-start gap-2">
                                          <AlertTriangle className="w-3.5 h-3.5 text-foreground mt-0.5 shrink-0" />
                                          <p className="text-xs text-muted-foreground">
                                            <span className="font-medium text-foreground">Annual Block Cap:</span>{' '}
                                            {blockCapNum ? `Max ${blockCapNum} ADU pre-certification${blockCapNum !== 1 ? 's' : ''} per block per calendar year (${zoningUpper.replace(/-/,'-')} district)` : 'Annual limit on pre-certifications per block per year applies.'}
                                          </p>
                                        </div>
                                      )}
                                      {hasOwnerOcc && (
                                        <div className="flex items-start gap-2">
                                          <AlertTriangle className="w-3.5 h-3.5 text-foreground mt-0.5 shrink-0" />
                                          <p className="text-xs text-muted-foreground">
                                            <span className="font-medium text-foreground">Owner Occupancy Required:</span>{' '}
                                            Property owner must occupy the principal building. Proof of residency required at application.
                                          </p>
                                        </div>
                                      )}
                                      {hasAdminAdj && (
                                        <div className="flex items-start gap-2">
                                          <AlertTriangle className="w-3.5 h-3.5 text-foreground mt-0.5 shrink-0" />
                                          <p className="text-xs text-muted-foreground">
                                            <span className="font-medium text-foreground">Administrative Adjustment:</span>{' '}
                                            A $500 DPD administrative adjustment is required before an ADU permit can be issued.
                                          </p>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                  <div className="border-t border-border px-4 py-2 bg-secondary">
                                    <p className="text-xs text-muted-foreground">No additional parking required · No short-term rentals (Airbnb) permitted in ADUs</p>
                                  </div>
                                </div>
                              );
                            })()}

                          </div>
                    </IncentiveCard>

                  </div>
          </motion.div>
          </AccordionSection>

          {/* Property Overview retired. Keep its legacy implementation dormant for possible restoration. */}
          {false && (
          <AccordionSection {...accProps("overview")}>
          <motion.div
            id="print-section-property-info"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.185 }}
          >
            <Collapsible open={isPropertyDetailsOpen} onOpenChange={setIsPropertyDetailsOpen}>
              <Card className="border border-border">
                <CollapsibleTrigger asChild>
                  <CardHeader className="pb-2 cursor-pointer hover-elevate rounded-t-lg">
                    <div className="flex items-center justify-between">
                      <CardTitle className="chead flex items-center gap-2">
                        Property Details
                      </CardTitle>
                      <span className="text-muted-foreground text-sm">{isPropertyDetailsOpen ? '▼' : '▶'}</span>
                    </div>
                    {!isPropertyDetailsOpen && (
                      <div className="flex flex-wrap gap-2 mt-2">
                        {pinLookupData?.characteristicsData?.isCondo && (
                          <Badge className="text-xs">
                            Condominium ({pinLookupData.characteristicsData.buildingUnits ? `${pinLookupData.characteristicsData.buildingUnits} Units` : 'Class 299'})
                          </Badge>
                        )}
                        {pinLookupData?.propertyType && (
                          <Badge className="text-xs">
                            {pinLookupData.propertyType}
                          </Badge>
                        )}
                        {run?.sourceListingUrl && (
                          <Badge className="text-xs">
                            From Listing
                          </Badge>
                        )}
                        {primaryLandmarkData?.isLandmark && (
                          <Badge
                            className={`text-xs ${
                              primaryLandmarkData.colorTag === 'Red'
                                ? 'bg-red-600 text-white'
                                : primaryLandmarkData.colorTag === 'Orange'
                                ? 'bg-orange-500 text-white hover:bg-orange-600'
                                : primaryLandmarkData.colorTag === 'Yellow'
                                ? 'bg-amber-500 text-white'
                                : primaryLandmarkData.colorTag === 'Green'
                                ? 'bg-green-600 text-white'
                                : ''
                            }`}
                          >
                            {primaryLandmarkData.colorTag ? `${primaryLandmarkData.colorTag} Tag` : 'Historic Landmark'}
                          </Badge>
                        )}
                        {permitsData && (
                          <Badge className={`text-xs ${permitsData.totalPermits > 0 ? '' : ''}`}>
                            {permitsData.totalPermits} Permit{permitsData.totalPermits !== 1 ? 's' : ''}
                          </Badge>
                        )}
                        {violationsData && (
                          <Badge className={`text-xs ${violationsData.openViolations > 0 ? 'bg-red-600 text-white border-red-600' : 'bg-green-600 text-white border-green-600'}`}>
                            {violationsData.openViolations} Open Violation{violationsData.openViolations !== 1 ? 's' : ''}
                          </Badge>
                        )}
                        {(propertyTaxData?.yearBuilt) && (
                          <Badge variant="outline" className="text-xs">
                            Built {propertyTaxData?.yearBuilt}
                          </Badge>
                        )}
                        {(propertyTaxData?.buildingSquareFeet || pinLookupData?.commercialData?.bldgSf) && (
                          <Badge variant="outline" className="text-xs">
                            {(propertyTaxData?.buildingSquareFeet || pinLookupData?.commercialData?.bldgSf)?.toLocaleString()} sq ft
                          </Badge>
                        )}
                        {(propertyTaxData?.apartments || pinLookupData?.commercialData?.totalUnits) && (
                          <Badge variant="outline" className="text-xs">
                            {propertyTaxData?.apartments || pinLookupData?.commercialData?.totalUnits} Unit{(propertyTaxData?.apartments || pinLookupData?.commercialData?.totalUnits) !== 1 ? 's' : ''}
                          </Badge>
                        )}
                        {(() => {
                          // Primary parcel last sale
                          const recDeed = lienData?.deeds?.find(d => d.amount > 0);
                          const recMs = recDeed ? new Date(recDeed.recordedDate).getTime() : 0;
                          const ccaoMs = pinLookupData?.saleHistory?.[0]?.saleDate ? new Date(pinLookupData.saleHistory[0].saleDate).getTime() : 0;
                          const showRec = !!recDeed && recMs > ccaoMs;
                          if (showRec && recDeed) {
                            // Apply same correction: if price is suspect, find larger CCAO sale from same seller/year
                            const isSuspect = recDeed.amount < 10000 ||
                              !!(pinLookupData?.saleHistory?.some(s => s.salePrice > 0 && Math.abs((recDeed.amount * 1000) - s.salePrice) / s.salePrice < 0.02));
                            const corrected = isSuspect ? (() => {
                              const nameTokens = (n: string) => n.toUpperCase().replace(/[^A-Z\s]/g, '').split(/\s+/).filter(t => t.length > 1);
                              const namesMatch = (a: string, b: string) => {
                                const ta = new Set(nameTokens(a)); const tb = new Set(nameTokens(b));
                                const shorter = ta.size <= tb.size ? ta : tb; const longer = ta.size <= tb.size ? tb : ta;
                                return [...shorter].filter(t => longer.has(t)).length >= shorter.size;
                              };
                              const recYear = new Date(recDeed.recordedDate).getFullYear();
                              const grantor = recDeed.grantor || lienData?.deedGrantor || '';
                              return pinLookupData?.saleHistory?.find(s => {
                                if (s.salePrice <= recDeed.amount) return false;
                                const sYear = s.saleDate ? new Date(s.saleDate).getFullYear() : 0;
                                if (Math.abs(sYear - recYear) > 1) return false;
                                return grantor && s.sellerName ? namesMatch(grantor, s.sellerName) : Math.abs(sYear - recYear) === 0;
                              }) || null;
                            })() : null;
                            const displayAmount = corrected ? corrected.salePrice : recDeed.amount;
                            return (
                              <Badge variant="outline" className="text-xs bg-amber-100 text-amber-900 border-amber-300">
                                Last Sold: ${displayAmount.toLocaleString('en-US')} ({new Date(recDeed.recordedDate).getFullYear()}) via Recorder
                              </Badge>
                            );
                          }
                          if (pinLookupData?.saleHistory && pinLookupData.saleHistory.length > 0 && pinLookupData.saleHistory[0].salePrice > 0) {
                            return (
                              <Badge variant="outline" className="text-xs">
                                Last Sold: ${pinLookupData.saleHistory[0].salePrice.toLocaleString('en-US')} ({pinLookupData.saleHistory[0].saleDate ? new Date(pinLookupData.saleHistory[0].saleDate).getFullYear() : 'N/A'})
                              </Badge>
                            );
                          }
                          return null;
                        })()}
                        {/* Co-parcel last sale badge — shown when co-parcel detected with a sale price */}
                        {coParcelPin && (() => {
                          const coRecDeed = coParcelLienData?.deeds?.find(d => d.amount > 0);
                          const coSale = coParcelLookupData?.saleHistory?.[0];
                          const coRecMs = coRecDeed ? new Date(coRecDeed.recordedDate).getTime() : 0;
                          const coCcaoMs = coSale?.saleDate ? new Date(coSale.saleDate).getTime() : 0;
                          if (coRecDeed && coRecMs >= coCcaoMs && coRecDeed.amount > 0) {
                            return (
                              <Badge variant="outline" className="text-xs bg-amber-100 text-amber-900 border-amber-300">
                                Co-parcel Sold: ${coRecDeed.amount.toLocaleString('en-US')} ({new Date(coRecDeed.recordedDate).getFullYear()}) via Recorder
                              </Badge>
                            );
                          }
                          if (coSale && coSale.salePrice > 0) {
                            return (
                              <Badge variant="outline" className="text-xs">
                                Co-parcel Sold: ${coSale.salePrice.toLocaleString('en-US')} ({coSale.saleDate ? new Date(coSale.saleDate).getFullYear() : 'N/A'})
                              </Badge>
                            );
                          }
                          return null;
                        })()}
                        {/* Primary parcel tax status */}
                        <PropertyTaxStatusBadges data={propertyTaxData} pin={propertyTaxData?.pin} />
                        {/* Co-parcel tax status — only shown when status is non-current (delinquent/sold) or differs from primary */}
                        {coParcelPin && (coParcelTaxData?.paymentStatus !== "current" || !!coParcelTaxData?.soldTaxYears?.length) && (
                          <PropertyTaxStatusBadges data={coParcelTaxData} coParcel pin={coParcelPin} />
                        )}
                        {/* Combined property tax badge — installment-aware */}
                        {(() => {
                          const fmt = (n: number) => '$' + Math.round(n).toLocaleString('en-US', { maximumFractionDigits: 0 });
                          const pYears = propertyTaxData?.taxYears || [];
                          const cYears = coParcelPin ? (coParcelTaxData?.taxYears || []) : [];
                          // Most recent year with only 1st installment billed (2nd not yet released)
                          const pFirstOnly = pYears.find(ty => (ty.installment1 || 0) > 0 && (ty.installment2 || 0) === 0);
                          const cFirstOnly = cYears.find(ty => (ty.installment1 || 0) > 0 && (ty.installment2 || 0) === 0);
                          // Most recent full year (both installments billed)
                          const pFull = pYears.find(ty => (ty.installment2 || 0) > 0);
                          const cFull = cYears.find(ty => (ty.installment2 || 0) > 0);
                          const hasFirstOnly = pFirstOnly || cFirstOnly;
                          if (hasFirstOnly) {
                            const firstYear = pFirstOnly?.year ?? cFirstOnly?.year;
                            const firstTotal = (pFirstOnly ? pFirstOnly.installment1 : 0) + (cFirstOnly ? cFirstOnly.installment1 : 0);
                            const fullTotal = pFull || cFull
                              ? (pFull ? (pFull.installment1 + pFull.installment2) : 0) + (cFull ? (cFull.installment1 + cFull.installment2) : 0)
                              : 0;
                            const fullYear = pFull?.year ?? cFull?.year;
                            const prefix = coParcelPin && cFirstOnly ? 'Combined ' : '';
                            return (
                              <>
                                <Badge variant="outline" className="text-xs">
                                  {prefix}TY{firstYear} 1st Inst: {fmt(firstTotal)}
                                </Badge>
                                {fullTotal > 0 && fullYear && (
                                  <Badge variant="outline" className="text-xs">
                                    {prefix}TY{fullYear}: {fmt(fullTotal)}/yr
                                  </Badge>
                                )}
                              </>
                            );
                          }
                          // All available years have both installments — show as full annual
                          const pFullAmt = pFull ? pFull.installment1 + pFull.installment2 : null;
                          const cFullAmt = cFull ? cFull.installment1 + cFull.installment2 : null;
                          if (pFullAmt != null && cFullAmt != null) {
                            return (
                              <Badge variant="outline" className="text-xs">
                                Combined Tax: {fmt(pFullAmt + cFullAmt)}/yr
                              </Badge>
                            );
                          }
                          if (pFullAmt != null) {
                            const yr = pFull?.year;
                            return (
                              <Badge variant="outline" className="text-xs">
                                Tax: {fmt(pFullAmt)}/yr{yr ? ` (TY${yr})` : ''}
                              </Badge>
                            );
                          }
                          return null;
                        })()}
                      </div>
                    )}
                  </CardHeader>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <CardContent className="space-y-6">
                    {/* ── Property Details Takeaway ── */}
                    {(() => {
                      // Building profile
                      const pdYearBuilt = propertyTaxData?.yearBuilt || null;
                      const pdBldgSf = run?.manualBuildingSqFt || propertyTaxData?.buildingSquareFeet || pinLookupData?.commercialData?.bldgSf || null;
                      const pdLandSf = run?.manualLandSqFt || propertyTaxData?.landSquareFeet || pinLookupData?.commercialData?.landSf || null;
                      const pdStories = run?.manualStories || (propertyTaxData as any)?.stories || (pinLookupData?.commercialData as any)?.stories || null;
                      const pdUnits = propertyTaxData?.apartments || pinLookupData?.commercialData?.totalUnits || null;
                      const profileParts = [];
                      if (pdYearBuilt) profileParts.push(`Built ${pdYearBuilt}`);
                      if (pdStories) profileParts.push(`${pdStories}-story`);
                      if (pdBldgSf) profileParts.push(`${Number(pdBldgSf).toLocaleString()} SF building`);
                      if (pdLandSf) profileParts.push(`${Number(pdLandSf).toLocaleString()} SF lot`);
                      if (pdUnits && pdUnits > 1) profileParts.push(`${pdUnits} units`);
                      const profileBullet = profileParts.length > 0 ? profileParts.join(' · ') : null;

                      // Last sale
                      const pdRecDeed = lienData?.deeds?.find((d: any) => d.amount > 0);
                      const pdRecMs = pdRecDeed ? new Date(pdRecDeed.recordedDate).getTime() : 0;
                      const pdCcaoSale = pinLookupData?.saleHistory?.[0];
                      const pdCcaoMs = pdCcaoSale?.saleDate ? new Date(pdCcaoSale.saleDate).getTime() : 0;
                      let saleBullet = null;
                      if (pdRecDeed && pdRecMs > pdCcaoMs) {
                        saleBullet = `Last sold: $${pdRecDeed.amount.toLocaleString('en-US')} (${new Date(pdRecDeed.recordedDate).getFullYear()})`;
                      } else if (pdCcaoSale && pdCcaoSale.salePrice > 0) {
                        saleBullet = `Last sold: $${pdCcaoSale.salePrice.toLocaleString('en-US')} (${pdCcaoSale.saleDate ? new Date(pdCcaoSale.saleDate).getFullYear() : 'N/A'})`;
                      }

                      // Taxes — installment-aware
                      const pdYears = propertyTaxData?.taxYears || [];
                      const cTaxYears = coParcelPin ? (coParcelTaxData?.taxYears || []) : [];
                      const pdFirstOnly = pdYears.find((ty: any) => (ty.installment1 || 0) > 0 && (ty.installment2 || 0) === 0);
                      const pdFullYear = pdYears.find((ty: any) => (ty.installment2 || 0) > 0);
                      const ctFirstOnly = cTaxYears.find((ty: any) => (ty.installment1 || 0) > 0 && (ty.installment2 || 0) === 0);
                      const ctFullYear = cTaxYears.find((ty: any) => (ty.installment2 || 0) > 0);
                      const taxStatus = propertyTaxData?.paymentStatus;
                      // Most recent appeal
                      const latestAppeal = pinLookupData?.appealHistory?.[0];
                      const appealStr = latestAppeal ? `Appeal TY${latestAppeal.taxYear}: ${latestAppeal.result}` : null;
                      let taxBullet = null;
                      const fmtTax = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
                      // Build tax amount string depending on whether 2nd installment is out
                      let taxAmtStr: string | null = null;
                      if (pdFirstOnly || ctFirstOnly) {
                        const firstYear = pdFirstOnly?.year ?? ctFirstOnly?.year;
                        const firstTotal = (pdFirstOnly ? pdFirstOnly.installment1 : 0) + (ctFirstOnly ? ctFirstOnly.installment1 : 0);
                        const fullTotal = pdFullYear || ctFullYear
                          ? (pdFullYear ? pdFullYear.installment1 + pdFullYear.installment2 : 0) + (ctFullYear ? ctFullYear.installment1 + ctFullYear.installment2 : 0)
                          : 0;
                        const fullYear2 = pdFullYear?.year ?? ctFullYear?.year;
                        taxAmtStr = `TY${firstYear} 1st Inst: ${fmtTax(firstTotal)}${fullTotal > 0 && fullYear2 ? ` · TY${fullYear2}: ${fmtTax(fullTotal)}/yr` : ''}`;
                      } else if (pdFullYear || ctFullYear) {
                        const total = (pdFullYear ? pdFullYear.installment1 + pdFullYear.installment2 : 0) + (ctFullYear ? ctFullYear.installment1 + ctFullYear.installment2 : 0);
                        const yr = pdFullYear?.year ?? ctFullYear?.year;
                        taxAmtStr = `${fmtTax(total)}/yr (TY${yr})`;
                      }
                      if (taxStatus === 'sold') {
                        taxBullet = `🚨 Tax lien sold${taxAmtStr ? ` · ${taxAmtStr}` : ''}${appealStr ? ` · ${appealStr}` : ''}`;
                      } else if (taxStatus === 'delinquent') {
                        const delinqYr = propertyTaxData?.taxYears?.find((t: any) => t.status === 'partial')?.year;
                        taxBullet = `⚠ Taxes delinquent${delinqYr ? ` · TY${delinqYr}` : ''}${taxAmtStr ? ` · ${taxAmtStr}` : ''}${appealStr ? ` · ${appealStr}` : ''}`;
                      } else if (taxStatus === 'current') {
                        taxBullet = `Taxes: ${taxAmtStr ?? 'paid current'}${appealStr ? ` · ${appealStr}` : ''}`;
                      } else if (taxAmtStr) {
                        taxBullet = `Taxes: ${taxAmtStr}${appealStr ? ` · ${appealStr}` : ''}`;
                      }

                      // Liens / title
                      let lienBullet = null;
                      if (lienData) {
                        if (lienDistress.hasForeclosureActive) {
                          lienBullet = `🚨 Foreclosure action on record`;
                          if (lienDistress.liens.activeCount > 0) lienBullet += ` · ${lienDistress.liens.activeCount} open lien${lienDistress.liens.activeCount !== 1 ? 's' : ''}`;
                        } else if (lienDistress.lis.activeCount > 0 || lienDistress.liens.activeCount > 0) {
                          const lienParts: string[] = [];
                          if (lienDistress.lis.activeCount > 0) lienParts.push('open lawsuit notice');
                          if (lienDistress.liens.activeCount > 0) lienParts.push(`${lienDistress.liens.activeCount} open lien${lienDistress.liens.activeCount !== 1 ? 's' : ''}`);
                          if (lienData.mortgages?.length > 0) lienParts.push(`${lienData.mortgages.length} mortgage${lienData.mortgages.length !== 1 ? 's' : ''}`);
                          lienBullet = `⚠ Title: ${lienParts.join(' · ')}`;
                        } else if (lienData.overallStatus === 'clear') {
                          lienBullet = lienDistress.liens.verifyCount > 0
                            ? `Title: ${lienDistress.liens.verifyCount} older filing${lienDistress.liens.verifyCount !== 1 ? 's' : ''} to verify` : `Title: no open liens found`;
                        }
                      }

                      // Permits & violations
                      let permitBullet = null;
                      if (permitsData != null || violationsData != null) {
                        const permitParts: string[] = [];
                        if (permitsData) {
                          const recentPermit = permitsData.permits?.[0];
                          if (recentPermit) {
                            const pYear = recentPermit.issueDate ? new Date(recentPermit.issueDate).getFullYear() : null;
                            const pCost = recentPermit.estimatedCost ? `$${Number(recentPermit.estimatedCost).toLocaleString('en-US')}` : null;
                            // Condense work description: strip Chicago boilerplate header, then truncate
                            let pScope = (recentPermit.workDescription || '').toLowerCase().trim();
                            pScope = pScope.replace(/^(interior\s*&?\s*exterior\s+alterations\s+to\s+existing\s+\d+\s+story\s+[\w\s]+?bldg\.?\s*)/i, '');
                            pScope = pScope.replace(/^(\d+\s+[dr]\.?u\.?\s*\.?\s*)/i, '');
                            // Strip "N retail and N d.u." type fragments before the real action
                            pScope = pScope.replace(/^(\d+\s+\w+\s+and\s+\d+\s+[dr]\.?u\.?\s*\.?\s*)/i, '');
                            pScope = pScope.replace(/^(and\s+)/i, '').replace(/^(renovation\s+of\s+existing\s+[\w\s]+?\.\s*)/i, '').trim();
                            if (pScope.length > 85) pScope = pScope.slice(0, 85).replace(/\s\S+$/, '') + '…';
                            const permitDetail = [pYear, pCost, pScope || null].filter(Boolean).join(' · ');
                            permitParts.push(`${permitsData.totalPermits} permit${permitsData.totalPermits !== 1 ? 's' : ''}${permitDetail ? ` (${permitDetail})` : ''}`);
                          } else {
                            permitParts.push(`${permitsData.totalPermits} permit${permitsData.totalPermits !== 1 ? 's' : ''}`);
                          }
                        }
                        if (violationsData) {
                          if (violationsData.openViolations > 0) {
                            permitParts.push(`⚠ ${violationsData.openViolations} open violation${violationsData.openViolations !== 1 ? 's' : ''}`);
                          } else {
                            permitParts.push(`No open violations`);
                          }
                        }
                        permitBullet = permitParts.join(' · ');
                      }

                      // Landmark
                      let landmarkBullet = null;
                      if (landmarkData?.isLandmark) {
                        const tag = landmarkData.colorTag;
                        if (tag === 'Red' || tag === 'Orange') landmarkBullet = `${tag} survey rating — demolition permits are held 90 days under §14A-4-407.6`;
                        else if (tag) landmarkBullet = `${tag} survey rating — no automatic demolition hold from this rating`;
                        else if (landmarkData.isOfficialLandmark || landmarkData.isLandmarkDistrict) landmarkBullet = `Historic designation on record — confirm the applicable alteration review`;
                      }

                      const hasBullets = profileBullet || saleBullet || taxBullet || lienBullet || permitBullet || landmarkBullet;
                      if (!hasBullets) return null;

                      function pdBold(s: string) {
                        const di = s.indexOf(' — ');
                        const ci = s.indexOf(': ');
                        if (di > -1) return <span><strong>{s.slice(0, di)}</strong>{s.slice(di)}</span>;
                        if (ci > -1) return <span><strong>{s.slice(0, ci)}</strong>{s.slice(ci)}</span>;
                        return <span>{s}</span>;
                      }

                      return (
                        <ul className="space-y-1.5 text-sm pb-3 mb-1 border-b" data-testid="property-details-takeaway">
                          {profileBullet && (
                            <li className="flex items-start gap-2" data-testid="pd-takeaway-profile">
                              <span className="mt-0.5 shrink-0 text-muted-foreground">•</span>
                              {pdBold(profileBullet)}
                            </li>
                          )}
                          {saleBullet && (
                            <li className="flex items-start gap-2" data-testid="pd-takeaway-sale">
                              <span className="mt-0.5 shrink-0 text-muted-foreground">•</span>
                              {pdBold(saleBullet)}
                            </li>
                          )}
                          {taxBullet && (
                            <li className="flex items-start gap-2" data-testid="pd-takeaway-tax">
                              <span className="mt-0.5 shrink-0 text-muted-foreground">•</span>
                              {pdBold(taxBullet)}
                            </li>
                          )}
                          {lienBullet && (
                            <li className="flex items-start gap-2" data-testid="pd-takeaway-lien">
                              <span className="mt-0.5 shrink-0 text-muted-foreground">•</span>
                              {pdBold(lienBullet)}
                            </li>
                          )}
                          {permitBullet && (
                            <li className="flex items-start gap-2" data-testid="pd-takeaway-permits">
                              <span className="mt-0.5 shrink-0 text-muted-foreground">•</span>
                              {pdBold(permitBullet)}
                            </li>
                          )}
                          {landmarkBullet && (
                            <li className="flex items-start gap-2" data-testid="pd-takeaway-landmark">
                              <span className="mt-0.5 shrink-0 text-muted-foreground">•</span>
                              {pdBold(landmarkBullet)}
                            </li>
                          )}
                        </ul>
                      );
                    })()}

                    {/* Source Listing URL with Manual Entry - Show if property was analyzed from a listing URL */}
                    {run?.sourceListingUrl && (
                      <div className="p-4 rounded-lg bg-secondary border border-border space-y-4">
                        <div className="flex items-center gap-2">
                          <Globe className="w-4 h-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">Analyzed from listing:</span>
                          <a
                            href={run.sourceListingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm text-foreground hover:underline truncate max-w-md"
                            data-testid="link-source-listing"
                          >
                            {(() => {
                              try {
                                const url = new URL(run.sourceListingUrl);
                                return url.hostname.replace('www.', '');
                              } catch {
                                return 'View original listing';
                              }
                            })()}
                            <ExternalLink className="w-3 h-3 ml-1 inline" />
                          </a>
                        </div>

                        {/* Show saved manual data or entry form */}
                        {(run.manualBuildingSqFt || run.manualLandSqFt || run.manualStories) ? (
                          <div className="pt-2 border-t border-border">
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-sm font-medium text-foreground">Property Details (from listing)</span>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setShowManualEntryForm(true)}
                                className="text-xs text-foreground"
                                data-testid="button-edit-property-details"
                              >
                                <Pencil className="w-3 h-3 mr-1" />
                                Edit
                              </Button>
                            </div>
                            <div className="grid grid-cols-3 gap-3 text-sm">
                              {run.manualBuildingSqFt && (
                                <div>
                                  <span className="text-foreground">Building:</span>
                                  <span className="ml-1 font-medium text-foreground">{run.manualBuildingSqFt.toLocaleString()} sq ft</span>
                                </div>
                              )}
                              {run.manualLandSqFt && (
                                <div>
                                  <span className="text-foreground">Land:</span>
                                  <span className="ml-1 font-medium text-foreground">{run.manualLandSqFt.toLocaleString()} sq ft</span>
                                </div>
                              )}
                              {run.manualStories && (
                                <div>
                                  <span className="text-foreground">Stories:</span>
                                  <span className="ml-1 font-medium text-foreground">{run.manualStories}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        ) : !showManualEntryForm ? (
                          <div className="pt-2 border-t border-border">
                            <p className="text-sm text-muted-foreground mb-2">
                              Property details couldn't be extracted automatically. Enter them from the listing:
                            </p>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setShowManualEntryForm(true)}
                              className="border-border text-foreground hover:bg-secondary"
                              data-testid="button-add-property-details"
                            >
                              <Plus className="w-4 h-4 mr-1" />
                              Add Property Details
                            </Button>
                          </div>
                        ) : null}

                        {/* Manual entry form */}
                        {showManualEntryForm && (
                          <div className="pt-2 border-t border-border space-y-3">
                            <p className="text-sm text-muted-foreground">
                              Enter property details from the listing:
                            </p>
                            <div className="grid grid-cols-3 gap-3">
                              <div>
                                <Label htmlFor="listing-building-sqft" className="text-xs text-muted-foreground">Building Sq Ft</Label>
                                <Input
                                  id="listing-building-sqft"
                                  type="number"
                                  placeholder="e.g. 2500"
                                  value={manualBuildingSqFt}
                                  onChange={(e) => setManualBuildingSqFt(e.target.value)}
                                  className="mt-1 bg-white"
                                  data-testid="input-building-sqft"
                                />
                              </div>
                              <div>
                                <Label htmlFor="listing-land-sqft" className="text-xs text-muted-foreground">Land Sq Ft</Label>
                                <Input
                                  id="listing-land-sqft"
                                  type="number"
                                  placeholder="e.g. 5000"
                                  value={manualLandSqFt}
                                  onChange={(e) => setManualLandSqFt(e.target.value)}
                                  className="mt-1 bg-white"
                                  data-testid="input-land-sqft"
                                />
                              </div>
                              <div>
                                <Label htmlFor="listing-stories" className="text-xs text-muted-foreground">Stories</Label>
                                <Input
                                  id="listing-stories"
                                  type="number"
                                  placeholder="e.g. 2"
                                  value={manualStories}
                                  onChange={(e) => setManualStories(e.target.value)}
                                  className="mt-1 bg-white"
                                  data-testid="input-stories"
                                />
                              </div>
                            </div>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                onClick={async () => {
                                  if (!id) return;
                                  await updateManualProperty.mutateAsync({
                                    id,
                                    data: {
                                      manualBuildingSqFt: manualBuildingSqFt ? parseInt(manualBuildingSqFt) : null,
                                      manualLandSqFt: manualLandSqFt ? parseInt(manualLandSqFt) : null,
                                      manualStories: manualStories ? parseInt(manualStories) : null,
                                    }
                                  });
                                  setShowManualEntryForm(false);
                                }}
                                disabled={updateManualProperty.isPending}
                                data-testid="button-save-property-details"
                              >
                                {updateManualProperty.isPending ? 'Saving...' : 'Save'}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setShowManualEntryForm(false)}
                                data-testid="button-cancel-property-details"
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}


                    {false && (
                    <Collapsible open={isLandmarkSectionOpen} onOpenChange={setIsLandmarkSectionOpen}>
                      <CollapsibleTrigger asChild>
                        <div className="flex items-center justify-between cursor-pointer hover-elevate rounded-lg p-3 -mx-1">
                          <h3 className="chead chead-icon">
                            <Landmark className="w-4 h-4" />
                            Historic Status
                          </h3>
                          <div className="flex items-center gap-2">
                            {!isLoadingLandmark && (
                              <div className="flex flex-wrap gap-1.5">
                                {landmarkData?.isLandmark ? (
                                  <span className="records-fact" data-testid="badge-chrs-tag">
                                    {landmarkData?.colorTag && <span className={`kyp-chrsw ${String(landmarkData?.colorTag).toLowerCase()}`} />}
                                    {landmarkData?.colorTag ? `${landmarkData?.colorTag} tag` : 'Historic resource'}
                                  </span>
                                ) : null}
                                {!isLandmarkSectionOpen && landmarkData?.isLandmarkDistrict && (
                                  <span className="records-fact">Landmark District</span>
                                )}
                              </div>
                            )}
                            <span className="text-muted-foreground text-sm">{isLandmarkSectionOpen ? '▼' : '▶'}</span>
                          </div>
                        </div>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                      <div className="px-4">
                      {isLoadingLandmark ? (
                        <div className="space-y-2">
                          <Skeleton className="h-4 w-3/4" />
                          <Skeleton className="h-4 w-1/2" />
                        </div>
                      ) : landmarkData ? (
                        <HistoricStatusPanel
                          landmarkData={landmarkData}
                          facts={facts}
                          run={run}
                          propertyTaxData={propertyTaxData}
                          pinLookupData={pinLookupData}
                          landmarkTaggedAddresses={landmarkTaggedAddresses}
                        />
                      ) : (
                        <div className="kyp-empty">Unable to check landmark status</div>
                      )}
                      {false && ((landmarkData: any) => (isLoadingLandmark ? (
                        <div className="space-y-2">
                          <Skeleton className="h-4 w-3/4" />
                          <Skeleton className="h-4 w-1/2" />
                        </div>
                      ) : landmarkData ? (() => {
                        const chrsColor = getChrsColor(landmarkData.colorTag);
                        const sigDesc = landmarkData.colorTag === 'Red'
                          ? 'nationally significant'
                          : landmarkData.colorTag === 'Orange'
                          ? 'locally significant'
                          : landmarkData.colorTag === 'Yellow'
                          ? 'significant within its concentration'
                          : landmarkData.colorTag === 'Green'
                          ? 'pre-1940s, slightly altered'
                          : landmarkData.colorTag
                          ? 'pre-1940s, extensively altered'
                          : null;
                        const sigShort = landmarkData.colorTag === 'Red'
                          ? '— nationally significant (highest rating)'
                          : landmarkData.colorTag === 'Orange'
                          ? '— community / locally significant'
                          : landmarkData.colorTag === 'Yellow'
                          ? '— significant within concentration'
                          : landmarkData.colorTag === 'Green'
                          ? '— pre-1940s, slightly altered'
                          : '— pre-1940s, extensively altered';
                        const isRelevant = landmarkData.isLandmark || landmarkData.isLandmarkDistrict;
                        const headline = landmarkData.isLandmark && landmarkData.colorTag
                          ? `A ${sigDesc}${landmarkData.decade ? ` ${landmarkData.decade}s` : ''} resource, ${landmarkData.colorTag}-rated in the city survey.`
                          : landmarkData.isLandmark
                          ? `A recorded historic resource in the city survey.`
                          : landmarkData.isLandmarkDistrict
                          ? `Within ${landmarkData.landmarkDistrictName ? `the ${landmarkData.landmarkDistrictName}` : 'a'} landmark district — exterior changes get extra review, but rehabs may qualify for historic tax credits.`
                          : null;
                        const searchNum = (facts?.formattedAddress ?? run?.address ?? '').match(/^\d+/)?.[0];
                        const landmarkNum = landmarkData.address?.match(/^\d+/)?.[0];
                        const isNearbyMatch = searchNum && landmarkNum && searchNum !== landmarkNum;
                        return (
                        <div className="seccard space-y-3" data-testid="landmark-section-body">
                          {isRelevant && headline && (
                            <div className="crm-take" data-testid="landmark-takeaway">
                              <div className="crm-takeh">
                                <svg viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.5.4.8 1 .9 1.6l.1.7h6l.1-.7c.1-.6.4-1.2.9-1.6A7 7 0 0 0 12 2z"/></svg>
                                Takeaway
                              </div>
                              <div className="crm-taket">{headline}</div>
                              <div className="crm-conn">
                                <div className="crm-cn c">
                                  <span className="dt" />
                                  <span><b>Changes draw extra scrutiny.</b> Exterior alterations and especially <b>demolition</b> trigger Commission on Chicago Landmarks review (a demolition-delay hold) — a real constraint on redevelopment.</span>
                                </div>
                                <div className="crm-cn g">
                                  <span className="dt" />
                                  <span><b>Credits require separate eligibility.</b> A survey rating alone does not unlock <b>Class L</b>, <b>Federal Historic (20%)</b>, or <b>Illinois Historic (25%)</b> tax incentives.</span>
                                </div>
                                {landmarkData.colorTag ? (
                                  <div className="crm-cn n">
                                    <span className="dt" />
                                    <span><b>It's a survey "{landmarkData.colorTag}" rating</b> {sigShort.replace(/^— /, '— ')} — not necessarily a fully designated landmark. Confirm exact protections before planning work.</span>
                                  </div>
                                ) : landmarkData.isLandmarkDistrict && !landmarkData.isLandmark ? (
                                  <div className="crm-cn n">
                                    <span className="dt" />
                                    <span><b>District status, not individual designation</b> — contributing buildings may qualify for the same preservation incentives as individually designated landmarks.</span>
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          )}

                          {isRelevant ? (
                            <div className="lmk-res" data-testid="landmark-resource-card">
                              <div className="lmk-restop">
                                <span className="ic" style={{ background: `${chrsColor}1c` }}>
                                  <svg viewBox="0 0 24 24" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ stroke: chrsColor }}><path d="M3 21h18"/><path d="M5 21V10l7-5 7 5v11"/><path d="M9 21v-6h6v6"/></svg>
                                </span>
                                <div>
                                  <div className="nm">
                                    {landmarkData.isLandmark && landmarkData.isLandmarkDistrict
                                      ? 'Historic Resource / Landmark District'
                                      : landmarkData.isLandmark
                                      ? 'Historic Resource'
                                      : 'Within Landmark District'}
                                  </div>
                                  <div className="sub">Chicago Historic Resources Survey</div>
                                </div>
                              </div>
                              <div className="lmk-rgrid">
                                {landmarkData.landmarkDistrictName && (
                                  <div className="lmk-rf"><div className="l">Landmark District</div><div className="v">{landmarkData.landmarkDistrictName}{landmarkData.landmarkDistrictId ? <small> · ID {landmarkData.landmarkDistrictId}</small> : null}</div></div>
                                )}
                                {landmarkData.landmarkName && (
                                  <div className="lmk-rf"><div className="l">Name</div><div className="v">{landmarkData.landmarkName}</div></div>
                                )}
                                {landmarkData.address && (
                                  <div className="lmk-rf"><div className="l">Landmark Address</div><div className="v">{landmarkData.address}{isNearbyMatch && <small> · nearest historic resource, adjacent to {searchNum}</small>}</div></div>
                                )}
                                {landmarkTaggedAddresses.length > 0 ? (
                                  <div className="lmk-rf"><div className="l">Tagged Parcels on Site</div><div className="v">{landmarkTaggedAddresses.map(a => a.split(',')[0]).join(', ')} <small>· {landmarkTaggedAddresses.length} parcel{landmarkTaggedAddresses.length > 1 ? 's' : ''}</small></div></div>
                                ) : landmarkData.foundOnCoParcel ? (
                                  <div className="lmk-rf"><div className="l">Detected on Co-Parcel</div><div className="v">{landmarkData.foundOnCoParcel.split(',')[0]}</div></div>
                                ) : null}
                                {landmarkData.colorTag && (
                                  <div className="lmk-rf"><div className="l">CHRS Rating</div><div className="v"><span className="sw" style={{ background: chrsColor }} />{landmarkData.colorTag} <small>{sigShort}</small></div></div>
                                )}
                                {landmarkData.decade && (
                                  <div className="lmk-rf"><div className="l">Era</div><div className="v">{landmarkData.decade}s</div></div>
                                )}
                              </div>
                            </div>
                          ) : (
                            <p className="text-sm text-muted-foreground">Not a designated landmark and not rated in the Chicago Historic Resources Survey.</p>
                          )}

                          {isRelevant && (
                            <div className="lmk-wtm" data-testid="landmark-wtm">
                              <div className="lmk-wtmh">What This Means</div>
                              <div className="lmk-b con"><span className="dot" /><span>A survey rating alone does <b>not</b> impose general exterior-alteration restrictions.</span></div>
                              <div className="lmk-b con"><span className="dot" /><span>Demolition permits require <b>Commission on Chicago Landmarks</b> review.</span></div>
                              <div className="lmk-b up"><span className="dot" /><span>May qualify for <b>Class L</b>, Federal Historic <b>(20%)</b>, and Illinois Historic <b>(25%)</b> tax incentives.</span></div>
                              <div className="lmk-b neu"><span className="dot" /><span>Applies to survey-rated resources; exact requirements depend on whether it's individually designated or in a landmark district.</span></div>
                              {landmarkData.isLandmarkDistrict && !landmarkData.isLandmark && (
                                <div className="lmk-b neu"><span className="dot" /><span>Contributing buildings in a landmark district may qualify for the same preservation incentives as individually designated landmarks.</span></div>
                              )}
                            </div>
                          )}

                          <div className="kyp-src lmk-src">
                            <a href="https://www.chicago.gov/city/en/depts/dcd/provdrs/hist.html" target="_blank" rel="noopener noreferrer">
                              <svg viewBox="0 0 24 24" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14 21 3"/></svg>
                              Historic Preservation Division
                            </a>
                            <span className="sep">·</span><span>Source: Chicago Landmarks &amp; Historic Resources Survey</span>
                          </div>
                        </div>
                        );
                      })() : (
                        <p className="text-sm text-muted-foreground">Unable to check landmark status</p>
                      )))(landmarkData!)}
                      </div>
                      </CollapsibleContent>
                    </Collapsible>
                    )}
                  </CardContent>
                </CollapsibleContent>
              </Card>
            </Collapsible>
          </motion.div>
          </AccordionSection>
          )}

          <AccordionSection {...accProps("propertyTax")}>
            <div className="kyp-tax" data-testid="section-property-tax-body">
              {coParcelAddress && (
                <div className="kyp-tax-parcel">
                  <span className="liens-pill">Primary parcel</span>
                  <span>{run?.address?.split(",")[0]}</span>
                </div>
              )}

              {(lastCompleteTaxYear || assessorImpliedMarketValue !== null || propertyAppeals.length > 0 || !!assessorAppeals?.length) && (
                <div className="kyp-blocks hero kyp-tax-hero" data-testid="property-tax-summary">
                  <div className="kyp-block ind">
                    <div>
                      <div className="bv">
                        {lastCompleteTaxYear
                          ? `$${lastCompleteTaxYear.billed.toLocaleString("en-US", { maximumFractionDigits: 0 })}`
                          : "—"}
                      </div>
                      <div className="bl">Last full-year bill</div>
                      <div className="bd">
                        {lastCompleteTaxYear
                          ? `TY${lastCompleteTaxYear.year} · ${lastCompleteTaxYear.fromAssessor ? "Assessor's bill record" : "both installments"}`
                          : "No complete two-installment year on record"}
                        {propertyTaxYears.some((year) => Number(year.year) > Number(lastCompleteTaxYear?.year ?? 0) && year.installment1 > 0 && !(year.installment2 > 0)) ? " · latest year part-billed" : ""}
                        {propertyTaxData?.paymentStatus === "current" ? " · paid/current" : ""}
                        {propertyTaxData?.paymentStatus === "delinquent" || propertyTaxData?.paymentStatus === "due" ? " · balance due" : ""}
                      </div>
                    </div>
                  </div>
                  <div className="kyp-block dark">
                    <div>
                      <div className="bv">
                        {effectiveTaxRate !== null ? <>{effectiveTaxRate.toFixed(2)}<u>%</u></> : "—"}
                      </div>
                      <div className="bl">Bill ÷ assessor-implied market value</div>
                      <div className="bd">
                        {effectiveTaxRate !== null
                          ? `TY${lastCompleteTaxYear!.year} bill ${lastCompleteTaxYear!.billed.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })} ÷ TY${latestPropertyAssessment?.year} value ${assessorImpliedMarketValue!.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })}; not a sale-price tax rate`
                          : "Unavailable without a complete bill and confirmed assessor class"}
                      </div>
                    </div>
                  </div>
                  <div className="kyp-block ind">
                    <div>
                      <div className="bv">
                        {propertyAppeals.length > 0
                          ? <>{successfulAppeals.length}<u> of {propertyAppeals.length}</u></>
                          : "—"}
                      </div>
                      <div className="bl">Board of Review appeals reduced</div>
                      <div className="bd">
                        {successfulAppeals.length > 0
                          ? `${successfulAppeals.map((appeal) => `TY${appeal.taxYear} −$${(appeal.assessorTotalValue - appeal.borTotalValue).toLocaleString("en-US")}`).join(", ")}${priorWinningAppeal?.appellant ? ` · filed by ${priorWinningAppeal.appellant}` : ""}`
                          : propertyAppeals.length > 0 ? "No assessor-value reductions recorded" : "No appeal record returned"}
                        {currentOwnerAppeals.length > 0 ? ` · current owner ${currentOwnerAppealWins} of ${currentOwnerAppeals.length}` : ""}
                        {assessorAppeals?.length ? ` · Assessor appeals reduced ${assessorReducedYears(assessorAppeals).length} of ${new Set(assessorAppeals.map((appeal) => appeal.taxYear)).size} tax years filed` : ""}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {(!propertyTaxData || propertyTaxData.error) && (
                <CountyLookupStatus state={countyRecords.billState} onRetry={retryCountyLookup} />
              )}

              {propertyTaxSubsections.bill !== undefined && (
                <section id="ptax-bill" className="kyp-tax-part">
                  <KypSubhead subsection={propertyTaxSubsections.bill}>
                    <span className="lbl">The bill</span>
                    <span className="ct">
                      {lastCompleteTaxYear?.fromAssessor ? "Cook County Assessor bill record" : "Cook County Treasurer"}
                      {lastCompleteTaxYear ? ` · last complete year TY${lastCompleteTaxYear.year}` : ""}
                      {propertyTaxData?.paymentStatus === "current" ? " · taxes current" : ""}
                    </span>
                  </KypSubhead>

                  <div>
                  {isLoadingPropertyTax && !propertyTaxData && (
                    <div className="kyp-tax-state" data-testid="tax-bill-loading">Loading the Treasurer record…</div>
                  )}
                  {propertyTaxData && (
                    <>
                      <div className="kyp-tax-statusline">
                        <span className={`kyp-tax-status ${propertyTaxData.paymentStatus ?? "unknown"}`}>
                          {propertyTaxData.paymentStatus === "current" ? "Paid and current" :
                            propertyTaxData.paymentStatus === "delinquent" ? "Delinquent balance" :
                            propertyTaxData.paymentStatus === "due" ? "Balance due" :
                              propertyTaxData.paymentStatus === "sold" ? "Tax sale recorded" :
                                propertyTaxData.paymentStatus === "unknown" ? "Status unverified" : "Status pending"}
                        </span>
                        {propertyTaxYears.length > 0 && propertyTaxData.treasurerScrapedAt && <span className="kyp-tax-muted" data-testid="tax-bill-checked">Checked {new Date(propertyTaxData.treasurerScrapedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>}
                        {propertyTaxData.isStale && <span className="kyp-tax-muted">Refreshing the Treasurer record…</span>}
                      </div>
                      <TaxMailingDetails mailing={propertyTaxData.taxMailing} isRefreshing={propertyTaxData.isStale} />
                      <ZeroTaxExemptionReview review={propertyTaxData.zeroTaxReview} />
                      {propertyTaxData.paymentStatus === "sold" && (
                        <p className="kyp-note kyp-tax-alert" data-testid="tax-sale-note">A tax sale is reported. Confirm redemption status with the County Clerk before relying on this record.</p>
                      )}
                      {propertyTaxData.paymentStatus === "unknown" && (
                        <p className="kyp-note" data-testid="text-tax-status-unavailable">
                          {pendingUnverifiedTaxBill
                            ? "Retrieving the Treasurer bill. The lookup is still running."
                            : "The Treasurer did not return a verifiable bill or payment status. Confirm the current amount and status directly with Cook County."}
                          {countyRecords.pin && <button type="button" className="kyp-morelink no-print" disabled={refreshPropertyTax.isPending || propertyTaxData.isStale} onClick={() => refreshPropertyTax.mutate(countyRecords.pin!)}>Retry Treasurer lookup</button>}
                        </p>
                      )}
                      {taxRows.length === 0 && propertyTaxData.totalAnnualTaxAmount == null && propertyTaxData.paymentStatus !== "unknown" && (
                        <div className="kyp-tax-state" data-testid="tax-bill-no-data">
                          {propertyTaxData.paymentStatus === null ? "Loading the Treasurer bill. Assessor records are available while the county lookup runs." : "No bill history was returned. Verify directly with the Cook County Treasurer."}
                        </div>
                      )}
                      {propertyTaxYears.length === 0 && propertyTaxData.totalAnnualTaxAmount != null && (
                        <div className="kyp-tax-state" data-testid="tax-bill-unclassified-amount">
                          Treasurer-reported amount: {propertyTaxData.totalAnnualTaxAmount.toLocaleString("en-US", { style: "currency", currency: "USD" })}
                          {propertyTaxData.taxYearMostRecent ? ` · TY${propertyTaxData.taxYearMostRecent}` : ""}. Installment completeness is unavailable, so this amount is not treated as a full-year bill.
                        </div>
                      )}
                      {taxRows.length > 0 && (
                          <>
                            <div className="overflow-x-auto">
                              <table className="kyp-dtab kyp-tax-table" data-testid="tax-year-table">
                                <thead>
                                  <tr>
                                    <th>Tax year</th>
                                    <th>Installments</th>
                                    <th>Billed</th>
                                    <th>Change</th>
                                    <th>Status</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {taxRows.map((year) => {
                                    const { complete, change } = year;
                                    const amountShown = complete ? year.billed : year.installment1 > 0 ? year.installment1 : year.billed;
                                    const installmentText = year.fromAssessor ? "Full-year total" : complete
                                      ? `${year.installment1.toLocaleString("en-US", { style: "currency", currency: "USD" })} + ${year.installment2.toLocaleString("en-US", { style: "currency", currency: "USD" })}`
                                      : year.installment1 > 0 ? "First installment only" : "Installment detail unavailable";
                                    return (
                                      <tr key={year.year} className={!complete ? "dim" : undefined} data-testid={`row-tax-year-${year.year}`}>
                                        <td>
                                          {year.year}
                                          {!complete && <span className="sm">{installmentText}</span>}
                                        </td>
                                        <td>{installmentText}</td>
                                        <td className="hero">
                                          {amountShown > 0 || year.fromAssessor ? amountShown.toLocaleString("en-US", { style: "currency", currency: "USD" }) : "—"}
                                        </td>
                                        <td className="base">
                                          {change === null ? "—" : `${change > 0 ? "+" : ""}${change.toFixed(1)}%`}
                                        </td>
                                        <td>
                                          <span className={`kyp-tax-year-status ${year.status}`}>
                                            {year.fromAssessor ? (propertyTaxData.treasurerLookupStatus === "pending" ? "Checking" : "Not confirmed") : year.status === "paid" ? "Paid" :
                                              year.status === "partial" ? `${year.amountDue.toLocaleString("en-US", { style: "currency", currency: "USD" })} due` :
                                                year.status === "unpaid" ? "Unpaid" : "Unknown"}
                                          </span>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                            <p className="kyp-tax-muted" data-testid="tax-bill-source">
                              {taxRows.filter(year => year.assessorBilled !== undefined).map(year => <React.Fragment key={year.year}>TY{year.year}: the Assessor's database shows {year.assessorBilled!.toLocaleString("en-US", { style: "currency", currency: "USD" })}, not the Treasurer's amount shown above. </React.Fragment>)}
                              {taxRows.some(year => year.fromAssessor) && <>Full-year totals are from the <a href="https://github.com/ccao-data/ptaxsim" target="_blank" rel="noopener noreferrer">Cook County Assessor's tax database</a>, published {new Date(`${propertyTaxData.assessorBills!.published}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}. Payment status comes only from the Treasurer. </>}
                              {facts?.city !== "philadelphia" && <span data-testid="next-reassessment">Chicago is reassessed every three years. Next reassessment: {nextChicagoReassessment(propertyTaxData)}.</span>}
                            </p>
                          </>
                      )}
                      {propertyTaxData.treasurerBillUrl && (
                        <a href={propertyTaxData.treasurerBillUrl} target="_blank" rel="noopener noreferrer" className="tax-link mt-3 hover:opacity-80 transition-opacity" data-testid="link-treasurer-site">
                          <ExternalLink className="h-3.5 w-3.5" />
                          Full details at Cook County Treasurer
                        </a>
                      )}
                    </>
                  )}
                  </div>
                </section>
              )}

              {propertyTaxSubsections.assessed !== undefined && latestPropertyAssessment && (
                <section id="ptax-assess" className="kyp-tax-part">
                  <KypSubhead subsection={propertyTaxSubsections.assessed}>
                    <span className="lbl">Assessed value</span>
                    <span className="ct">
                      Cook County Assessor · TY{latestPropertyAssessment.year}
                      {assessorClassCode ? ` · Class ${assessorClassCode}` : ""}
                    </span>
                  </KypSubhead>
                  <div>
                  {(() => {
                    const assessmentHistory = propertyAssessments
                      .slice(0, 20)
                      .map((assessment) => ({
                        year: Number(assessment.year),
                        assessed: assessment.boardTotal ?? assessment.certifiedTotal,
                        land: assessment.boardLand ?? assessment.certifiedLand,
                        building: assessment.boardBuilding ?? assessment.certifiedBuilding,
                      }))
                      .filter((assessment) => Number.isFinite(assessment.year))
                      .reverse();
                    const trendEvents = assessmentHistory.slice(1).map((assessment, index) => {
                      const previous = assessmentHistory[index];
                      const delta = previous.assessed > 0 ? (assessment.assessed - previous.assessed) / previous.assessed : 0;
                      return { year: assessment.year, delta };
                    }).filter((event) => event.delta >= 0.15).sort((a, b) => b.delta - a.delta);
                    const assessmentStepYear = trendEvents[0]?.year ?? null;
                    const winChartYear = successfulAppeals
                      .map((appeal) => Number(appeal.taxYear))
                      .filter((year) => Number.isFinite(year) && assessmentHistory.some((assessment) => assessment.year === year))
                      .sort((a, b) => a - b)[0] ?? null;
                    const chartYears = assessmentHistory.filter((assessment, index) => index % 3 === 0 || index === assessmentHistory.length - 1).map((assessment) => assessment.year);
                    return (
                      <>
                        <div className="kyp-recgrid inline kyp-tax-facts" data-testid="assessed-value-facts">
                          <div className="hi"><span className="k">Assessed total</span><span className="v">{finalAssessedTotal !== null ? `$${finalAssessedTotal.toLocaleString("en-US")}` : "—"}</span></div>
                          <div><span className="k">Assessment level</span><span className="v">{assessmentLevelPercent !== null ? <>{assessmentLevelPercent}<u>%</u></> : "Unavailable"}</span></div>
                          <div><span className="k">Assessor-implied market</span><span className="v">{assessorImpliedMarketValue !== null ? `$${assessorImpliedMarketValue.toLocaleString("en-US", { maximumFractionDigits: 0 })}` : "Unavailable"}</span></div>
                          <div><span className="k">Land</span><span className="v">{landAssessedValue !== null ? `$${landAssessedValue.toLocaleString("en-US")}` : "—"}</span></div>
                          <div><span className="k">Building</span><span className="v">{buildingAssessedValue !== null ? `$${buildingAssessedValue.toLocaleString("en-US")}` : "—"}</span></div>
                          <div><span className="k">Land share</span><span className="v">{landSharePercent !== null ? `${landSharePercent.toFixed(0)}%` : "—"}</span></div>
                        </div>
                        {assessmentLevelPercent === null && (
                          <p className="kyp-note" data-testid="assessment-level-unavailable">
                            The reported assessor class does not confirm a standard assessment level. An implied market value and effective rate are withheld rather than inferred from zoning.
                          </p>
                        )}
                        {propertyTaxData?.assessorUrl && (
                          <a href={propertyTaxData.assessorUrl} target="_blank" rel="noopener noreferrer" className="tax-link mt-3 hover:opacity-80 transition-opacity" data-testid="link-assessor-detail">
                            <ExternalLink className="h-3.5 w-3.5" />
                            Verify on Assessor Site
                          </a>
                        )}
                        {assessmentHistory.length > 1 && (
                          <div className="kyp-tax-chart" data-testid="assessment-history-chart">
                            <p className="kyp-charttitle">Assessment value trend · recorded years</p>
                            <div className="h-64 w-full">
                              <ResponsiveContainer width="100%" height="100%">
                                <LineChart data={assessmentHistory} margin={{ top: 16, right: 20, left: 10, bottom: 5 }}>
                                  <CartesianGrid stroke="#eae8e2" strokeWidth={1} vertical={false} />
                                  <XAxis dataKey="year" ticks={chartYears} tick={{ fontSize: 10, fontFamily: "var(--font-jbmono)", fill: "#8b8a84" }} tickLine={false} axisLine={{ stroke: "#eae8e2" }} />
                                  <YAxis tick={{ fontSize: 10, fontFamily: "var(--font-jbmono)", fill: "#8b8a84" }} tickFormatter={(value) => `$${(value / 1000).toFixed(0)}k`} tickLine={false} axisLine={false} width={55} />
                                  <Tooltip formatter={(value: number, name: string) => [`$${value.toLocaleString("en-US")}`, name === "assessed" ? "Total assessed" : name === "land" ? "Land" : "Building"]} labelFormatter={(label) => `Tax year ${label}`} />
                                  <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "10px" }} formatter={(value) => value === "assessed" ? "Total assessed" : value === "land" ? "Land" : "Building"} />
                                  {assessmentStepYear !== null && <ReferenceLine x={assessmentStepYear} stroke="#8b8a84" strokeDasharray="4 3" label={{ value: "Recorded assessment step", position: "insideTop", fontSize: 9 }} />}
                                  {winChartYear !== null && winChartYear !== assessmentStepYear && <ReferenceLine x={winChartYear} stroke="#2b3a9e" strokeDasharray="4 3" label={{ value: "Appeal reduction", position: "insideTop", fontSize: 9 }} />}
                                  <Line type="monotone" dataKey="assessed" stroke="#2f6fd0" strokeWidth={2.7} dot={{ r: 2.4, fill: "#2f6fd0", strokeWidth: 0 }} activeDot={{ r: 5 }} />
                                  <Line type="monotone" dataKey="land" stroke="#2f9e46" strokeWidth={2.2} dot={{ r: 2, fill: "#2f9e46", strokeWidth: 0 }} strokeDasharray="5 4" />
                                  <Line type="monotone" dataKey="building" stroke="#e07b2e" strokeWidth={2.7} dot={{ r: 2, fill: "#e07b2e", strokeWidth: 0 }} />
                                </LineChart>
                              </ResponsiveContainer>
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                  </div>
                </section>
              )}

              {propertyTaxSubsections.exemptions !== undefined && pinLookupData && (
                <section id="ptax-exempt" className="kyp-tax-part">
                  <KypSubhead subsection={propertyTaxSubsections.exemptions}>
                    <span className="lbl">Exemptions</span>
                    <span className="ct">
                      Cook County Assessor · {currentExemptionRecord ? `${onFileExemptions.length} received (${currentExemptionRecord.year})` : "Records did not answer"}
                    </span>
                  </KypSubhead>
                  <div>
                  <div className="kyp-recgrid inline kyp-tax-facts" data-testid="exemption-facts">
                    <div className="hi"><span className="k">Received{currentExemptionRecord ? ` (${currentExemptionRecord.year})` : ""}</span><span className="v">{onFileExemptions.length ? onFileExemptions.map(([, name]) => name).join(", ") : noneOnBill(currentExemptionRecord) ? "None" : "No receipt confirmed"}</span></div>
                    <div><span className="k">History</span><span className="v">{pinLookupData.exemptionHistory?.length ? `${pinLookupData.exemptionHistory.length} tax years` : "Not available"}</span></div>
                    <div><span className="k">Exemption amount{currentExemptionRecord ? ` (${currentExemptionRecord.year})` : ""}</span><span className="v">{exemptionAmountSummary(currentExemptionRecord)}</span></div>
                  </div>
                  {visibleExemptionTypes.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="kyp-dtab kyp-tax-table" data-testid="exemption-history-table">
                        <thead><tr><th>Year</th>{visibleExemptionTypes.map(([, label]) => <th key={label}>{label}</th>)}</tr></thead>
                        <tbody>
                          {exemptionRecords.map((row) => (
                            <tr key={row.year}>
                              <td>{row.year}</td>
                              {visibleExemptionTypes.map(([key]) => (
                                <td key={key} className="base">{formatExemptionValue(row, key)}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <p className="kyp-tax-muted">{exemptionRecords.length === 0
                    ? "The Assessor's exemption records did not answer. This does not mean the property has none. Reload to try again."
                    : <>Sources: Cook County Assessor's <a href={`https://www.cookcountyassessor.com/pin/${String(pinLookupData.pin ?? "").replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">page for this property</a>{exemptionRecords.some((row) => row.billed) && <> and <a href="https://github.com/ccao-data/ptaxsim" target="_blank" rel="noopener noreferrer">tax database</a></>}. Amounts are the dollars taken off that year's bill, already counted in the billed totals.{visibleExemptionTypes.length > 0 ? " “Not reported” does not mean an exemption was denied." : ""}</>}</p>
                  {hasOwnerOccupancyEvidence && (
                    <div className="kyp-tax-eligibility" data-testid="exemption-eligibility">
                      <div className="kyp-recgrid inline">
                        <div><span className="k">Homeowner</span><span className="v">Primary residence required</span></div>
                        <div><span className="k">Senior / freeze</span><span className="v">Age and income rules apply</span></div>
                        <div><span className="k">Veteran / disability</span><span className="v">Eligibility and occupancy rules apply</span></div>
                      </div>
                    </div>
                  )}
                  </div>
                </section>
              )}

              {propertyTaxSubsections.appeals !== undefined && pinLookupData && (
                <section id="ptax-appeal" className="kyp-tax-part">
                  <KypSubhead subsection={propertyTaxSubsections.appeals}>
                    <span className="lbl">Appeal history</span>
                    <span className="ct">Board of Review since 2010 · Assessor since {ASSESSOR_APPEALS_SINCE}</span>
                  </KypSubhead>
                  <div>
                  <h4 className="kyp-charttitle">Board of Review{propertyAppeals.length ? ` · ${propertyAppeals.length} filing${propertyAppeals.length === 1 ? "" : "s"} · ${successfulAppeals.length} reduced` : ""}</h4>
                  {propertyAppeals.length === 0 ? (
                    <div className="kyp-tax-state" data-testid="appeal-history-empty">{pinLookupData.appealHistory ? "No Board of Review appeal on record for this PIN since 2010." : "The county's appeal records did not answer, so any appeals on this parcel are not shown. Reload to try again."}</div>
                  ) : (
                    <>
                      <div className="overflow-x-auto">
                        <table className="kyp-dtab kyp-tax-table kyp-appeal-table" data-testid="appeal-history-table">
                          <colgroup><col className="c1" /><col className="c2" /><col className="c2" /><col className="c4" /><col className="c5" /></colgroup>
                          <thead><tr><th>Tax year / reason</th><th>Assessor</th><th>Board of Review</th><th>Outcome</th><th>Filed by</th></tr></thead>
                          <tbody>
                            {propertyAppeals.map((appeal, index) => {
                              const reduced = appeal.borTotalValue < appeal.assessorTotalValue;
                              const landDelta = appeal.borLandValue - appeal.assessorLandValue;
                              const buildingDelta = appeal.borImprovementValue - appeal.assessorImprovementValue;
                              const valueBreakdown = landDelta || buildingDelta
                                ? `Land ${formatSignedValue(landDelta)} · Bldg ${formatSignedValue(buildingDelta)}`
                                : "The Board left both the land and the building value as assessed.";
                              return (
                                <tr key={`${appeal.taxYear}-${index}`}>
                                  <td className="base">
                                    <b>TY{appeal.taxYear}</b>
                                    {appeal.appealReason && <span className="why">{appeal.appealReason}</span>}
                                    {appeal.changeReason && <span className="why sub" title={appeal.changeReason}>{appeal.changeReason}</span>}
                                  </td>
                                  <td>
                                    <b>{appeal.assessorTotalValue.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })}</b>
                                    <span className="sm">Land {appeal.assessorLandValue.toLocaleString("en-US")} · Bldg {appeal.assessorImprovementValue.toLocaleString("en-US")}</span>
                                  </td>
                                  <td>
                                    <b>{appeal.borTotalValue.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })}</b>
                                  </td>
                                  <td><span className={`kyp-tax-outcome ${reduced ? "reduced" : appeal.result === "Increase" ? "increase" : ""}`} title={valueBreakdown}>{reduced ? `Reduced ${ (appeal.assessorTotalValue - appeal.borTotalValue).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })}` : appeal.result}</span></td>
                                  <td className="base">
                                    {appeal.appellant || "Not recorded"}
                                    {(appeal.attorneyFirstName || appeal.attorneyLastName) && <span className="sm">{[appeal.attorneyFirstName, appeal.attorneyLastName].filter(Boolean).join(" ")}{appeal.attorneyFirmName ? ` · ${appeal.attorneyFirmName}` : ""}</span>}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      <div className="kyp-tax-filer-list">
                        <h4 className="kyp-charttitle">Representatives at the Board of Review</h4>
                        {(() => {
                          const groups = new Map<string, { name: string; firm: string | null; total: number; wins: number; years: number[] }>();
                          for (const appeal of propertyAppeals) {
                            const name = [appeal.attorneyFirstName, appeal.attorneyLastName].filter(Boolean).join(" ").trim();
                            const firm = appeal.attorneyFirmName || null;
                            const label = name || firm;
                            if (!label) continue;
                            const key = label.toLowerCase();
                            const record = groups.get(key) ?? { name: label, firm: name ? firm : null, total: 0, wins: 0, years: [] };
                            record.total += 1;
                            if (appeal.borTotalValue < appeal.assessorTotalValue) {
                              record.wins += 1;
                              record.years.push(Number(appeal.taxYear));
                            }
                            groups.set(key, record);
                          }
                          return groups.size > 0 ? Array.from(groups.values()).map((record) => (
                            <div className="kyp-rep" key={record.name}>
                              <span><b>{record.name}</b>{record.firm && <span className="sm">{record.firm}</span>}</span>
                              <span>{record.wins} of {record.total} reductions{record.years.length ? ` · TY${record.years.join(", TY")}` : ""}</span>
                            </div>
                          )) : <p className="kyp-tax-muted">No representative is named in the filings.</p>;
                        })()}
                      </div>
                    </>
                  )}
                  <AssessorAppeals appeals={assessorAppeals} />
                  <p className="kyp-tax-muted">An owner can appeal to the Assessor first and then to the Board of Review. Sources: <a href="https://datacatalog.cookcountyil.gov/d/7pny-nedm" target="_blank" rel="noopener noreferrer">Board of Review decisions</a> and <a href={ASSESSOR_APPEALS_URL} target="_blank" rel="noopener noreferrer">Assessor appeals</a>, Cook County open data. The Assessor lists whoever filed, which can be an attorney or the taxpayer.</p>
                  </div>
                </section>
              )}

              {coParcelAddress && (
                <section className="kyp-tax-coparcel" data-testid="co-parcel-tax">
                  <div className="kyp-tax-coparcel-title">
                    <b>Related parcel bill</b>
                    <span>{coParcelAddress}{coParcelPin ? ` · PIN ${coParcelPin.replace(/(\d{2})(\d{3})(\d{3})(\d{3})(\d{4})/, "$1-$2-$3-$4-$5")}` : ""}</span>
                  </div>
                  {isLoadingCoParcelTax && <div className="kyp-tax-state">Loading related parcel bill…</div>}
                  {coParcelTaxData ? (
                    <>
                      <div className={`kyp-tax-status ${coParcelTaxData.paymentStatus ?? "unknown"}`}>
                        {coParcelTaxData.paymentStatus === "current" ? "Paid and current" :
                          coParcelTaxData.paymentStatus === "delinquent" ? "Delinquent balance" :
                          coParcelTaxData.paymentStatus === "due" ? "Balance due" :
                            coParcelTaxData.paymentStatus === "sold" ? "Tax sale recorded" :
                              coParcelTaxData.paymentStatus === "unknown" ? "Status unverified" : "Status pending"}
                      </div>
                      {coParcelTaxData.paymentStatus === "sold" && <p className="kyp-note kyp-tax-alert">A tax sale is reported on this related parcel. Confirm redemption status with the County Clerk.</p>}
                      {coParcelTaxData.paymentStatus === "unknown" && <p className="kyp-note">The Treasurer could not verify the related parcel's current status.</p>}
                      <ZeroTaxExemptionReview review={coParcelTaxData.zeroTaxReview} />
                      {taxBillRows(coParcelTaxData).length ? (
                        <div className="overflow-x-auto">
                          <table className="kyp-dtab kyp-tax-table" data-testid="co-parcel-tax-years">
                            <thead><tr><th>Tax year</th><th>Installments</th><th>Billed</th><th>Status</th></tr></thead>
                            <tbody>{taxBillRows(coParcelTaxData).map((year) => {
                              const complete = year.complete;
                              const billed = complete ? year.billed : year.installment1 > 0 ? year.installment1 : year.billed;
                              return <tr key={year.year} className={!complete ? "dim" : undefined}><td>{year.year}</td><td>{year.fromAssessor ? "Full-year total" : complete ? `${year.installment1.toLocaleString("en-US", { style: "currency", currency: "USD" })} + ${year.installment2.toLocaleString("en-US", { style: "currency", currency: "USD" })}` : year.installment1 > 0 ? "First installment only" : "Unavailable"}</td><td className="hero">{billed > 0 || year.fromAssessor ? billed.toLocaleString("en-US", { style: "currency", currency: "USD" }) : "—"}</td><td><span className={`kyp-tax-year-status ${year.status}`}>{year.fromAssessor ? (coParcelTaxData.treasurerLookupStatus === "pending" ? "Checking" : "Not confirmed") : year.status === "paid" ? "Paid" : year.status === "partial" ? `${year.amountDue.toLocaleString("en-US", { style: "currency", currency: "USD" })} due` : year.status === "unpaid" ? "Unpaid" : "Unknown"}</span></td></tr>;
                            })}</tbody>
                          </table>
                        </div>
                      ) : coParcelTaxData.totalAnnualTaxAmount === null ? (
                        <div className="kyp-tax-state">No related-parcel bill was returned.</div>
                      ) : (
                        <div className="kyp-tax-state">Latest Treasurer amount: {coParcelTaxData.totalAnnualTaxAmount.toLocaleString("en-US", { style: "currency", currency: "USD" })}{coParcelTaxData.taxYears?.[0]?.year ? ` · TY${coParcelTaxData.taxYears[0].year}` : ""}</div>
                      )}
                      {coParcelTaxData.treasurerBillUrl && <a href={coParcelTaxData.treasurerBillUrl} target="_blank" rel="noopener noreferrer" className="tax-link mt-3 hover:opacity-80 transition-opacity"><ExternalLink className="h-3.5 w-3.5" />Full details at Cook County Treasurer</a>}
                    </>
                  ) : !isLoadingCoParcelTax ? (
                    <div className="kyp-tax-state">No bill data returned for the related parcel.</div>
                  ) : null}
                </section>
              )}
            </div>
          </AccordionSection>

          <AccordionSection {...accProps("countyRecord")}>
            <CountyRecordSection
              propertyTaxData={propertyTaxData}
              pinLookupData={pinLookupData}
              isLoadingPropertyTax={isLoadingPropertyTax}
              isLoadingPinLookup={isLoadingPinLookup}
              refreshPropertyTax={refreshPropertyTax}
              submittedPin={countyRecords.pin}
              propertyPin={propertyPin}
              setPropertyPin={setPropertyPin}
              setSubmittedPin={setSubmittedPin}
              lookupState={countyRecords.state}
              onRetryLookup={retryCountyLookup}
              run={run}
              showManualEntryForm={showManualEntryForm}
              setShowManualEntryForm={setShowManualEntryForm}
              manualBuildingSqFt={manualBuildingSqFt}
              setManualBuildingSqFt={setManualBuildingSqFt}
              manualLandSqFt={manualLandSqFt}
              setManualLandSqFt={setManualLandSqFt}
              manualStories={manualStories}
              setManualStories={setManualStories}
              handleSaveManualProperty={handleSaveManualProperty}
              updateManualProperty={updateManualProperty}
              homes={propertyUnits({ ...unitInputs, board: { count: zoningHistoryView.boardUnitCount, date: zoningHistoryView.caseRows.find((item: any) => item.decision === "Approved")?.date ?? null } })}
              onSaveUnits={(units) => id && updateManualProperty.mutate({ id, data: { manualUnits: units } })}
            />
          </AccordionSection>

          {/* Historic Status is a permanent top-level row, including for unrated parcels. */}
          <AccordionSection {...accProps("historic")}>
            <div id="print-section-historic-status">
              {isLoadingLandmark ? (
                <div className="seccard space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              ) : !landmarkData ? (
                <div className="kyp-empty" data-testid="historic-status-empty">Unable to check landmark status</div>
              ) : !landmarkIsRelevant ? (
                <div className="kyp-empty" data-testid="historic-status-unrated">No historic designation on record.</div>
              ) : (
                <HistoricStatusPanel
                  landmarkData={landmarkData}
                  facts={facts}
                  run={run}
                  propertyTaxData={propertyTaxData}
                  pinLookupData={pinLookupData}
                  landmarkTaggedAddresses={landmarkTaggedAddresses}
                />
              )}
            </div>
          </AccordionSection>

          {/* Development Potential Section */}
          <AccordionSection {...accProps("potential")}>
          {(() => {
            const buildingSqFt = run?.manualBuildingSqFt || propertyTaxData?.buildingSquareFeet || pinLookupData?.commercialData?.bldgSf || 0;
            const primaryLandSqFt = run?.manualLandSqFt || propertyTaxData?.landSquareFeet || pinLookupData?.commercialData?.landSf || 0;
            const coParcelLandSqFt = (!run?.manualLandSqFt && (coParcelTaxData?.landSquareFeet || coParcelLookupData?.commercialData?.landSf)) ? (coParcelTaxData?.landSquareFeet || coParcelLookupData?.commercialData?.landSf || 0) : 0;
            const landSqFt = primaryLandSqFt + coParcelLandSqFt;
            const currentStories = (run?.manualStories ? parseFloat(String(run.manualStories)) : null) || propertyTaxData?.stories || null;
            const maxFAR = zoningInfo?.maxFAR || null;
            const maxHeightStr = heightText(zoningInfo?.maxHeight);
            const maxStories = maxHeightStr ? parseInt(maxHeightStr.match(/(\d+)\s*stories/i)?.[1] || '0') || null : null;
            const maxFeet = maxHeightStr ? parseInt(maxHeightStr.match(/(\d+)\s*feet/i)?.[1] || '0') || null : null;
            const isVacantLand = landSqFt > 0 && !buildingSqFt;
            const currentFAR = landSqFt > 0 ? (buildingSqFt > 0 ? buildingSqFt / landSqFt : 0) : null;
            const remainingFAR = maxFAR !== null && currentFAR !== null ? maxFAR - currentFAR : null;
            const maxTotalSqFt = maxFAR !== null && landSqFt > 0 ? Math.floor(maxFAR * landSqFt) : null;
            const additionalSqFt = remainingFAR !== null && landSqFt > 0 ? Math.max(0, Math.floor(remainingFAR * landSqFt)) : null;
            const utilization = currentFAR !== null && maxFAR ? (currentFAR / maxFAR) * 100 : null;
            const overbuilt = currentFAR !== null && maxFAR !== null && currentFAR >= maxFAR;
            const farAvailable = landSqFt > 0 && currentFAR !== null && maxFAR !== null;
            const hasRent = !!rentcastData;
            const hasAirbnb = !!airbnbData;
            const hasCommercial = !!(shouldFetchCrexi && (loopnetData || isLoadingLoopnet));
            const subsection = buildSubsectionNumbers([
              ['envelope', farAvailable],
              ['rental', hasRent || isLoadingRentcast],
              ['airbnb', hasAirbnb || isLoadingAirbnb],
              ['commercial', hasCommercial],
            ]);
            const money = (value: number | string | null | undefined) => {
              const number = typeof value === 'number' ? value : Number(value);
              return Number.isFinite(number) ? `$${Math.round(number).toLocaleString()}` : '—';
            };
            const rentRows = rentcastData?.byBedroom || [];
            const fmrFor = (bedrooms: number) => !fmrData ? null : bedrooms === 0 ? fmrData.rents.efficiency : bedrooms === 1 ? fmrData.rents.oneBed : bedrooms === 2 ? fmrData.rents.twoBed : bedrooms === 3 ? fmrData.rents.threeBed : fmrData.rents.fourBed;
            const bedroomLabel = (bedrooms: number) => bedrooms === 0 ? 'Efficiency / Studio' : `${bedrooms} Bedroom${bedrooms === 1 ? '' : 's'}`;
            const strRows = (airbnbData?.entireHome?.bedroomBreakdown || []).filter((row: any) => row?.count > 0);
            const strBedroom = (bedrooms: number) => strRows.find((row: any) => new RegExp(`^${bedrooms}\\s*bed`, 'i').test(row.label));
            const compareRows = [1, 2, 3, 4].map((bedrooms) => {
              const longTerm = rentRows.find((row: any) => row.bedrooms === bedrooms);
              const shortTerm = strBedroom(bedrooms);
              return longTerm && shortTerm ? { bedrooms, longTerm, shortTerm } : null;
            }).filter(Boolean) as Array<{ bedrooms: number; longTerm: any; shortTerm: any }>;
            const commercialListings = loopnetData?.listings || [];
            const nearestCommercial = commercialListings
              .filter((listing: any) => listing.distanceMiles != null)
              .sort((a: any, b: any) => a.distanceMiles - b.distanceMiles)[0];
            const commercialRates = commercialListings
              .map((listing: any) => Number(listing.pricePerSqFtYear))
              .filter((rate: number) => Number.isFinite(rate) && rate > 0)
              .sort((a: number, b: number) => a - b);
            const commercialMedianRaw = commercialRates.length === 0
              ? null
              : commercialRates.length % 2 === 1
                ? commercialRates[Math.floor(commercialRates.length / 2)]
                : (commercialRates[commercialRates.length / 2 - 1] + commercialRates[commercialRates.length / 2]) / 2;
            const commercialMedian = commercialMedianRaw == null ? null : Math.ceil(commercialMedianRaw);
            const twoBedRent = rentRows.find((row: any) => row.bedrooms === 2);
            const twoBedRadius = rentcastRadiusData?.byBedroom?.find((row: any) => row.bedrooms === 2);
            const twoBedMarketRent = twoBedRadius?.medianRent ?? twoBedRent?.medianRent ?? null;
            const twoBedFmr = fmrFor(2);
            const twoBedVsFmr = twoBedMarketRent != null && twoBedFmr
              ? Math.round(((twoBedMarketRent - twoBedFmr) / twoBedFmr) * 100)
              : null;
            return (
              <>
                {farAvailable && <div className="kyp-blocks" data-testid="development-potential-envelope-blocks">
                  <div className={`kyp-block ${overbuilt ? 'orange' : 'grn'}`}>
                    <div className="bv">{overbuilt ? 0 : (additionalSqFt ?? 0).toLocaleString()}<u>sf</u></div>
                    <div><div className="bl">{overbuilt ? 'Envelope used up' : 'Unused floor area'}</div><div className="bd">{overbuilt ? 'Current building meets or exceeds the zoning ceiling' : 'Available under current zoning; no rezoning needed'}</div></div>
                  </div>
                  <div className="kyp-block ind">
                    <div className="bv">{maxTotalSqFt == null ? '—' : maxTotalSqFt.toLocaleString()}<u>sf</u></div>
                    <div><div className="bl">The zoning ceiling</div><div className="bd">{maxTotalSqFt == null ? 'District FAR is not available' : `${landSqFt.toLocaleString()} sq ft lot × FAR ${maxFAR}`}</div></div>
                  </div>
                  <div className="kyp-block dark">
                    <div className="bv">{maxFeet ?? maxStories ?? '—'}<u>{maxFeet != null ? 'ft' : maxStories != null ? 'stories' : ''}</u></div>
                    <div><div className="bl">Height cap</div><div className="bd">{maxHeightStr ? `${maxHeightStr}; independent of FAR` : 'Height limit not recorded'}</div></div>
                  </div>
                </div>}

                {farAvailable && <section data-testid="development-envelope">
                  <KypSubhead subsection={subsection.envelope}><span className="lbl">The buildable envelope</span><span className="ct">{currentFAR != null && maxFAR != null ? `FAR ${currentFAR.toFixed(2)} of ${maxFAR} · ${Math.max(0, additionalSqFt || 0).toLocaleString()} sq ft unused` : 'FAR inputs incomplete'}</span><span className="rule" /></KypSubhead>
                  <div>
                  {currentFAR != null && maxFAR != null && <div className="kyp-far">
                    <div className="kyp-farhd"><span className="l">FAR utilization</span><span className="p">{utilization?.toFixed(1)}<u>%</u></span></div>
                    <div className="kyp-farbar"><span className="built" style={{ width: `${Math.min(100, Math.max(0, maxFAR ? currentFAR / maxFAR * 100 : 0))}%` }}><span>BUILT · FAR {currentFAR.toFixed(2)}</span></span><span className="head" style={{ width: `${Math.max(0, Math.min(100, maxFAR ? (maxFAR - currentFAR) / maxFAR * 100 : 0))}%` }}><span>{overbuilt ? 'OVER LIMIT' : `+${Math.max(0, maxFAR - currentFAR).toFixed(2)} FAR`}</span></span></div>
                    <div className="kyp-farscale"><span>0</span><span>FAR {maxFAR} zoning limit</span></div>
                  </div>}
                  <div className="kyp-recgrid inline">
                    <div><span className="k">Current FAR</span><span className="v">{currentFAR == null ? '—' : currentFAR.toFixed(2)}</span></div>
                    <div><span className="k">Max allowed FAR</span><span className="v">{maxFAR ?? '—'}</span></div>
                    <div className={additionalSqFt != null && additionalSqFt > 0 ? 'hi' : ''}><span className="k">Additional buildable</span><span className="v">{overbuilt ? '0' : additionalSqFt == null ? '—' : `+${additionalSqFt.toLocaleString()}`}<u>sf</u></span></div>
                    <div><span className="k">Existing building</span><span className="v">{buildingSqFt ? buildingSqFt.toLocaleString() : '—'}<u>sf</u></span></div>
                    <div><span className="k">Max height</span><span className="v">{maxHeightStr || '—'}</span></div>
                    <div><span className="k">Lot size</span><span className="v">{landSqFt ? landSqFt.toLocaleString() : '—'}<u>sf</u></span></div>
                  </div>
                  <div className="kyp-yn">
                    <div className="r n"><span className="m">✗</span><span><b>Basements</b> at or below 4 ft above grade do not count toward FAR.</span></div>
                    <div className="r n"><span className="m">✗</span><span><b>Pilot houses / dog houses</b> at 33% or less of roof area do not count.</span></div>
                    <div className="r y"><span className="m">✓</span><span><b>Garages and ADU spaces</b> count toward total FAR.</span></div>
                    <div className="r"><span className="m">·</span><span>For exceptions or variances, consult a zoning attorney. This is an envelope, not a permit.</span></div>
                  </div>
                  </div>
                </section>}

                {(hasRent || isLoadingRentcast) && <section data-testid="development-rental-market">
                  <KypSubhead subsection={subsection.rental}><span className="lbl">Rental market snapshot</span><span className="ct">RentCast · {rentcastData?.overall?.totalListings ?? '—'} listings in {facts?.zipCode || 'ZIP'} · {rentcastRadiusData?.totalListings ?? '—'} within 0.75 mi{(rentcastRadiusData?.fetchedAt || rentcastData?.fetchedAt) ? ` · As of ${new Date(rentcastRadiusData?.fetchedAt || rentcastData?.fetchedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}</span><span className="rule" /></KypSubhead>
                  <div>
                  {isLoadingRentcast ? <div className="kyp-status-empty unknown">Rental market data is loading.</div> : !rentcastData ? <div className="kyp-status-empty">No rental market records found for {facts?.zipCode || 'this ZIP code'}.</div> : <>
                    {(() => {
                      const latestHere = rentcastHistoryData?.items?.[0] ?? null;
                      const latestMeta = latestHere ? [
                        latestHere.unit ? `Unit ${latestHere.unit}` : 'At this address',
                        [
                          latestHere.bedrooms != null ? (latestHere.bedrooms === 0 ? 'Studio' : `${latestHere.bedrooms} bd`) : null,
                          latestHere.bathrooms != null ? `${latestHere.bathrooms} ba` : null,
                        ].filter(Boolean).join(' / ') || null,
                        latestHere.listedDate
                          ? new Date(latestHere.listedDate).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
                          : latestHere.removedDate
                            ? new Date(latestHere.removedDate).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
                            : null,
                      ].filter(Boolean).join(' · ') : null;
                      return (
                        <div className={latestHere ? "kyp-blocks four" : "kyp-blocks"} data-testid="development-rental-blocks">
                          <div className="kyp-block ind">
                            <div className="bv">{money(twoBedMarketRent)}<u>/mo</u></div>
                            <div><div className="bl">Median 2-bed asking rent</div><div className="bd">{twoBedRadius ? 'Within 0.75 mi of the property' : `Across ZIP ${facts?.zipCode || ''}`}</div></div>
                          </div>
                          <div className={twoBedVsFmr != null && twoBedVsFmr >= 0 ? "kyp-block grn" : "kyp-block orange"}>
                            <div className="bv">{twoBedVsFmr == null ? '—' : `${twoBedVsFmr >= 0 ? '+' : ''}${twoBedVsFmr}`}<u>%</u></div>
                            <div><div className="bl">Vs. HUD baseline</div><div className="bd">{twoBedVsFmr == null ? 'Two-bedroom comparison unavailable' : `${money(twoBedMarketRent)} market rent vs ${money(twoBedFmr)} FMR`}</div></div>
                          </div>
                          <div className="kyp-block dark">
                            <div className="bv">{rentcastData.overall.medianDaysOnMarket ?? '—'}<u>days</u></div>
                            <div><div className="bl">Median days to lease</div><div className="bd">ZIP-level active rental listings</div></div>
                          </div>
                          {latestHere && (
                            <div className="kyp-block slate" data-testid="latest-location-rental-card">
                              <div className="bv">{money(latestHere.price)}<u>/mo</u></div>
                              <div><div className="bl">Most recent listing here</div><div className="bd">{latestMeta}</div></div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    {(rentcastHistoryData || isLoadingRentcastHistory) && <>
                      <KypSubhead className="sub" subsection={undefined}>
                        <span className="lbl">Rental history at this location</span>
                        <span className="ct">
                          {isLoadingRentcastHistory
                            ? 'Checking RentCast'
                            : rentcastHistoryData?.items?.length
                              ? `RentCast · ${rentcastHistoryData.items.length} recorded listing${rentcastHistoryData.items.length === 1 ? '' : 's'}`
                              : 'RentCast'}
                        </span>
                        <span className="rule" />
                      </KypSubhead>
                      {isLoadingRentcastHistory ? (
                        <div className="kyp-method">Checking recorded rental listings at this location…</div>
                      ) : rentcastHistoryData?.items?.length > 0 ? (
                        <table className="kyp-dtab" data-testid="property-rent-history-table">
                          <thead>
                            <tr>
                              <th>Unit</th>
                              <th>Layout</th>
                              <th>Asking rent</th>
                              <th>Status</th>
                              <th>Listed</th>
                              <th>Removed / DOM</th>
                            </tr>
                          </thead>
                          <tbody>
                            {rentcastHistoryData.items.map((item: any, idx: number) => {
                              const fmtDate = (d: string | null) => d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
                              const bedBath = [
                                item.bedrooms != null ? (item.bedrooms === 0 ? 'Studio' : `${item.bedrooms} bd`) : null,
                                item.bathrooms != null ? `${item.bathrooms} ba` : null,
                                item.squareFootage ? `${item.squareFootage.toLocaleString()} sf` : null,
                              ].filter(Boolean).join(' · ') || '—';
                              const unitLabel = rentcastHistoryData.unitRequested
                                ? item.matchScope === 'unit'
                                  ? `Unit ${item.unit} (This unit)`
                                  : item.unit
                                    ? `Unit ${item.unit} (Same building)`
                                    : 'Building'
                                : item.unit
                                  ? `Unit ${item.unit}`
                                  : 'Building';
                              const isActive = String(item.status || '').toLowerCase() === 'active';
                              return (
                                <tr key={`${item.unit || 'bldg'}-${item.listedDate || item.removedDate || idx}-${item.price}`}>
                                  <td>{unitLabel}</td>
                                  <td>{bedBath}</td>
                                  <td className="hero">{money(item.price)}/mo</td>
                                  <td><span className={`vd ${isActive ? 'g' : ''}`}>{isActive ? 'Active' : 'Off market'}</span></td>
                                  <td>{fmtDate(item.listedDate)}</td>
                                  <td>{item.removedDate ? fmtDate(item.removedDate) : '—'}{item.daysOnMarket != null ? ` (${item.daysOnMarket}d)` : ''}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      ) : (
                        <div className="kyp-method" data-testid="property-rent-history-empty">No public rental listings recorded at this location (RentCast).</div>
                      )}
                    </>}
                    {compareRows.length >= 2 && <div className="kyp-vs" data-testid="rental-economics-comparison"><div className="vh"><span>Gross rent per year</span><span>Long-term</span><span>Short-term</span><span>Difference</span></div>{compareRows.map(({ bedrooms, longTerm, shortTerm }) => { const ltr = longTerm.medianRent * 12; const str = shortTerm.avgListedPrice && shortTerm.avgBookedNights ? shortTerm.avgListedPrice * shortTerm.avgBookedNights : null; const delta = str != null ? Math.round(((str - ltr) / ltr) * 100) : null; return <div className="vr" key={bedrooms}><span className="nm">{bedroomLabel(bedrooms)}<s>{longTerm.totalListings ?? '—'} listings · {shortTerm.count ?? '—'} listings</s></span><span className="n">{money(ltr)}<s>{money(longTerm.medianRent)}/mo × 12</s></span><span className="n">{money(str)}<s>{shortTerm.avgListedPrice ? money(shortTerm.avgListedPrice) : 'No price'} × {shortTerm.avgBookedNights ?? '—'} booked nights</s></span><span className="d">{delta == null ? '—' : `${delta >= 0 ? '+' : ''}${delta}%`}<s>{delta == null ? 'one side unavailable' : delta >= 0 ? 'short-term gross is higher' : 'long-term gross is higher'}</s></span></div>; })}</div>}
                    <table className="kyp-dtab"><thead><tr><th>Bedroom</th><th>HUD FMR · FY{fmrData?.fiscalYear || '—'}</th><th>ZIP median</th><th>Within 0.75 mi</th><th>vs FMR</th><th>Median sf</th></tr></thead><tbody>{rentRows.map((row: any) => { const radius = rentcastRadiusData?.byBedroom?.find((item: any) => item.bedrooms === row.bedrooms); const fmr = fmrFor(row.bedrooms); const comp = radius?.medianRent ?? row.medianRent; const delta = fmr && comp ? Math.round((comp - fmr) / fmr * 100) : null; return <tr key={row.bedrooms}><td>{bedroomLabel(row.bedrooms)}</td><td className="base">{money(fmr)}</td><td className="hero">{money(row.medianRent)}</td><td>{money(radius?.medianRent)}</td><td><span className={`vd ${delta != null && delta >= 0 ? 'g' : ''}`}>{delta == null ? '—' : `${delta >= 0 ? '+' : ''}${delta}%`}</span></td><td>{(radius?.medianSqft ?? row.medianSqft)?.toLocaleString?.() || '—'}</td></tr>; })}</tbody></table>
                    {rentcastData.qualityTiers?.length > 0 && <><KypSubhead className="sub" subsection={undefined}><span className="lbl">2-bedroom quality tiers</span><span className="ct">relative to HUD FMR</span><span className="rule" /></KypSubhead>{rentcastData.qualityTiers.map((tier: any) => <div className="kyp-tier" key={tier.tier}><span className="lab">{tier.label}</span><span className="kyp-tiertrack"><i className="kyp-tierfill" style={{ left: `${Math.max(0, (tier.minRent / (fmrData?.rents.twoBed * 2.4 || 1)) * 100)}%`, width: `${Math.max(4, ((tier.maxRent || tier.minRent * 1.2) - tier.minRent) / (fmrData?.rents.twoBed * 2.4 || 1) * 100)}%`, background: 'var(--kyp-indigo)' }} /></span><span className="rng">{money(tier.minRent)}{tier.maxRent ? `–${money(tier.maxRent)}` : '+'}</span></div>)}</>}
                    <div className="kyp-method">RentCast medians reflect active asking rents as of the snapshot date (asking rents vary by season). HUD FMR is a conservative annual baseline, not a forecast.
                      {rentcastRadiusData?.fetchedAt && <> Nearby 0.75-mile listings as of {new Date(rentcastRadiusData.fetchedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} (refreshed every 14 days).</>}
                      {rentcastData?.fetchedAt && <> ZIP-level market stats as of {new Date(rentcastData.fetchedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} (refreshed every 30 days).</>}
                      {(rentcastRadiusData?.refreshError || rentcastData?.refreshError) && <> Refresh unavailable; these are the last retrieved figures, not current availability.</>}
                    </div>
                  </>}
                  </div>
                </section>}

                {(hasAirbnb || isLoadingAirbnb) && <section data-testid="development-airbnb-market">
                  <KypSubhead subsection={subsection.airbnb}><span className="lbl">Short-term rental (Airbnb)</span><span className="ct">Inside Airbnb · {airbnbData?.totalListings ?? '—'} listings · {facts?.communityArea || 'neighborhood'}</span><span className="rule" /></KypSubhead>
                  <div>
                  {isLoadingAirbnb ? <div className="kyp-status-empty unknown">Short-term rental data is loading.</div> : !airbnbData ? <div className="kyp-status-empty">No Airbnb records found for {facts?.communityArea || 'this neighborhood'}.</div> : (() => { const entire = airbnbData.entireHome; const two = strBedroom(2); const unreported = entire ? Math.max(0, (entire.count || 0) - strRows.reduce((sum: number, row: any) => sum + (row.count || 0), 0)) : 0; return <><div className="kyp-blocks"><div className="kyp-block ind"><div className="bv">{money(two?.medianListedPrice)}<u>/nt</u></div><div><div className="bl">Median 2-bed nightly rate</div><div className="bd">{two?.count ?? '—'} entire-home listings</div></div></div><div className="kyp-block dark"><div className="bv">{two?.avgOccupancyPct ?? '—'}<u>%</u></div><div><div className="bl">2-bed occupancy</div><div className="bd">Derived from availability_365</div></div></div><div className="kyp-block ind"><div className="bv">{two?.avgListedPrice && two?.avgBookedNights ? money(two.avgListedPrice * two.avgBookedNights) : '—'}<u>/yr</u></div><div><div className="bl">Implied gross per year</div><div className="bd">Listed rate × booked nights</div></div></div></div><table className="kyp-dtab"><thead><tr><th>Room / bedroom</th><th>Count</th><th>Asked / night</th><th>Booked nights</th><th>Implied / yr</th></tr></thead><tbody>{strRows.map((row: any) => <tr key={row.label} className={!row.avgListedPrice ? 'dim' : ''}><td>{row.label}</td><td>{row.count ?? 0}</td><td>{row.avgListedPrice ? money(row.avgListedPrice) : 'no price listed'}</td><td>{row.avgBookedNights ?? '—'}</td><td>{row.avgListedPrice && row.avgBookedNights ? money(row.avgListedPrice * row.avgBookedNights) : '—'}</td></tr>)}{unreported > 0 && <tr className="dim"><td>Bedroom count not reported</td><td>{unreported}</td><td>—</td><td>—</td><td>—</td></tr>}{(['privateRoom', 'sharedRoom', 'hotelRoom'] as const).map((key) => { const room = airbnbData[key]; return room && room.count > 0 && !room.bedroomBreakdown?.length ? <tr className={!room.avgListedPrice ? 'dim' : ''} key={key}><td>{key === 'privateRoom' ? 'Private room' : key === 'sharedRoom' ? 'Shared room' : 'Hotel room'}</td><td>{room.count}</td><td>{room.avgListedPrice ? money(room.avgListedPrice) : 'no price listed'}</td><td>{room.avgBookedNights ?? '—'}</td><td>{room.avgListedPrice && room.avgBookedNights ? money(room.avgListedPrice * room.avgBookedNights) : '—'}</td></tr> : null; })}</tbody></table>{(airbnbData.peakMonths?.length || airbnbData.slowMonths?.length || entire?.avgOccupancyPct != null) && <div className="kyp-method"><b>Seasonality</b>{airbnbData.peakMonths?.length ? ` · Peak: ${airbnbData.peakMonths.join(', ')}` : ''}{airbnbData.slowMonths?.length ? ` · Slow: ${airbnbData.slowMonths.join(', ')}` : ''}{entire?.avgOccupancyPct != null ? ` · Blended occupancy: ${entire.avgOccupancyPct}%` : ''}</div>}<div className="kyp-method">Airbnb rates are what hosts ask; occupancy comes from availability_365.</div></>; })()}
                  </div>
                </section>}

                {hasCommercial && <section data-testid="development-commercial-market">
                  <KypSubhead subsection={subsection.commercial}><span className="lbl">Commercial lease market</span><span className="ct">LoopNet · {loopnetData?.count ?? '—'} for-lease listings · within {loopnetData?.radiusMilesUsed ?? '—'} mi</span><span className="rule" /></KypSubhead>
                  <div className="kyp-method">
                    {loopnetData?.fetchedAt && <>Listings checked {new Date(loopnetData.fetchedAt).toLocaleDateString()} · reused for up to 30 days, so some may have leased since. </>}
                    {loopnetData?.refreshPending && <>A refresh is in progress; showing the previous snapshot. </>}
                    {loopnetData?.error && <>{loopnetData.error} </>}
                    Availability and asking rents may have changed.
                  </div>
                  <div>
                  {isLoadingLoopnet || loopnetData?.status === 'pending' ? <div className="kyp-status-empty unknown">Commercial lease records are loading.</div>
                    : loopnetData?.error && !loopnetData.count ? <div className="kyp-status-empty unknown">Commercial listings could not be verified.</div>
                    : !loopnetData?.count ? <div className="kyp-status-empty">No priced for-lease listings with verified nearby coordinates were returned.</div>
                    : <><div className="kyp-blocks"><div className="kyp-block ind"><div className="bv">{commercialMedian == null ? '—' : `$${commercialMedian}`}<u>/sf/yr</u></div><div><div className="bl">Median retail asking</div><div className="bd">LoopNet asking-rate snapshot</div></div></div><div className="kyp-block dark"><div className="bv">{loopnetData.count}</div><div><div className="bl">Spaces in snapshot</div><div className="bd">Within {loopnetData.radiusMilesUsed ?? 'the search radius'} mi</div></div></div><div className="kyp-block ind"><div className="bv">{nearestCommercial?.distanceMiles == null ? '—' : nearestCommercial.distanceMiles}<u>mi</u></div><div><div className="bl">Nearest listed space</div><div className="bd">{nearestCommercial?.address || 'Distance not reported'}</div></div></div></div><table className="kyp-dtab"><thead><tr><th>Space</th><th>Use</th><th>Size</th><th>Asking</th><th>Lease type</th><th>Distance</th></tr></thead><tbody>{commercialListings.map((listing: any, index: number) => <tr key={index}><td>{listing.address || 'Address unavailable'}</td><td>{listing.propertyType || '—'}</td><td>{listing.sizeSqFt ? `${listing.sizeSqFt.toLocaleString()} sf` : '—'}</td><td>{listing.pricePerSqFtYear ? `$${listing.pricePerSqFtYear}/sf/yr` : '—'}</td><td>{listing.leaseType || '—'}</td><td>{listing.distanceMiles != null ? `${listing.distanceMiles} mi` : '—'}</td></tr>)}</tbody></table></>}
                  </div>
                </section>}

                <div className="kyp-src">Sources: {[farAvailable && 'zoning records and assessor data for the envelope', fmrData && `HUD FY${fmrData.fiscalYear}`, rentcastData && 'RentCast', airbnbData && 'Inside Airbnb', loopnetData && 'LoopNet'].filter(Boolean).join(' · ') || 'No data sources available'}. Figures are retrieved records and estimates as of their stated dates, not live availability, permits, or guarantees.</div>
              </>
            );
          })()}
          {false && (<>{(() => {
            const buildingSqFt = run?.manualBuildingSqFt || propertyTaxData?.buildingSquareFeet || pinLookupData?.commercialData?.bldgSf || 0;
            const primaryLandSqFt = run?.manualLandSqFt || propertyTaxData?.landSquareFeet || pinLookupData?.commercialData?.landSf || 0;
            const coParcelLandSqFt = (!run?.manualLandSqFt && (coParcelTaxData?.landSquareFeet || coParcelLookupData?.commercialData?.landSf)) ? (coParcelTaxData?.landSquareFeet || coParcelLookupData?.commercialData?.landSf || 0) : 0;
            const landSqFt = primaryLandSqFt + coParcelLandSqFt;
            const currentStories = (run?.manualStories ? parseFloat(String(run.manualStories)) : null) || propertyTaxData?.stories || null;
            const maxFAR = zoningInfo?.maxFAR || null;
            const maxHeightStr = heightText(zoningInfo?.maxHeight);
            const maxStories = maxHeightStr ? parseInt(maxHeightStr.match(/(\d+)\s*stories/i)?.[1] || '0') || null : null;
            const maxFeet = maxHeightStr ? parseInt(maxHeightStr.match(/(\d+)\s*feet/i)?.[1] || '0') || null : null;

            // Vacant land: assessor returned lot size but no building. Treat currentFAR = 0
            const isVacantLand = landSqFt > 0 && !buildingSqFt;
            const currentFAR = landSqFt > 0
              ? buildingSqFt > 0 ? buildingSqFt / landSqFt : 0
              : null;
            const farUtilization = (currentFAR !== null && maxFAR) ? (currentFAR / maxFAR) * 100 : null;
            // For vacant land the full allowed FAR is available; for built properties it's the remainder
            const remainingFAR = (maxFAR !== null && currentFAR !== null) ? maxFAR - currentFAR : null;
            const additionalSqFt = (remainingFAR !== null && landSqFt > 0 && remainingFAR > 0) ? Math.floor(remainingFAR * landSqFt) : 0;
            const farStatus: 'underbuilt' | 'maxed' | 'overbuilt' | null = farUtilization !== null
              ? farUtilization > 105 ? 'overbuilt' : farUtilization >= 90 ? 'maxed' : 'underbuilt'
              : null;
            return (
              <motion.div
                id="print-section-development-potential"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.186 }}
              >
                <Collapsible open={isDevelopmentPotentialOpen} onOpenChange={setIsDevelopmentPotentialOpen}>
                  <Card className="border border-border">
                    <CollapsibleTrigger asChild>
                      <CardHeader className="pb-2 cursor-pointer hover-elevate rounded-t-lg">
                        <div className="flex items-center justify-between">
                          <CardTitle className="chead flex items-center gap-2">
                            Development Potential &amp; Rental Market
                          </CardTitle>
                          <div className="flex items-center gap-2">
                            {isDevelopmentPotentialOpen && farStatus === 'overbuilt' && (
                              <span className="dvp-badge" data-testid="badge-legal-nonconforming"><span className="d" />Legal non-conforming</span>
                            )}
                            <span className="text-muted-foreground text-sm">{isDevelopmentPotentialOpen ? '▼' : '▶'}</span>
                          </div>
                        </div>
                        {!isDevelopmentPotentialOpen && (
                          <div className="flex flex-wrap gap-2 mt-2">
                            {isVacantLand && (
                              <Badge variant="outline" className="text-xs font-semibold border-blue-400 text-blue-700 bg-blue-50" data-testid="badge-vacant-land">
                                Vacant Land
                              </Badge>
                            )}
                            {farStatus === 'underbuilt' && !isVacantLand && (
                              <Badge className="text-xs bg-green-600 text-white border-green-600" data-testid="badge-far-status">
                                Under-Built ({farUtilization?.toFixed(0)}% FAR used)
                              </Badge>
                            )}
                            {farStatus === 'maxed' && (
                              <Badge className="text-xs bg-amber-500 text-white border-amber-500" data-testid="badge-far-status">
                                Maxed Out ({farUtilization?.toFixed(0)}% FAR used)
                              </Badge>
                            )}
                            {farStatus === 'overbuilt' && (
                              <Badge className="text-xs bg-red-600 text-white border-red-600" data-testid="badge-far-status">
                                Over-Built ({farUtilization?.toFixed(0)}% FAR used)
                              </Badge>
                            )}
                            {currentFAR !== null && !isVacantLand && (
                              <Badge variant="outline" className="text-xs" data-testid="badge-current-far">
                                Current FAR: {currentFAR.toFixed(2)}
                              </Badge>
                            )}
                            {maxFAR !== null && (
                              <Badge variant="outline" className="text-xs" data-testid="badge-max-far">
                                Max FAR: {maxFAR}
                              </Badge>
                            )}
                            {additionalSqFt > 0 && (
                              <Badge variant="outline" className="text-xs" data-testid="badge-additional-sqft">
                                {isVacantLand ? '' : '+'}{additionalSqFt.toLocaleString()} sq ft buildable
                              </Badge>
                            )}
                            {!isLoadingFmr && fmrData && (
                              <Badge variant="outline" className="text-xs" data-testid="badge-fmr-summary">
                                2BR: ${fmrData.rents.twoBed.toLocaleString()}/mo
                              </Badge>
                            )}
                          </div>
                        )}
                      </CardHeader>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <CardContent className="space-y-4">
                        {/* Development Potential Takeaway */}
                        {(() => {
                          // --- Bullet 1: FAR + buildability (folds in height headroom) ---
                          let farBullet = null;
                          if (farStatus !== null) {
                            if (isVacantLand && additionalSqFt > 0) {
                              farBullet = `Vacant lot — up to ${additionalSqFt.toLocaleString()} SF buildable under current zoning`;
                            } else if (farStatus === 'underbuilt' && farUtilization !== null) {
                              const farPct = Math.round(farUtilization);
                              const sfStr = additionalSqFt > 0 ? `${additionalSqFt.toLocaleString()} SF buildable as-of-right` : 'within zoning envelope';
                              // Variance note: additional stories allowed by height but remaining SF < a full floor
                              const additionalStories = (maxStories && currentStories) ? maxStories - currentStories : 0;
                              const floorPlate = (buildingSqFt > 0 && currentStories) ? Math.round(buildingSqFt / currentStories) : 0;
                              const varianceNote = additionalStories > 0 && floorPlate > 0 && additionalSqFt < floorPlate * 0.9
                                ? ', additional floor zoning-permitted but requires variance'
                                : additionalStories > 0 && additionalSqFt >= floorPlate * 0.9
                                  ? `, ${additionalStories} additional ${additionalStories === 1 ? 'story' : 'stories'} permitted as-of-right`
                                  : '';
                              farBullet = `FAR at ${farPct}% — ${sfStr}${varianceNote}`;
                            } else if (farStatus === 'maxed' && farUtilization !== null) {
                              farBullet = `FAR at ${Math.round(farUtilization)}% — at the zoning ceiling, expansion requires a variance`;
                            } else if (farStatus === 'overbuilt' && farUtilization !== null) {
                              farBullet = `FAR at ${Math.round(farUtilization)}% — over the zoning limit, legal non-conforming, expansion restricted`;
                            }
                          }

                          // --- Bullet 2: Unit potential (zoning-aware, new format) ---
                          let unitBullet = null;
                          let unitBulletMaxUnits: number | null = null;
                          const unitBulletStories = currentStories && currentStories > 1 ? currentStories : null;
                          const usedForUnits = isVacantLand && maxStories && maxStories > 1 && maxFAR && landSqFt > 0
                            ? { totalSqFt: Math.round(landSqFt * maxFAR), stories: maxStories, label: 'max development' }
                            : unitBulletStories && buildingSqFt > 0
                              ? { totalSqFt: buildingSqFt, stories: unitBulletStories, label: 'current building' }
                              : (!isVacantLand && !unitBulletStories && maxStories && maxStories > 1 && maxFAR && landSqFt > 0 && farStatus !== 'maxed' && farStatus !== 'overbuilt')
                                ? { totalSqFt: Math.round(landSqFt * maxFAR), stories: maxStories, label: 'max zoning potential' }
                                : null;
                          if (usedForUnits) {
                            const floorPlate = Math.round(usedForUnits.totalSqFt / usedForUnits.stories);
                            const residentialFloors = Math.max(1, usedForUnits.stories - 1);
                            const netFloorPlate = Math.round(floorPlate * 0.85);
                            const residentialSqFt = netFloorPlate * residentialFloors;
                            const sqft1br = rentcastRadiusData?.byBedroom?.find((b: any) => b.bedrooms === 1)?.medianSqft
                              ?? rentcastData?.byBedroom?.find((b: any) => b.bedrooms === 1)?.medianSqft
                              ?? 750;
                            const sqft2br = rentcastRadiusData?.byBedroom?.find((b: any) => b.bedrooms === 2)?.medianSqft
                              ?? rentcastData?.byBedroom?.find((b: any) => b.bedrooms === 2)?.medianSqft
                              ?? 1050;
                            const units1br = Math.floor(residentialSqFt / sqft1br);
                            const units2br = Math.floor(residentialSqFt / sqft2br);
                            const minLotPerUnit = zoningInfo?.minLotAreaPerUnit ?? null;
                            const zoningUnitCap = (minLotPerUnit && landSqFt > 0) ? Math.floor(landSqFt / minLotPerUnit) : null;
                            const effectiveCap = zoningUnitCap !== null ? Math.min(zoningUnitCap, Math.max(units1br, units2br)) : null;
                            const isCapBinding = effectiveCap !== null && effectiveCap < Math.max(units1br, units2br);
                            const zoningCode = facts?.zoning ?? 'residential';
                            const needsElevator = usedForUnits.stories >= 5;
                            const elevatorNote = needsElevator ? ' · elevator required' : '';
                            const asIsPrefix = '';
                            if (zoningUnitCap !== null && zoningUnitCap <= 0) {
                              unitBulletMaxUnits = 1;
                              unitBullet = `${asIsPrefix}1 Max Unit: 1BR (~${sqft1br.toLocaleString()} SF) — zoning restricts to 1 unit (${zoningCode}, ${minLotPerUnit?.toLocaleString()} SF/unit min)`;
                            } else if (isCapBinding && zoningUnitCap !== null) {
                              unitBulletMaxUnits = zoningUnitCap;
                              const cap1 = Math.min(units1br, zoningUnitCap);
                              const cap2 = Math.min(units2br, zoningUnitCap);
                              const capParts = [];
                              if (cap1 > 0) capParts.push(`${cap1} × 1BR (~${sqft1br.toLocaleString()} SF)`);
                              if (cap2 > 0) capParts.push(`${cap2} × 2BR (~${sqft2br.toLocaleString()} SF)`);
                              unitBullet = `${asIsPrefix}${zoningUnitCap} Max Unit${zoningUnitCap !== 1 ? 's' : ''}: ${capParts.join(' or ')}${elevatorNote}`;
                            } else if (units1br > 0 || units2br > 0) {
                              const fitParts = [];
                              if (units1br > 0) fitParts.push(`${units1br} × 1BR (~${sqft1br.toLocaleString()} SF)`);
                              if (units2br > 0) fitParts.push(`${units2br} × 2BR (~${sqft2br.toLocaleString()} SF)`);
                              const maxUnits = zoningUnitCap !== null ? zoningUnitCap : Math.max(units1br, units2br);
                              unitBulletMaxUnits = maxUnits;
                              unitBullet = `${asIsPrefix}${maxUnits} Max Unit${maxUnits !== 1 ? 's' : ''}: ${fitParts.join(' or ')}${elevatorNote}`;
                            }

                          }

                          // --- Bullets 3–5: Per-bedroom rows (market + HUD floor combined) ---
                          const br0RC = rentcastRadiusData?.byBedroom?.find((b: any) => b.bedrooms === 0)
                            ?? rentcastData?.byBedroom?.find((b: any) => b.bedrooms === 0);
                          const br1RC = rentcastRadiusData?.byBedroom?.find((b: any) => b.bedrooms === 1)
                            ?? rentcastData?.byBedroom?.find((b: any) => b.bedrooms === 1);
                          const br2RC = rentcastRadiusData?.byBedroom?.find((b: any) => b.bedrooms === 2)
                            ?? rentcastData?.byBedroom?.find((b: any) => b.bedrooms === 2);
                          const br3RC = rentcastRadiusData?.byBedroom?.find((b: any) => b.bedrooms === 3)
                            ?? rentcastData?.byBedroom?.find((b: any) => b.bedrooms === 3);
                          const fmr0 = fmrData?.rents?.efficiency ?? null;
                          const fmr1 = fmrData?.rents?.oneBed ?? null;
                          const fmr2 = fmrData?.rents?.twoBed ?? null;
                          const fmr3 = fmrData?.rents?.threeBed ?? null;

                          // Single-family use detection: class codes 202/203/209/210
                          // Note: propertyTaxData uses "2-02" format; CCAO characteristics uses "202" — normalize both
                          const sfhClassCodes = ['202', '203', '209', '210'];
                          const normalizeClass = (c: string | null | undefined) => String(c || '').replace(/[.\-]/g, '').trim();
                          const isSFH = sfhClassCodes.includes(normalizeClass(compPropertyClass)) ||
                            sfhClassCodes.includes(normalizeClass(pinLookupData?.characteristicsData?.propertyClass)) ||
                            !!(propertyTaxData?.buildingUse?.toLowerCase().includes('single')) ||
                            !!(propertyTaxData?.buildingType?.match(/\d+(\.\d+)?\s*story/i) && !propertyTaxData?.apartments);
                          const actualBedrooms: number | null = pinLookupData?.characteristicsData?.bedrooms ?? null;
                          // SFH: suppress unit bullet only when max units ≤ 1 (no upside beyond the existing home)
                          // If FAR/lot allows 2+ units, keep the bullet — converting from SFH to multi-unit is real potential
                          if (isSFH && (unitBulletMaxUnits === null || unitBulletMaxUnits <= 1)) { unitBullet = null; }
                          // FAR-exceeds check: catches both computed farStatus and direct ratio when maxFAR is known
                          const isExceedsFAR = farStatus === 'overbuilt' || (currentFAR !== null && maxFAR !== null && currentFAR > maxFAR);

                          // Studio bullet — only shown when property is in TOD area
                          let br0Bullet = null;
                          if (!isSFH && todData?.inTOD && (br0RC?.medianRent || fmr0)) {
                            const p0 = [];
                            if (br0RC?.medianRent) p0.push(`$${br0RC.medianRent.toLocaleString()}/mo market`);
                            if (fmr0) p0.push(`$${fmr0.toLocaleString()}/mo HUD floor`);
                            if (br0RC?.medianSqft) p0.push(`~${br0RC.medianSqft.toLocaleString()} SF`);
                            if (br0RC?.totalListings) p0.push(`${br0RC.totalListings} active listings`);
                            br0Bullet = `Studio: ${p0.join(' · ')}`;
                          }

                          // For SFH: show only the tier matching actual bedrooms (or closest available).
                          // For non-SFH: show 1BR and 2BR as before.
                          let br1Bullet = null;
                          let br2Bullet = null;
                          let br3Bullet = null;

                          if (isSFH && actualBedrooms !== null) {
                            // Known SFH + known bedroom count: show only the matching tier
                            const matchBr = actualBedrooms <= 1 ? 1 : actualBedrooms === 2 ? 2 : 3;
                            const matchRC = matchBr === 1 ? br1RC : matchBr === 2 ? br2RC : br3RC;
                            const matchFmr = matchBr === 1 ? fmr1 : matchBr === 2 ? fmr2 : fmr3;
                            if (matchRC?.medianRent || matchFmr) {
                              const p = [];
                              if (matchRC?.medianRent) p.push(`$${matchRC.medianRent.toLocaleString()}/mo market`);
                              if (matchFmr) p.push(`$${matchFmr.toLocaleString()}/mo HUD floor`);
                              if (matchRC?.medianSqft) p.push(`~${matchRC.medianSqft.toLocaleString()} SF`);
                              if (matchRC?.totalListings) p.push(`${matchRC.totalListings} active listings`);
                              const label = matchBr === 1 ? '1BR' : matchBr === 2 ? '2BR' : '3BR+';
                              if (matchBr === 1) br1Bullet = `${label} (whole home): ${p.join(' · ')}`;
                              else if (matchBr === 2) br2Bullet = `${label} (whole home): ${p.join(' · ')}`;
                              else br3Bullet = `${label} (whole home): ${p.join(' · ')}`;
                            }
                          } else {
                            // Non-SFH, or SFH with unknown bedroom count: show 1BR, 2BR, 3BR
                            // (for SFH with unknown bedrooms: "(whole home)" suffix still applied)
                            const whSuffix = isSFH ? ' (whole home)' : '';
                            if (br1RC?.medianRent || fmr1) {
                              const p = [];
                              if (br1RC?.medianRent) p.push(`$${br1RC.medianRent.toLocaleString()}/mo market`);
                              if (fmr1) p.push(`$${fmr1.toLocaleString()}/mo HUD floor`);
                              if (br1RC?.medianSqft) p.push(`~${br1RC.medianSqft.toLocaleString()} SF`);
                              if (br1RC?.totalListings) p.push(`${br1RC.totalListings} active listings`);
                              br1Bullet = `1BR${whSuffix}: ${p.join(' · ')}`;
                            }
                            if (br2RC?.medianRent || fmr2) {
                              const p = [];
                              if (br2RC?.medianRent) p.push(`$${br2RC.medianRent.toLocaleString()}/mo market`);
                              if (fmr2) p.push(`$${fmr2.toLocaleString()}/mo HUD floor`);
                              if (br2RC?.medianSqft) p.push(`~${br2RC.medianSqft.toLocaleString()} SF`);
                              if (br2RC?.totalListings) p.push(`${br2RC.totalListings} active listings`);
                              if (br2RC?.medianRent && br2RC?.medianSqft) {
                                const psfMo = (br2RC.medianRent / br2RC.medianSqft).toFixed(2);
                                p.push(`$${psfMo}/SF/mo`);
                              }
                              br2Bullet = `2BR${whSuffix}: ${p.join(' · ')}`;
                            }
                            if ((isSFH || compInferredBedroomsPerUnit === 3) && (br3RC?.medianRent || fmr3)) {
                              const p = [];
                              if (br3RC?.medianRent) p.push(`$${br3RC.medianRent.toLocaleString()}/mo market`);
                              if (fmr3) p.push(`$${fmr3.toLocaleString()}/mo HUD floor`);
                              if (br3RC?.medianSqft) p.push(`~${br3RC.medianSqft.toLocaleString()} SF`);
                              if (br3RC?.totalListings) p.push(`${br3RC.totalListings} active listings`);
                              br3Bullet = `3BR+${whSuffix}: ${p.join(' · ')}`;
                            }
                          }

                          // --- ADU bullet ---
                          // ADU counts toward total FAR — if property already exceeds FAR, it is NOT as-of-right
                          let aduBullet: string | null = null;
                          if (facts?.aduZone) {
                            const aduZone = facts.aduZone as string;
                            const aduType = zoningInfo?.residentialAllowed
                              ? 'coach house (detached), interior conversion, or addition ADU'
                              : 'interior conversion or addition ADU';
                            if (isExceedsFAR) {
                              // Property exceeds FAR — ADU addition counts toward FAR so needs a variance first
                              const eligibleBy = aduZone === 'Zoning-Eligible' ? 'by Zoning' : `— ${aduZone} RS Allowed Area`;
                              const farPct = farUtilization?.toFixed(0) ?? (currentFAR && maxFAR ? (currentFAR / maxFAR * 100).toFixed(0) : null);
                              aduBullet = `ADU Eligible ${eligibleBy} — NOT as-of-right: FAR exception required (at ${farPct ?? '?'}%, exceeds ${maxFAR} limit; ADU counts toward total FAR)`;
                            } else if (aduZone === 'Zoning-Eligible') {
                              aduBullet = `ADU Eligible by Zoning — ${aduType} permitted as-of-right (max ~700 SF or 33% of lot coverage)`;
                            } else {
                              aduBullet = `ADU Eligible — ${aduZone} RS Allowed Area — ${aduType} permitted (max ~700 SF or 33% of lot coverage)`;
                            }
                          }

                          // --- STR bullet: for SFH match the actual bedroom tier; for others show 1BR+2BR ---
                          let airbnbBullet = null;
                          if (airbnbData?.entireHome?.bedroomBreakdown?.length > 0) {
                            const ab1 = airbnbData.entireHome.bedroomBreakdown.find((b: any) => /^1\s*bed/i.test(b.label));
                            const ab2 = airbnbData.entireHome.bedroomBreakdown.find((b: any) => /^2\s*bed/i.test(b.label));
                            const ab3 = airbnbData.entireHome.bedroomBreakdown.find((b: any) => /^3\s*bed/i.test(b.label));
                            const ab4plus = airbnbData.entireHome.bedroomBreakdown.find((b: any) => /^4\s*bed|^5\s*bed|^6\s*bed/i.test(b.label));

                            if (isSFH && actualBedrooms !== null) {
                              // Show only the tier matching the actual home's bedroom count
                              const abMatch = actualBedrooms <= 1 ? ab1 : actualBedrooms === 2 ? ab2 : actualBedrooms === 3 ? ab3 : (ab4plus ?? ab3);
                              const abFallback = abMatch ?? ab2 ?? ab1;
                              const occ = abFallback?.avgOccupancyPct ?? null;
                              const strParts = [];
                              if (occ) strParts.push(`${occ}% occupancy`);
                              if (abFallback?.avgListedPrice) {
                                const annual = occ ? `~$${Math.round(abFallback.avgListedPrice * (occ / 100) * 365).toLocaleString()}/yr` : null;
                                const brLabel = actualBedrooms <= 1 ? '1BR' : actualBedrooms === 2 ? '2BR' : actualBedrooms === 3 ? '3BR' : `${actualBedrooms}BR`;
                                strParts.push(`${brLabel} whole-home $${abFallback.avgListedPrice}/nt${annual ? ` (${annual})` : ''}`);
                              }
                              if (strParts.length > 0) {
                                airbnbBullet = `STR (${facts?.communityArea ?? 'neighborhood'}): ${strParts.join(' · ')}`;
                              }
                            } else {
                              // Non-SFH or unknown: show 1BR + 2BR as before
                              const occ = ab1?.avgOccupancyPct ?? ab2?.avgOccupancyPct ?? null;
                              const strParts = [];
                              if (occ) strParts.push(`${occ}% occupancy`);
                              if (ab1?.avgListedPrice) {
                                const annual = occ ? `~$${Math.round(ab1.avgListedPrice * (occ / 100) * 365).toLocaleString()}/yr` : null;
                                strParts.push(`1BR $${ab1.avgListedPrice}/nt${annual ? ` (${annual})` : ''}`);
                              }
                              if (ab2?.avgListedPrice) {
                                const annual = occ ? `~$${Math.round(ab2.avgListedPrice * (occ / 100) * 365).toLocaleString()}/yr` : null;
                                strParts.push(`2BR $${ab2.avgListedPrice}/nt${annual ? ` (${annual})` : ''}`);
                              }
                              if (strParts.length > 1) {
                                airbnbBullet = `STR (${facts?.communityArea ?? 'neighborhood'}): ${strParts.join(' · ')}`;
                              }
                            }
                          }

                          const hasBullets = farBullet || unitBullet || aduBullet || br0Bullet || br1Bullet || br2Bullet || br3Bullet || airbnbBullet;
                          if (!hasBullets) return null;

                          function devBold(s: string) {
                            const di = s.indexOf(' — ');
                            const ci = s.indexOf(': ');
                            if (di > -1) return <span><b>{s.slice(0, di)}</b>{s.slice(di)}</span>;
                            if (ci > -1) return <span><b>{s.slice(0, ci)}</b>{s.slice(ci)}</span>;
                            return <span>{s}</span>;
                          }

                          // Favorability per bullet (two-sided for over-built — never collapsed)
                          const farFavor = farStatus === 'overbuilt' ? 'b' : farStatus === 'maxed' ? 'c' : 'g';
                          const aduFavor = aduBullet ? (isExceedsFAR ? 'c' : 'g') : 'n';
                          const headline = farStatus === 'overbuilt'
                            ? 'Over the zoning limit, but the existing density is grandfathered.'
                            : farStatus === 'maxed'
                              ? 'Built to the zoning ceiling — expansion would need a variance.'
                              : isVacantLand
                                ? 'Vacant lot with buildable capacity under current zoning.'
                                : farStatus === 'underbuilt'
                                  ? 'Room to build under current zoning.'
                                  : 'Development snapshot from zoning and market data.';

                          // Rental-economics reference cards (bind to same data as Rental Market below)
                          const rc1 = br1RC ?? null;
                          const rc2 = br2RC ?? null;
                          const ab1c = airbnbData?.entireHome?.bedroomBreakdown?.find((b: any) => /^1\s*bed/i.test(b.label)) ?? null;
                          const ab2c = airbnbData?.entireHome?.bedroomBreakdown?.find((b: any) => /^2\s*bed/i.test(b.label)) ?? null;

                          return (
                            <>
                            <div className="crm-take" data-testid="dev-potential-takeaway">
                              <div className="crm-takeh">
                                <svg viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.5.4.8 1 .9 1.6l.1.7h6l.1-.7c.1-.6.4-1.2.9-1.6A7 7 0 0 0 12 2z"/></svg>
                                Takeaway
                              </div>
                              <div className="crm-taket">{headline}</div>
                              <div className="crm-conn">
                              {farBullet && (
                                <div className={`crm-cn ${farFavor}`} data-testid="dev-takeaway-far">
                                  <span className="dt" /><span className="txt">{devBold(farBullet)}</span>{renderJump('far-analysis')}
                                </div>
                              )}
                              {farStatus === 'overbuilt' && buildingSqFt > 0 && (
                                <div className="crm-cn g" data-testid="dev-takeaway-grandfathered">
                                  <span className="dt" /><span className="txt"><b>Grandfathered density is an asset</b> — the existing {buildingSqFt.toLocaleString()} SF could not be rebuilt at this size under today's zoning.</span>{renderJump('far-analysis')}
                                </div>
                              )}
                              {farStatus === 'overbuilt' && (
                                <div className="crm-cn c" data-testid="dev-takeaway-variance">
                                  <span className="dt" /><span className="txt"><b>Expansion requires a variance</b> — additions are restricted while the building exceeds the FAR limit.</span>{renderJump('far-analysis')}
                                </div>
                              )}
                              {(landmarkData?.colorTag === 'Red' || landmarkData?.colorTag === 'Orange') && (
                                <div className="crm-cn c" data-testid="dev-takeaway-demolition-hold">
                                  <span className="dt" /><span className="txt"><b>A demolition permit here is held 90 days</b> under Municipal Code §14A-4-407.6.</span>
                                </div>
                              )}
                              {unitBullet && (
                                <div className="crm-cn n" data-testid="dev-takeaway-units">
                                  <span className="dt" />{devBold(unitBullet)}
                                </div>
                              )}
                              {aduBullet && (
                                <div className={`crm-cn ${aduFavor}`} data-testid="dev-takeaway-adu">
                                  <span className="dt" />{devBold(aduBullet)}
                                </div>
                              )}
                              {(br0Bullet || br1Bullet || br2Bullet || br3Bullet) && (
                                <div className="crm-cn n" data-testid="dev-takeaway-ltr">
                                  <span className="dt" />
                                  <div className="txt">
                                    <b>Long-Term Rental{isSFH ? ' (as single-family home)' : ''}</b>
                                    <ul className="mt-0.5 space-y-0.5">
                                      {br0Bullet && (() => { const isMatch = compInferredBedroomsPerUnit === 0; return (
                                        <li className={`flex items-start gap-2 ${isMatch ? 'font-semibold' : ''}`} data-testid="dev-takeaway-studio">
                                          <span className={`mt-0.5 shrink-0 ${isMatch ? 'br-star' : 'text-muted-foreground'}`}>{isMatch ? '★' : '–'}</span>
                                          {devBold(br0Bullet)}
                                        </li>
                                      ); })()}
                                      {br1Bullet && (() => { const isMatch = compInferredBedroomsPerUnit === 1; return (
                                        <li className={`flex items-start gap-2 ${isMatch ? 'font-semibold' : ''}`} data-testid="dev-takeaway-1br">
                                          <span className={`mt-0.5 shrink-0 ${isMatch ? 'br-star' : 'text-muted-foreground'}`}>{isMatch ? '★' : '–'}</span>
                                          {devBold(br1Bullet)}
                                        </li>
                                      ); })()}
                                      {br2Bullet && (() => { const isMatch = compInferredBedroomsPerUnit === 2; return (
                                        <li className={`flex items-start gap-2 ${isMatch ? 'font-semibold' : ''}`} data-testid="dev-takeaway-2br">
                                          <span className={`mt-0.5 shrink-0 ${isMatch ? 'br-star' : 'text-muted-foreground'}`}>{isMatch ? '★' : '–'}</span>
                                          {devBold(br2Bullet)}
                                        </li>
                                      ); })()}
                                      {br3Bullet && (() => { const isMatch = compInferredBedroomsPerUnit === 3; return (
                                        <li className={`flex items-start gap-2 ${isMatch ? 'font-semibold' : ''}`} data-testid="dev-takeaway-3br">
                                          <span className={`mt-0.5 shrink-0 ${isMatch ? 'br-star' : 'text-muted-foreground'}`}>{isMatch ? '★' : '–'}</span>
                                          {devBold(br3Bullet)}
                                        </li>
                                      ); })()}
                                    </ul>
                                  </div>
                                  {renderJump('section-rentcast')}
                                </div>
                              )}
                              {airbnbBullet && (
                                <div className="crm-cn n" data-testid="dev-takeaway-airbnb">
                                  <span className="dt" /><span className="txt">{devBold(airbnbBullet)}</span>{renderJump('section-airbnb')}
                                </div>
                              )}
                              {loopnetData && loopnetData.count > 0 && (() => {
                                const n = loopnetData.count;
                                const price = loopnetData.avgPricePerSqFtYear ? `avg $${loopnetData.avgPricePerSqFtYear}/sf/yr` : null;
                                const corr = loopnetData.corridorListingCount > 0 ? `${loopnetData.corridorListingCount} on corridor` : null;
                                const parts = [price, corr].filter(Boolean);
                                return (
                                  <div className="crm-cn n" data-testid="dev-takeaway-loopnet">
                                    <span className="dt" />
                                    <span>
                                      <b>{n} commercial lease{n !== 1 ? 's' : ''} nearby</b> (LoopNet){parts.length > 0 ? `: ${parts.join(' · ')}` : ''}
                                    </span>
                                  </div>
                                );
                              })()}
                              {isLoadingLoopnet && shouldFetchCrexi && (
                                <div className="crm-cn n" data-testid="dev-takeaway-loopnet-loading">
                                  <span className="dt" />
                                  <span>Searching commercial leases nearby…</span>
                                </div>
                              )}
                              </div>
                            </div>

                            {/* Rental Economics — reference cards (detail lives in Rental Market below) */}
                            {((rc1?.medianRent || rc2?.medianRent || fmr1 || fmr2) || (ab1c?.avgListedPrice || ab2c?.avgListedPrice)) && (
                              <>
                              <div className="dvp-rehd">Rental Economics <span>· detail in Rental Market below</span></div>
                              <div className="dvp-recards" data-testid="dev-rental-economics">
                                {(rc1?.medianRent || rc2?.medianRent || fmr1 || fmr2) && (() => {
                                  const counts = [rc1?.totalListings, rc2?.totalListings].filter((n: any) => n > 0);
                                  return (
                                  <div className="dvp-recard" data-testid="recard-ltr">
                                    <div className="top">
                                      <span className="ic"><Home /></span>
                                      <span className="ml">Long-Term Rental</span>
                                    </div>
                                    {(rc1?.medianRent || fmr1) && (
                                      <div className="dvp-rerow">
                                        <span className="u">1 Bedroom {rc1?.medianSqft ? <small>· ~{rc1.medianSqft.toLocaleString()} SF</small> : fmr1 ? <small>· HUD floor ${fmr1.toLocaleString()}</small> : null}</span>
                                        <span className="val">{rc1?.medianRent ? <>${rc1.medianRent.toLocaleString()}<small> /mo</small></> : <>${fmr1!.toLocaleString()}<small> /mo HUD</small></>}</span>
                                      </div>
                                    )}
                                    {(rc2?.medianRent || fmr2) && (
                                      <div className="dvp-rerow">
                                        <span className="u">2 Bedroom {rc2?.medianSqft ? <small>· ~{rc2.medianSqft.toLocaleString()} SF</small> : fmr2 ? <small>· HUD floor ${fmr2.toLocaleString()}</small> : null}</span>
                                        <span className="val">{rc2?.medianRent ? <>${rc2.medianRent.toLocaleString()}<small> /mo</small></> : <>${fmr2!.toLocaleString()}<small> /mo HUD</small></>}</span>
                                      </div>
                                    )}
                                    <div className="extra">
                                      {(rc1?.medianRent || rc2?.medianRent)
                                        ? <>Market rate{counts.length > 0 ? ` · ${counts.join(' & ')} active listings` : ''}</>
                                        : 'HUD FMR floor · no live listings'}
                                    </div>
                                  </div>
                                  );
                                })()}
                                {(ab1c?.avgListedPrice || ab2c?.avgListedPrice) && (() => {
                                  const annual = (c: any) => c?.avgListedPrice && c?.avgOccupancyPct
                                    ? Math.round(c.avgListedPrice * 365 * (c.avgOccupancyPct / 100)) : null;
                                  const occ = airbnbData?.entireHome?.avgOccupancyPct ?? ab1c?.avgOccupancyPct ?? ab2c?.avgOccupancyPct;
                                  const area = facts?.communityArea ?? null;
                                  const extra = [occ ? `${occ}% occupancy` : null, area].filter(Boolean).join(' · ');
                                  return (
                                  <div className="dvp-recard" data-testid="recard-str">
                                    <div className="top">
                                      <span className="ic"><Calendar /></span>
                                      <span className="ml">Short-Term Rental · STR</span>
                                    </div>
                                    {ab1c?.avgListedPrice && (
                                      <div className="dvp-rerow">
                                        <span className="u">1 Bedroom <small>· ${ab1c.avgListedPrice}/nt</small></span>
                                        <span className="val">{annual(ab1c) ? <>~${annual(ab1c)!.toLocaleString()}<small> /yr</small></> : <>${ab1c.avgListedPrice}<small> /nt</small></>}</span>
                                      </div>
                                    )}
                                    {ab2c?.avgListedPrice && (
                                      <div className="dvp-rerow">
                                        <span className="u">2 Bedroom <small>· ${ab2c.avgListedPrice}/nt</small></span>
                                        <span className="val">{annual(ab2c) ? <>~${annual(ab2c)!.toLocaleString()}<small> /yr</small></> : <>${ab2c.avgListedPrice}<small> /nt</small></>}</span>
                                      </div>
                                    )}
                                    {extra && <div className="extra">{extra}</div>}
                                  </div>
                                  );
                                })()}
                              </div>
                              </>
                            )}
                            </>
                          );
                        })()}

                        {/* FAR Analysis Subsection */}
                        {(currentFAR !== null || maxFAR !== null) && (
                          <Collapsible id="far-analysis" open={isFarAnalysisOpen} onOpenChange={setIsFarAnalysisOpen}>
                            <CollapsibleTrigger asChild>
                              <div className="flex items-center justify-between cursor-pointer py-2 px-3 rounded-lg hover-elevate" data-testid="trigger-far-analysis">
                                <div className="flex items-center gap-2">
                                  <BarChart3 className="w-4 h-4 text-[#2b3a9e]" />
                                  <h4 className="font-jbmono text-[11px] font-bold uppercase tracking-[0.14em] text-[#565651]">FAR Analysis</h4>
                                </div>
                                <div className="flex items-center gap-2">
                                  {!isFarAnalysisOpen && (
                                    <div className="flex flex-wrap gap-1.5">
                                      {isVacantLand && (
                                        <Badge variant="outline" className="text-xs font-semibold border-blue-400 text-blue-700 bg-blue-50">
                                          Vacant Land
                                        </Badge>
                                      )}
                                      {farStatus === 'underbuilt' && !isVacantLand && (
                                        <Badge className="text-xs bg-green-600 text-white border-green-600">
                                          Under-Built ({farUtilization?.toFixed(0)}%)
                                        </Badge>
                                      )}
                                      {farStatus === 'maxed' && (
                                        <Badge className="text-xs bg-amber-500 text-white border-amber-500">
                                          Maxed ({farUtilization?.toFixed(0)}%)
                                        </Badge>
                                      )}
                                      {farStatus === 'overbuilt' && (
                                        <Badge className="text-xs bg-red-600 text-white border-red-600">
                                          Over-Built ({farUtilization?.toFixed(0)}%)
                                        </Badge>
                                      )}
                                      {currentFAR !== null && !isVacantLand && (
                                        <Badge variant="outline" className="text-xs">
                                          FAR: {currentFAR.toFixed(2)}/{maxFAR || '?'}
                                        </Badge>
                                      )}
                                      {additionalSqFt > 0 && (
                                        <Badge variant="outline" className="text-xs">
                                          {isVacantLand ? '' : '+'}{additionalSqFt.toLocaleString()} sq ft
                                        </Badge>
                                      )}
                                    </div>
                                  )}
                                  <span className="text-muted-foreground text-sm">{isFarAnalysisOpen ? '▼' : '▶'}</span>
                                </div>
                              </div>
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                              <div className="px-4 space-y-3 pt-2">
                        {currentFAR !== null && maxFAR !== null && (
                          <div className="space-y-3">
                            {(() => {
                              const calloutTone = farStatus === 'underbuilt' ? 'good' : farStatus === 'maxed' ? 'caution' : '';
                              return (
                            <div className={`dvp-callout ${calloutTone}`} data-testid="panel-far-status">
                              <span className="ic">
                                {farStatus === 'underbuilt' ? <TrendingUp /> : <AlertTriangle />}
                              </span>
                              <div>
                                <div className="h">
                                  {farStatus === 'underbuilt' && (isVacantLand ? 'Vacant Land — Full FAR Available to Build' : 'Under-Built — Development Potential Available')}
                                  {farStatus === 'maxed' && 'Maxed Out — At or Near Zoning Limit'}
                                  {farStatus === 'overbuilt' && 'Over-Built — Exceeds Current Zoning (Legal Non-Conforming)'}
                                </div>
                                <div className="s">
                                  {farStatus === 'underbuilt' && isVacantLand && `This is a vacant lot with no existing structure. Under the current zoning${maxFAR ? ` (max FAR ${maxFAR})` : ''}, up to ${additionalSqFt > 0 ? additionalSqFt.toLocaleString() + ' sq ft' : 'the full FAR allowance'} of floor area can be built.`}
                                  {farStatus === 'underbuilt' && !isVacantLand && `This property uses ${farUtilization?.toFixed(0)}% of its allowed floor area. There is room to expand or build additional square footage under current zoning.`}
                                  {farStatus === 'maxed' && `This property uses ${farUtilization?.toFixed(0)}% of its allowed floor area. Any significant expansion would likely require a zoning variance.`}
                                  {farStatus === 'overbuilt' && `This property uses ${farUtilization?.toFixed(0)}% of its allowed floor area, exceeding the zoning limit. It is likely a legal non-conforming structure (grandfathered). Expansion is generally not permitted without a variance.`}
                                </div>
                              </div>
                            </div>
                              );
                            })()}

                            {/* FAR utilization bar — two segments: built (indigo) + available headroom (green); overbuilt shows amber over-limit segment. Capacity measure — never a good/bad position gradient. */}
                            {(() => {
                              const util = farUtilization || 0;
                              const isOver = currentFAR > maxFAR;
                              // Under/at-limit: track = 0→zoning limit; built + green headroom fill it.
                              // Overbuilt: track = 0→built; indigo up to the limit, amber for the over-limit portion.
                              const limPct = isOver ? (maxFAR / currentFAR) * 100 : 100;
                              const builtPct = isOver ? limPct : Math.min(util, 100);
                              const headPct = isOver ? 0 : Math.max(0, 100 - builtPct);
                              return (
                                <div className="dvp-ubar-wrap" data-testid="bar-far-utilization">
                                  <div className="dvp-utop">
                                    <span className="l">FAR Utilization</span>
                                    <span className={`v${isOver ? ' over' : ''}`}>{util.toFixed(1).replace(/\.0$/, '')}%</span>
                                  </div>
                                  <div className="dvp-ubar">
                                    {builtPct > 0.5 && <i className="built" style={{ width: `${builtPct}%` }} />}
                                    {!isOver && headPct > 0.5 && <i className="head" style={{ width: `${headPct}%` }} />}
                                    {isOver && <i className="over" style={{ width: `${100 - limPct}%` }} />}
                                  </div>
                                  <div className="dvp-ulabs">
                                    <span>0</span>
                                    <span className="limlab">{isOver ? `Zoning limit · FAR ${maxFAR}` : `Built · FAR ${currentFAR.toFixed(2)}`}</span>
                                    <span>{isOver ? `Built · FAR ${currentFAR.toFixed(2)}` : `Zoning limit · FAR ${maxFAR}`}</span>
                                  </div>
                                  <div className="dvp-uleg">
                                    <span className="lg"><span className="sw" style={{ background: 'var(--indigo)' }} />Built <b>FAR {currentFAR.toFixed(2)}</b></span>
                                    {!isOver && headPct > 0.5 && (
                                      <span className="lg"><span className="sw" style={{ background: '#5aa15f' }} />Available headroom <b>+{(maxFAR - currentFAR).toFixed(2)} FAR{additionalSqFt > 0 ? ` · +${additionalSqFt.toLocaleString()} sq ft` : ''}</b></span>
                                    )}
                                    {isOver && (
                                      <span className="lg"><span className="sw" style={{ background: 'var(--caution)' }} />Over limit <b>+{(currentFAR - maxFAR).toFixed(2)} FAR</b></span>
                                    )}
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Key Metrics Grid */}
                            <div className="dvp-kpis">
                              <div className={`dvp-kpi${farStatus === 'overbuilt' ? ' flag' : ''}`} data-testid="metric-current-far">
                                <p className="l">Current FAR</p>
                                <p className="n">{currentFAR.toFixed(2)}</p>
                              </div>
                              <div className="dvp-kpi" data-testid="metric-max-far">
                                <p className="l">Max Allowed FAR</p>
                                <p className="n">{maxFAR}</p>
                              </div>
                              <div className="dvp-kpi" data-testid="metric-building-sqft">
                                <p className="l">Existing Building</p>
                                {isVacantLand
                                  ? <p className="n"><small>Vacant / No Building</small></p>
                                  : <p className="n">{buildingSqFt.toLocaleString()} <small>sq ft</small></p>
                                }
                              </div>
                              {additionalSqFt > 0 ? (
                                <div className="dvp-kpi hi" data-testid="metric-additional-sqft">
                                  <p className="l">{isVacantLand ? 'Max Buildable' : 'Additional Buildable'}</p>
                                  <p className="n">{isVacantLand ? '' : '+'}{additionalSqFt.toLocaleString()} <small>sq ft</small></p>
                                </div>
                              ) : (
                                <div className="dvp-kpi" data-testid="metric-lot-sqft">
                                  <p className="l">Lot Size</p>
                                  <p className="n">{landSqFt.toLocaleString()} <small>sq ft</small></p>
                                </div>
                              )}
                            </div>

                            {/* Additional capacity details for under-built */}
                            {farStatus === 'underbuilt' && additionalSqFt > 0 && (
                              <div className="p-3 rounded-lg bg-secondary border border-border" data-testid="panel-additional-capacity">
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                                  <div>
                                    <span className="text-muted-foreground">Remaining FAR:</span>
                                    <span className="ml-2 font-medium text-muted-foreground">{remainingFAR?.toFixed(2)}</span>
                                  </div>
                                  <div>
                                    <span className="text-muted-foreground">Max total building:</span>
                                    <span className="ml-2 font-medium">{Math.floor(maxFAR * landSqFt).toLocaleString()} sq ft</span>
                                  </div>
                                  {maxHeightStr && (
                                    <div>
                                      <span className="text-muted-foreground">Max height:</span>
                                      <span className="ml-2 font-medium">{maxHeightStr}</span>
                                    </div>
                                  )}
                                  <div>
                                    <span className="text-muted-foreground">Lot size:</span>
                                    <span className="ml-2 font-medium">{landSqFt.toLocaleString()} sq ft</span>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Co-parcel lot note — shown when lot sizes are combined */}
                            {coParcelLandSqFt > 0 && (
                              <div className="flex items-start gap-1.5 text-xs text-muted-foreground px-1">
                                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>
                                  {primaryLandSqFt > 0
                                    ? <>Lot size combines {primaryLandSqFt.toLocaleString()} sq ft (primary) + {coParcelLandSqFt.toLocaleString()} sq ft ({coParcelAddress}) = <span className="font-semibold text-foreground">{landSqFt.toLocaleString()} sq ft total</span>. FAR calculated on combined parcel area.</>
                                    : <>Lot size sourced from co-parcel {coParcelAddress}: <span className="font-semibold text-foreground">{coParcelLandSqFt.toLocaleString()} sq ft</span>. Primary parcel lot area not available in Assessor data.</>
                                  }
                                </span>
                              </div>
                            )}
                          </div>
                        )}

                        {(currentFAR !== null || maxFAR !== null) && (
                          <div className="p-3 rounded-lg bg-secondary border border-border space-y-2" data-testid="panel-far-clarifications">
                            <div className="flex items-center gap-1.5 mb-1">
                              <Info className="w-3.5 h-3.5 text-foreground" />
                              <span className="text-xs font-semibold text-foreground">What Counts Toward FAR</span>
                            </div>
                            <div className="space-y-1.5 text-xs text-muted-foreground">
                              <div className="flex items-start gap-1.5">
                                <span className="far-rule-out font-bold mt-0.5">✗</span>
                                <span><span className="font-medium">Basements</span> where the ceiling height is 4 ft or less above ground elevation do not count toward FAR.</span>
                              </div>
                              <div className="flex items-start gap-1.5">
                                <span className="far-rule-out font-bold mt-0.5">✗</span>
                                <div>
                                  <span><span className="font-medium">Pilot houses / dog houses</span> that are 33% or less of the roof area do not count toward FAR.</span>
                                  {buildingSqFt > 0 && currentStories && currentStories > 0 && (
                                    <div className="mt-1 pl-2 border-l-2 border-blue-300 text-xs text-foreground">
                                      Approx. roof area: {Math.round(buildingSqFt / currentStories).toLocaleString()} sq ft ({buildingSqFt.toLocaleString()} ÷ {currentStories} stories)
                                      <span className="mx-1">→</span>
                                      Max pilot house: <span className="font-semibold">{Math.round((buildingSqFt / currentStories) * 0.33).toLocaleString()} sq ft</span> (33%)
                                    </div>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-start gap-1.5">
                                <span className="far-rule-in font-bold mt-0.5">✓</span>
                                <span><span className="font-medium">Garages and ADU spaces</span> count toward total FAR as-is.</span>
                              </div>
                              <div className="mt-1.5 pt-1.5 border-t border-border text-xs text-foreground italic">
                                For exceptions or variances to these rules, consult a zoning attorney.
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Partial data - only zoning FAR available */}
                        {currentFAR === null && maxFAR !== null && (
                          <div className="p-4 rounded-lg bg-muted border border-border">
                            <p className="text-sm text-muted-foreground mb-2">
                              Zoning allows a maximum FAR of <span className="font-semibold">{maxFAR}</span>
                              {maxFeet && <> with a height limit of <span className="font-semibold">{maxHeightStr}</span></>}.
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Enter building and lot square footage in Property Details to calculate FAR utilization.
                            </p>
                          </div>
                        )}

                        {/* Partial data - only property data available */}
                        {currentFAR !== null && maxFAR === null && (
                          <div className="p-4 rounded-lg bg-muted border border-border">
                            <p className="text-sm text-muted-foreground">
                              Current FAR: <span className="font-semibold">{currentFAR.toFixed(2)}</span> ({buildingSqFt.toLocaleString()} sq ft building on {landSqFt.toLocaleString()} sq ft lot).
                              Zoning max FAR data is not available for this zoning classification.
                            </p>
                          </div>
                        )}

                              </div>
                            </CollapsibleContent>
                          </Collapsible>
                        )}

                        {/* Fair Market Rent Subsection */}
                        {facts?.zipCode && fmrData && (
                          <Collapsible open={isFmrSubsectionOpen} onOpenChange={setIsFmrSubsectionOpen}>
                            <CollapsibleTrigger asChild>
                              <div className="flex items-center justify-between cursor-pointer py-2 px-3 rounded-lg hover-elevate" data-testid="trigger-fmr-subsection">
                                <div className="flex items-center gap-2">
                                  <Home className="w-4 h-4 text-[#2b3a9e]" />
                                  <h4 className="font-jbmono text-[11px] font-bold uppercase tracking-[0.14em] text-[#565651]">Fair Market Rent (HUD FY2026)</h4>
                                </div>
                                <div className="flex items-center gap-2">
                                  {!isFmrSubsectionOpen && (
                                    <div className="flex flex-wrap gap-1.5">
                                      <Badge variant="outline" className="text-xs" data-testid="badge-fmr-collapsed-2br">
                                        2BR: ${fmrData.rents.twoBed.toLocaleString()}/mo
                                      </Badge>
                                      {fmrData.ranking && (
                                        <Badge variant={fmrData.ranking.rank <= 10 ? 'default' : 'secondary'} className="text-xs">
                                          #{fmrData.ranking.rank} of {fmrData.ranking.total}
                                        </Badge>
                                      )}
                                    </div>
                                  )}
                                  <span className="text-muted-foreground text-sm">{isFmrSubsectionOpen ? '▼' : '▶'}</span>
                                </div>
                              </div>
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                            <div className="px-4 space-y-3 pt-2">
                              <div className="flex items-center gap-2">
                                <Badge variant="outline" className="text-xs" data-testid="badge-fmr-zip">
                                  ZIP: {fmrData.zipCode}
                                </Badge>
                                <Badge variant="outline" className="text-xs" data-testid="badge-fmr-fy">
                                  FY{fmrData.fiscalYear}
                                </Badge>
                                {fmrData.ranking && (
                                  <Badge variant={fmrData.ranking.rank <= 10 ? 'default' : 'secondary'} className="text-xs" data-testid="badge-fmr-rank">
                                    #{fmrData.ranking.rank} of {fmrData.ranking.total} ZIPs
                                  </Badge>
                                )}
                              </div>

                              <div className="market-fmr-tiles">
                                {[
                                  { label: 'Efficiency', value: fmrData.rents.efficiency, testId: 'fmr-efficiency' },
                                  { label: '1 Bedroom', value: fmrData.rents.oneBed, testId: 'fmr-1bed' },
                                  { label: '2 Bedroom', value: fmrData.rents.twoBed, testId: 'fmr-2bed' },
                                  { label: '3 Bedroom', value: fmrData.rents.threeBed, testId: 'fmr-3bed' },
                                  { label: '4 Bedroom', value: fmrData.rents.fourBed, testId: 'fmr-4bed' },
                                ].map(item => (
                                  <div key={item.testId} className="market-fmr-tile" data-testid={`card-${item.testId}`}>
                                    <p className="market-fmr-label">{item.label}</p>
                                    <p className="market-fmr-value" data-testid={`text-${item.testId}`}>
                                      ${item.value.toLocaleString()}
                                    </p>
                                    <p className="market-fmr-unit">/month</p>
                                  </div>
                                ))}
                              </div>

                              {fmrData.cityStats && (() => {
                                const { min, max, median } = fmrData.cityStats;
                                const rent = fmrData.rents.twoBed;
                                const range = max - min;
                                if (range <= 0) return null;
                                const zipPct = Math.min(Math.max(((rent - min) / range) * 100, 0), 100);
                                const medianPct = Math.min(Math.max(((median - min) / range) * 100, 0), 100);
                                const pctDiff = Math.round(((rent - median) / median) * 100);
                                const state: 'good' | 'bad' | 'neu' = pctDiff >= 3 ? 'good' : pctDiff <= -3 ? 'bad' : 'neu';
                                const labelPct = Math.min(Math.max(zipPct, 8), 92);
                                const verdict = state === 'good'
                                  ? `▲ +${pctDiff}% above city median`
                                  : state === 'bad'
                                  ? `▼ −${Math.abs(pctDiff)}% below city median`
                                  : '● At city median · average';
                                const reading = state === 'good'
                                  ? <>This ZIP's 2-bedroom FMR sits <b>{pctDiff}% above the Chicago median</b> — a higher conservative rent baseline, favorable for underwriting downside.</>
                                  : state === 'bad'
                                  ? <>This ZIP's 2-bedroom FMR is <b>{Math.abs(pctDiff)}% below the Chicago median</b> — a lower rent baseline; income assumptions should stay conservative.</>
                                  : <>This ZIP's 2-bedroom FMR is <b>right at the Chicago median</b> — a typical rent baseline for the city.</>;
                                return (
                                  <div className="market-range" data-testid="panel-fmr-range">
                                    <div className="fmr-range-head">
                                      <p className="market-section-label">This ZIP vs Chicago · 2-bedroom</p>
                                      <span className={`fmr-verdict fmr-verdict-${state}`} data-testid="badge-fmr-verdict">{verdict}</span>
                                    </div>
                                    <div className="fmr-barwrap">
                                      <div className="fmr-track">
                                        <span className="fmr-zone fmr-zone-red" style={{ width: `${medianPct}%` }} />
                                        <span className="fmr-zone fmr-zone-green" style={{ width: `${100 - medianPct}%` }} />
                                      </div>
                                      <div className="fmr-med" style={{ left: `${medianPct}%` }} />
                                      <div className={`fmr-zip fmr-zip-${state}`} style={{ left: `${zipPct}%` }} />
                                      <div className={`fmr-zipdot fmr-zipdot-${state}`} style={{ left: `${zipPct}%` }} />
                                      <div className={`fmr-lab fmr-ziptop fmr-ziptop-${state}`} style={{ left: `${labelPct}%` }}>This ZIP <b>${rent.toLocaleString()}</b></div>
                                      <div className="fmr-lab fmr-medlab" style={{ left: `${medianPct}%`, ...(Math.abs(zipPct - medianPct) < 12 && zipPct >= medianPct ? { transform: 'translateX(-70%)' } : {}) }}>City median <b className="fmr-v">${median.toLocaleString()}</b><small>average</small></div>
                                      <div className="fmr-lab fmr-endmin">Min <b className="fmr-v">${min.toLocaleString()}</b></div>
                                      <div className="fmr-lab fmr-endmax">Max <b className="fmr-v">${max.toLocaleString()}</b></div>
                                    </div>
                                    <div className="fmr-read">{reading}</div>
                                  </div>
                                );
                              })()}

                              <div className="p-3 rounded-lg bg-secondary border border-border" data-testid="panel-fmr-clarification">
                                <div className="flex items-start gap-1.5">
                                  <Info className="w-3.5 h-3.5 text-foreground mt-0.5 flex-shrink-0" />
                                  <p className="text-xs text-muted-foreground">
                                    <span className="font-semibold text-foreground">Why FMR matters for underwriting:</span> HUD Fair Market Rent provides a standardized, conservative rent baseline, effectively serving as a worst-case revenue scenario. If a deal works at FMR levels, it signals strong downside protection and a compelling opportunity.
                                  </p>
                                </div>
                              </div>

                              <div className="text-xs text-muted-foreground pt-2 border-t flex items-start gap-1">
                                <Info className="w-3 h-3 mt-0.5 flex-shrink-0" />
                                <span>
                                  Source: HUD Small Area Fair Market Rents, FY2026. Rankings based on 2-bedroom rates across {fmrData.cityStats?.totalZips} Chicago ZIP codes.
                                </span>
                              </div>
                            </div>
                            </CollapsibleContent>
                          </Collapsible>
                        )}

                        {/* Real-Time Rental Data (RentCast) */}
                        {facts?.zipCode && (
                          <Collapsible id="section-rentcast" open={isRentcastOpen} onOpenChange={setIsRentcastOpen}>
                            <CollapsibleTrigger asChild>
                              <div className="flex items-center justify-between cursor-pointer py-2 px-3 rounded-lg hover-elevate" data-testid="trigger-rentcast-subsection">
                                <div className="flex items-center gap-2">
                                  <TrendingUp className="w-4 h-4 text-[#2b3a9e]" />
                                  <h4 className="font-jbmono text-[11px] font-bold uppercase tracking-[0.14em] text-[#565651]">Real-Time Rental Data</h4>
                                </div>
                                <div className="flex items-center gap-2">
                                  {!isRentcastOpen && (
                                    <div className="flex flex-wrap gap-1.5">
                                      {isLoadingRentcast ? (
                                        <Badge variant="secondary" className="text-xs">Loading...</Badge>
                                      ) : rentcastData ? (
                                        <>
                                          <Badge variant="outline" className="text-xs" data-testid="badge-rentcast-zip-median">
                                            ZIP ${rentcastData.overall.medianRent.toLocaleString()}
                                          </Badge>
                                          {rentcastRadiusData && (
                                            <Badge variant="outline" className="text-xs" data-testid="badge-rentcast-radius-median">
                                              0.75mi ${rentcastRadiusData.overall.medianRent.toLocaleString()}
                                            </Badge>
                                          )}
                                        </>
                                      ) : null}
                                    </div>
                                  )}
                                  <span className="text-muted-foreground text-sm">{isRentcastOpen ? '▼' : '▶'}</span>
                                </div>
                              </div>
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                            <div className="px-4 space-y-4 pt-1 pb-3">
                              {isLoadingRentcast ? (
                                <div className="text-xs text-muted-foreground animate-pulse py-4 text-center">Loading rental market data…</div>
                              ) : !rentcastData ? (
                                <div className="text-xs text-muted-foreground py-2">No rental market data available for this ZIP code.</div>
                              ) : (
                                <>
                                  {/* Side-by-side column headers */}
                                      <div className="grid grid-cols-2 gap-2">
                                    <div className="market-scope">
                                      <p className="text-xs font-bold uppercase tracking-wide text-foreground">ZIP {rentcastData.zipCode}</p>
                                      <p className="text-xs text-muted-foreground">{rentcastData.overall.totalListings} active listings</p>
                                    </div>
                                    <div className="market-scope">
                                      <p className="text-xs font-bold uppercase tracking-wide text-foreground">Within 0.75 mi</p>
                                      <p className="text-xs text-muted-foreground">
                                        {isLoadingRentcastRadius ? 'Loading…' : rentcastRadiusData ? `${rentcastRadiusData.totalListings} active listings` : 'No data'}
                                      </p>
                                    </div>
                                  </div>

                                  {/* Overall headline stats: side-by-side */}
                                  <div className="market-overview">
                                    <p className="market-section-label market-overview-label">Market overview</p>
                                    <div className="market-overview-head"><span>Metric</span><span>ZIP {rentcastData.zipCode}</span><span>Within 0.75 mi</span></div>
                                    {[
                                      {
                                        label: 'Median rent',
                                        zip: `$${rentcastData.overall.medianRent.toLocaleString()}`,
                                        radius: rentcastRadiusData ? `$${rentcastRadiusData.overall.medianRent.toLocaleString()}` : '—',
                                        kind: 'amount',
                                      },
                                      {
                                        label: 'Average rent',
                                        zip: `$${rentcastData.overall.avgRent.toLocaleString()}`,
                                        radius: rentcastRadiusData ? `$${rentcastRadiusData.overall.avgRent.toLocaleString()}` : '—',
                                        kind: 'amount',
                                      },
                                      {
                                        label: 'Median days on market',
                                        zip: rentcastData.overall.medianDaysOnMarket,
                                        radius: rentcastRadiusData ? rentcastRadiusData.overall.medianDaysOnMarket : '—',
                                        kind: 'days',
                                      },
                                    ].map(row => (
                                      <div key={row.label} className="market-overview-row">
                                        <span className="metric">{row.label}</span>
                                        <span className={row.kind === 'days' ? 'days' : 'amount'}>{row.zip}{row.kind === 'days' && <small> days</small>}</span>
                                        <span className={row.kind === 'days' ? 'days' : 'amount'}>{row.radius}{row.kind === 'days' && row.radius !== '—' && <small> days</small>}</span>
                                      </div>
                                    ))}
                                  </div>

                                  {/* Bedroom breakdown — side-by-side */}
                                  {rentcastData.byBedroom?.length > 0 && (
                                    <div className="space-y-1.5">
                                      <p className="font-jbmono text-xs font-bold uppercase tracking-wider text-foreground">By Bedroom — Median Rent</p>
                                      {/* Header row */}
                                      <div className="grid grid-cols-[1fr_58px_58px_52px_52px] gap-x-1 pb-0.5">
                                        <span></span>
                                        <span className="text-xs font-semibold text-center text-foreground uppercase">ZIP</span>
                                        <span className="text-xs font-semibold text-center text-foreground uppercase">0.75mi</span>
                                        <span className="text-xs font-semibold text-center text-muted-foreground uppercase whitespace-nowrap">vs FMR</span>
                                        <span className="text-xs font-semibold text-center text-muted-foreground uppercase whitespace-nowrap">Sq Ft</span>
                                      </div>
                                      {rentcastData.byBedroom.map((br: any) => {
                                        const radiusBr = rentcastRadiusData?.byBedroom?.find((r: any) => r.bedrooms === br.bedrooms);
                                        // Map bedroom count to per-bedroom FMR value
                                        const fmrRentForBr = fmrData ? (
                                          br.bedrooms === 0 ? fmrData.rents.efficiency :
                                          br.bedrooms === 1 ? fmrData.rents.oneBed :
                                          br.bedrooms === 2 ? fmrData.rents.twoBed :
                                          br.bedrooms === 3 ? fmrData.rents.threeBed :
                                          fmrData.rents.fourBed
                                        ) : null;
                                        // Use 0.75mi radius median if available, else fall back to ZIP
                                        const compRent = radiusBr?.medianRent ?? br.medianRent;
                                        const vsFmr = fmrRentForBr && compRent
                                          ? Math.round(((compRent - fmrRentForBr) / fmrRentForBr) * 100)
                                          : br.fmrComparison?.marketVsFmrPct;
                                        const fmrColor = (pct: number | undefined) => {
                                          if (pct === undefined) return 'text-muted-foreground';
                                          if (pct >= 30) return 'text-green-700';
                                          if (pct >= 15) return 'text-green-600';
                                          if (pct >= 5)  return 'text-green-500';
                                          if (pct >= -5) return 'text-foreground';
                                          if (pct >= -15) return 'text-red-500';
                                          if (pct >= -25) return 'text-red-600';
                                          return 'text-red-700';
                                        };
                                        // Prefer nearby-listing median sq ft; fall back to ZIP market figure
                                        const medSqft = radiusBr?.medianSqft ?? br.medianSqft;
                                        // Highlight the row matching the actual property's bedroom count
                                        const sfhCodes = ['202','203','209','210'];
                                        const normCls = (c: string | null | undefined) => String(c || '').replace(/[.\-]/g, '').trim();
                                        const propIsSFH = sfhCodes.includes(normCls(compPropertyClass)) ||
                                          sfhCodes.includes(normCls(pinLookupData?.characteristicsData?.propertyClass)) ||
                                          !!(propertyTaxData?.buildingUse?.toLowerCase().includes('single')) ||
                                          !!(propertyTaxData?.buildingType?.match(/\d+(\.\d+)?\s*story/i) && !propertyTaxData?.apartments);
                                        const propBedrooms: number | null = pinLookupData?.characteristicsData?.bedrooms ?? null;
                                        const propMatchBr = propBedrooms !== null ? (propBedrooms <= 1 ? 1 : propBedrooms === 2 ? 2 : 3) : null;
                                        // Multi-unit: use inferred bedrooms-per-unit; SFH: use total bedrooms
                                        const isMatchRow = compInferredBedroomsPerUnit !== null
                                          ? br.bedrooms === compInferredBedroomsPerUnit
                                          : propIsSFH && propMatchBr !== null && br.bedrooms === propMatchBr;
                                        return (
                                          <div key={br.bedrooms} className="grid grid-cols-[1fr_58px_58px_52px_52px] gap-x-1 items-center py-0.5 border-t border-border/40" data-testid={`row-rentcast-br-${br.bedrooms}`}>
                                            <span className={`text-xs ${isMatchRow ? 'font-bold text-foreground' : 'font-medium'}`}>
                                              {isMatchRow && <span className="br-star">★ </span>}{br.label}
                                            </span>
                                            <span className={`text-xs font-semibold text-center ${isMatchRow ? 'text-foreground' : 'text-foreground'}`}>${br.medianRent.toLocaleString()}</span>
                                            <span className="text-xs font-semibold text-center text-foreground">
                                              {radiusBr ? `$${radiusBr.medianRent.toLocaleString()}` : '—'}
                                            </span>
                                            <span className={`text-xs font-semibold text-center ${fmrColor(vsFmr)}`}>
                                              {vsFmr !== undefined ? (vsFmr >= 0 ? `+${vsFmr}%` : `${vsFmr}%`) : '—'}
                                            </span>
                                            <span className="text-xs text-center text-muted-foreground" data-testid={`text-sqft-br-${br.bedrooms}`}>
                                              {medSqft ? medSqft.toLocaleString() : '—'}
                                            </span>
                                          </div>
                                        );
                                      })}
                                      <p className="text-xs text-muted-foreground">vs FMR = % above/below HUD Fair Market Rent · Sq Ft = median from 0.75mi listings (or ZIP if unavailable)</p>
                                    </div>
                                  )}

                                  {/* Quality tiers */}
                                  {rentcastData.qualityTiers?.length > 0 && fmrData && (
                                    <div className="space-y-1.5">
                                      <p className="market-section-label">2-Bedroom Quality Tier Guide</p>
                                      {rentcastData.qualityTiers.map((t: any) => {
                                        return (
                                          <div key={t.tier} className="market-tier" data-testid={`row-rentcast-tier-${t.tier}`}>
                                            <div className="market-tier-name"><span className="market-tier-swatch" style={{ background: t.tier === 'dated' ? '#aab4e0' : t.tier === 'average' ? '#7d8ccf' : t.tier === 'nice' ? '#4f61bd' : '#2b3a9e' }} />{t.label}</div>
                                            <div className="market-tier-track"><div className="market-tier-bar" style={{ left: `${Math.max(0, ((t.minRent - fmrData.rents.twoBed * .6) / (fmrData.rents.twoBed * 1.8)) * 100)}%`, width: `${Math.max(4, (((t.maxRent || t.minRent * 1.25) - t.minRent) / (fmrData.rents.twoBed * 1.8)) * 100)}%`, background: t.tier === 'dated' ? '#aab4e0' : t.tier === 'average' ? '#7d8ccf' : t.tier === 'nice' ? '#4f61bd' : '#2b3a9e' }} /></div>
                                            <div className="market-tier-range">${t.minRent.toLocaleString()}{t.maxRent ? `–$${t.maxRent.toLocaleString()}` : '+'}</div>
                                          </div>
                                        );
                                      })}
                                      <div className="market-tier-axis"><span>${Math.round(fmrData.rents.twoBed * 0.6).toLocaleString()}</span><span>${Math.round(fmrData.rents.twoBed * 1.5).toLocaleString()}</span><span>${Math.round(fmrData.rents.twoBed * 2.4).toLocaleString()}+</span></div>
                                      <p className="market-fmr-unit">Ranges relative to the HUD FMR 2-bedroom baseline. Darker = higher tier.</p>
                                    </div>
                                  )}

                                  <div className="text-xs text-muted-foreground pt-1 border-t flex items-start gap-1">
                                    <Info className="w-3 h-3 mt-0.5 flex-shrink-0" />
                                    <span>
                                      Source: <a href="https://www.rentcast.io" target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">RentCast</a> · ZIP market updated {new Date(rentcastData.lastUpdated).toLocaleDateString()} · 0.75mi = active listings within walking distance · Quality tiers based on HUD FMR 2BR baseline
                                    </span>
                                  </div>
                                </>
                              )}
                            </div>
                            </CollapsibleContent>
                          </Collapsible>
                        )}

                        {/* Airbnb Short-Term Rental Subsection */}
                        {facts?.communityArea && (
                          <Collapsible id="section-airbnb" open={isAirbnbOpen} onOpenChange={setIsAirbnbOpen}>
                            <CollapsibleTrigger asChild>
                              <div className="flex items-center justify-between cursor-pointer py-2 px-3 rounded-lg hover-elevate" data-testid="trigger-airbnb-subsection">
                                <div className="flex items-center gap-2">
                                  <Calendar className="w-4 h-4 text-[#2b3a9e]" />
                                  <h4 className="font-jbmono text-[11px] font-bold uppercase tracking-[0.14em] text-[#565651]">Short-Term Rental Market (Airbnb)</h4>
                                </div>
                                <div className="flex items-center gap-2">
                                  {!isAirbnbOpen && (
                                    <div className="flex flex-wrap gap-1.5">
                                      {isLoadingAirbnb ? (
                                        <Badge variant="secondary" className="text-xs">Loading...</Badge>
                                      ) : airbnbData ? (
                                        <>
                                          <Badge className="text-xs" style={{background:"#ecedf9",color:"#2b3a9e",border:"none",fontWeight:600}}>
                                            {airbnbData.totalListings} listings
                                          </Badge>
                                          {airbnbData.entireHome && (
                                            <Badge className="text-xs" style={{background:"#ecedf9",color:"#2b3a9e",border:"none",fontWeight:600}}>
                                              Entire home avg ${airbnbData.entireHome.avgListedPrice}/nt
                                            </Badge>
                                          )}
                                        </>
                                      ) : null}
                                    </div>
                                  )}
                                  <span className="text-muted-foreground text-sm">{isAirbnbOpen ? '▼' : '▶'}</span>
                                </div>
                              </div>
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                              <div className="px-4 mt-2">
                              {isLoadingAirbnb ? (
                                <div className="space-y-2 py-3">
                                  <div className="h-20 rounded-lg bg-muted animate-pulse" />
                                </div>
                              ) : !airbnbData ? (
                                <p className="text-xs text-muted-foreground py-2">No Airbnb data available for {facts.communityArea}</p>
                              ) : (
                                <div className="pb-3">
                                  {/* Room type tables — mockup brz style */}
                                  {([
                                    { key: 'entireHome', label: 'Entire Home / Apt', testId: 'entire-home' },
                                    { key: 'privateRoom', label: 'Private Room', testId: 'private-room' },
                                    { key: 'sharedRoom', label: 'Shared Room', testId: 'shared-room' },
                                    { key: 'hotelRoom', label: 'Hotel Room', testId: 'hotel-room' },
                                  ] as const).map(({ key, label, testId }) => {
                                    const rt = airbnbData[key];
                                    if (!rt || !(rt.bedroomBreakdown && rt.bedroomBreakdown.length > 0)) return null;
                                    return (
                                      <div key={key} data-testid={`row-airbnb-${testId}`}>
                                        <div className="abz-subh">{label} · {rt.count} listings</div>
                                        <table className="abz" style={{ marginBottom: 16 }}>
                                          <thead><tr><td>Type</td><td>Avg Price</td><td>Booked Nights</td><td>Occupancy</td></tr></thead>
                                          <tbody>
                                            {rt.bedroomBreakdown.map((br: any) => {
                                              const brNumMatch = br.label.match(/^(\d+)\s*bed/i);
                                              const isAirbnbMatch = compInferredBedroomsPerUnit !== null && brNumMatch
                                                && parseInt(brNumMatch[1], 10) === compInferredBedroomsPerUnit;
                                              return (
                                                <tr key={br.label} data-testid={`row-airbnb-br-${br.label.replace(/\s+/g,'-').toLowerCase()}`}>
                                                  <td>{isAirbnbMatch && <span className="br-star">★ </span>}{br.label}<span className="sub">{br.count} · {br.pct}%</span></td>
                                                  <td>${br.avgListedPrice}/nt</td>
                                                  <td>{br.avgBookedNights} /yr</td>
                                                  <td><span className="abz-occ"><i style={{ width: `${br.avgOccupancyPct}%` }} /></span>{br.avgOccupancyPct}%</td>
                                                </tr>
                                              );
                                            })}
                                          </tbody>
                                        </table>
                                      </div>
                                    );
                                  })}
                                  {/* Room types without bedroom breakdown — same table style */}
                                  {(() => {
                                    const others = ([
                                      { key: 'entireHome', label: 'Entire Home / Apt', testId: 'entire-home' },
                                      { key: 'privateRoom', label: 'Private Room', testId: 'private-room' },
                                      { key: 'sharedRoom', label: 'Shared Room', testId: 'shared-room' },
                                      { key: 'hotelRoom', label: 'Hotel Room', testId: 'hotel-room' },
                                    ] as const).filter(({ key }) => {
                                      const rt = airbnbData[key];
                                      return rt && !(rt.bedroomBreakdown && rt.bedroomBreakdown.length > 0);
                                    });
                                    if (others.length === 0) return null;
                                    return (
                                      <table className="abz" style={{ marginBottom: 4 }}>
                                        <tbody>
                                          {others.map(({ key, label, testId }) => {
                                            const rt = airbnbData[key];
                                            return (
                                              <tr key={key} data-testid={`row-airbnb-${testId}`}>
                                                <td>{label}<span className="sub">{rt.count} · {rt.pct}%</span></td>
                                                <td>${rt.avgListedPrice}/nt</td>
                                                <td>{rt.avgBookedNights} /yr</td>
                                                <td><span className="abz-occ"><i style={{ width: `${rt.avgOccupancyPct}%` }} /></span>{rt.avgOccupancyPct}%</td>
                                              </tr>
                                            );
                                          })}
                                        </tbody>
                                      </table>
                                    );
                                  })()}

                                  {/* Seasonal activity */}
                                  {(airbnbData.peakMonths?.length > 0 || airbnbData.slowMonths?.length > 0) && (
                                    <div className="abz-season" data-testid="airbnb-seasonal">
                                      <b>Seasonal booking</b>
                                      {airbnbData.peakMonths?.length > 0 && <> · Peak: {airbnbData.peakMonths.join(', ')}</>}
                                      {airbnbData.slowMonths?.length > 0 && <> &nbsp;·&nbsp; Slow: {airbnbData.slowMonths.join(', ')}</>}
                                    </div>
                                  )}

                                  <div className="kyp-src abz-src">
                                    Source: <a href={airbnbData.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">Inside Airbnb</a> · {facts.communityArea} · snapshot {airbnbData.dataDate} · prices are average <em>listed</em> (not per-night booked) · occupancy estimated from availability_365
                                  </div>
                                </div>
                              )}
                              </div>
                            </CollapsibleContent>
                          </Collapsible>
                        )}

                        {/* Commercial Lease Market Subsection (LoopNet) */}
                        {shouldFetchCrexi && (loopnetData || isLoadingLoopnet) && (
                          <Collapsible id="section-loopnet" open={isLoopnetSectionOpen} onOpenChange={setIsLoopnetSectionOpen}>
                            <CollapsibleTrigger asChild>
                              <div className="flex items-center justify-between cursor-pointer py-2 px-3 rounded-lg hover-elevate" data-testid="trigger-loopnet-subsection">
                                <div className="flex items-center gap-2">
                                  <Building2 className="w-4 h-4 text-[#2b3a9e]" />
                                  <h4 className="font-jbmono text-[11px] font-bold uppercase tracking-[0.14em] text-[#565651]">Commercial Lease Market</h4>
                                  <span className="text-xs text-muted-foreground">(LoopNet)</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  {!isLoopnetSectionOpen && (
                                    <div className="flex flex-wrap gap-1.5">
                                      {isLoadingLoopnet || (loopnetData && loopnetData.status === 'pending') ? (
                                        <Badge variant="secondary" className="text-xs animate-pulse">Fetching…</Badge>
                                      ) : loopnetData && loopnetData.count > 0 ? (
                                        <>
                                          <Badge className="text-xs" style={{background:"#ecedf9",color:"#2b3a9e",border:"none",fontWeight:600}}>
                                            {loopnetData.count} listing{loopnetData.count !== 1 ? 's' : ''}
                                          </Badge>
                                          {loopnetData.avgPricePerSqFtYear && (
                                            <Badge className="text-xs" style={{background:"#ecedf9",color:"#2b3a9e",border:"none",fontWeight:600}}>
                                              Avg ${loopnetData.avgPricePerSqFtYear}/sf/yr
                                            </Badge>
                                          )}
                                        </>
                                      ) : (
                                        <span className="text-xs text-muted-foreground">No listings found</span>
                                      )}
                                    </div>
                                  )}
                                  <span className="text-muted-foreground text-sm">{isLoopnetSectionOpen ? '▼' : '▶'}</span>
                                </div>
                              </div>
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                              <div className="px-4 mt-2 pb-3">
                                {(isLoadingLoopnet || (loopnetData && loopnetData.status === 'pending')) && (
                                  <p className="text-sm text-muted-foreground animate-pulse">Fetching LoopNet listings — updates automatically in ~30s…</p>
                                )}
                                {loopnetData && !isLoadingLoopnet && loopnetData.status !== 'pending' && (() => {
                                  if (!loopnetData.count || loopnetData.count === 0) {
                                    return <p className="text-sm text-muted-foreground">No active for-lease listings found in this ZIP code.</p>;
                                  }
                                  return (
                                    <div className="space-y-2">
                                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                        <div className="bg-muted rounded-lg border border-border p-2 text-xs" data-testid="crexi-count">
                                          <div className="text-muted-foreground">Listings</div>
                                          <div className="font-semibold text-sm">{loopnetData.count}</div>
                                        </div>
                                        {loopnetData.avgPricePerSqFtYear && (
                                          <div className="bg-muted rounded-lg border border-border p-2 text-xs" data-testid="crexi-avg-price">
                                            <div className="text-muted-foreground">Avg Ask</div>
                                            <div className="font-semibold text-sm">${loopnetData.avgPricePerSqFtYear}<span className="font-normal text-muted-foreground">/sf/yr</span></div>
                                          </div>
                                        )}
                                        {loopnetData.medianSqFt && (
                                          <div className="bg-muted rounded-lg border border-border p-2 text-xs" data-testid="crexi-median-sqft">
                                            <div className="text-muted-foreground">Median Size</div>
                                            <div className="font-semibold text-sm">{loopnetData.medianSqFt.toLocaleString()} sf</div>
                                          </div>
                                        )}
                                        {loopnetData.radiusMilesUsed > 0 && (
                                          <div className="bg-muted rounded-lg border border-border p-2 text-xs" data-testid="crexi-radius">
                                            <div className="text-muted-foreground">Search Radius</div>
                                            <div className="font-semibold text-sm">{loopnetData.radiusMilesUsed} mi{loopnetData.corridorListingCount > 0 && <span className="font-normal text-primary ml-1">({loopnetData.corridorListingCount} corridor)</span>}</div>
                                          </div>
                                        )}
                                      </div>
                                      {loopnetData.listings && loopnetData.listings.length > 0 && (
                                        <div className="space-y-1 mt-1">
                                          {loopnetData.listings.map((l: any, i: number) => (
                                            <div
                                              key={i}
                                              className={`flex items-start justify-between gap-2 rounded px-2 py-1.5 text-xs ${l.onCorridor ? 'bg-primary/5 border border-primary/15' : 'bg-muted'}`}
                                              data-testid={`crexi-listing-${i}`}
                                            >
                                              <div className="min-w-0">
                                                <div className="truncate font-medium">{l.address || 'Address unavailable'}</div>
                                                <div className="text-muted-foreground flex gap-2 flex-wrap">
                                                  {l.propertyType && <span>{l.propertyType}</span>}
                                                  {l.sizeSqFt && <span>{l.sizeSqFt.toLocaleString()} sf</span>}
                                                  {l.leaseType && <span>{l.leaseType}</span>}
                                                  {l.onCorridor && <span className="text-primary font-medium">same corridor</span>}
                                                  {!l.onCorridor && l.distanceMiles != null && <span>{l.distanceMiles} mi away</span>}
                                                </div>
                                              </div>
                                              <div className="shrink-0 text-right">
                                                <div className="font-semibold">${l.pricePerSqFtYear}<span className="text-muted-foreground font-normal">/sf/yr</span></div>
                                                {l.totalMonthly && (
                                                  <div className="text-muted-foreground">${l.totalMonthly.toLocaleString()}/mo</div>
                                                )}
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })()}
                              </div>
                            </CollapsibleContent>
                          </Collapsible>
                        )}

                        {/* Google Places — Nearby Competitors Subsection (non-daycare only) */}
                        {!isDaycare && googlePlacesSearchTerm && (googlePlacesData || isLoadingGooglePlaces) && (
                          <Collapsible id="section-google-places" open={isGooglePlacesOpen} onOpenChange={setIsGooglePlacesOpen}>
                            <CollapsibleTrigger asChild>
                              <div className="flex items-center justify-between cursor-pointer py-2 px-3 rounded-lg hover-elevate" data-testid="trigger-google-places-subsection">
                                <div className="flex items-center gap-2">
                                  <MapPin className="w-4 h-4 text-[#2b3a9e]" />
                                  <h4 className="font-jbmono text-[11px] font-bold uppercase tracking-[0.14em] text-[#565651]">{(() => { const t = selectedProjectType || run?.lastProjectType; return t ? `Nearby ${t} Competitors` : 'Nearby Competitors'; })()}</h4>
                                  <span className="text-xs text-muted-foreground">(Google Maps)</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  {!isGooglePlacesOpen && (
                                    <div className="flex flex-wrap gap-1.5">
                                      {isLoadingGooglePlaces || (googlePlacesData && googlePlacesData.status === 'pending') ? (
                                        <Badge variant="secondary" className="text-xs animate-pulse">Fetching…</Badge>
                                      ) : googlePlacesData && googlePlacesData.count > 0 ? (
                                        <>
                                          <Badge variant="outline" className="text-xs">{googlePlacesData.count} nearby</Badge>
                                          {googlePlacesData.avgRating && (
                                            <Badge variant="outline" className="text-xs">Avg ★ {googlePlacesData.avgRating}</Badge>
                                          )}
                                        </>
                                      ) : (
                                        <Badge variant="secondary" className="text-xs text-muted-foreground">None found</Badge>
                                      )}
                                    </div>
                                  )}
                                  <span className="text-muted-foreground text-sm">{isGooglePlacesOpen ? '▼' : '▶'}</span>
                                </div>
                              </div>
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                              <div className="px-4 mt-2 pb-3">
                                <ProjectUseGoogleMaps
                                  data={googlePlacesData}
                                  isLoading={isLoadingGooglePlaces}
                                  isError={isGooglePlacesError}
                                  confirmed={!!googlePlacesSearchTerm}
                                  searchTerm={googlePlacesSearchTerm || undefined}
                                  projectUse={selectedProjectType || run?.lastProjectType || undefined}
                                />
                              </div>
                            </CollapsibleContent>
                          </Collapsible>
                        )}

                      </CardContent>
                    </CollapsibleContent>
                  </Card>
                </Collapsible>
              </motion.div>
            );
          })()}</>)}
          </AccordionSection>

          {/* Property Proximity Details Section - Contains Crime Statistics and Proximity Info */}
          <AccordionSection {...accProps("proximity")}>
          <motion.div
            id="print-section-proximity-details"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.187 }}
          >
                  <div className="step23-proximity">
                      {isLoadingProximity && pinLookupData?.pin ? (
                        <p className="text-sm text-muted-foreground">Loading...</p>
                      ) : proximityData ? (
                        <div>
                          <div className="dir-facts pgrid">
                            <div className="dir-fact" style={{ order: 12 }}>
                              <div className="dir-fact-top"><span className="dir-fact-label">Data year</span></div>
                              <p className="dir-fact-value">{proximityData.dataYear}</p>
                            </div>
                            {proximityData.park && (
                              <div className="dir-fact" style={{ order: 1 }}>
                                <div className="dir-fact-top">
                                  <span className="dir-fact-icon"><TreePine className="w-3 h-3" /></span>
                                  <span className="dir-fact-label">Nearest Park</span>
                                </div>
                                <p className="dir-fact-value" title={proximityData.park.name}>{proximityData.park.name}</p>
                                <p className="dir-fact-qualifier">{(proximityData.park.distanceFt / 5280).toFixed(2)} mi · {Math.round(proximityData.park.distanceFt).toLocaleString()} ft</p>
                              </div>
                            )}

                            {proximityData.university && (
                              <div className="dir-fact" style={{ order: 3 }}>
                                <div className="dir-fact-top">
                                  <span className="dir-fact-icon"><Award className="w-3 h-3" /></span>
                                  <span className="dir-fact-label">Nearest University</span>
                                </div>
                                <p className="dir-fact-value" title={proximityData.university.name}>{proximityData.university.name}</p>
                                <p className="dir-fact-qualifier">{(proximityData.university.distanceFt / 5280).toFixed(2)} mi</p>
                              </div>
                            )}

                            {proximityData.hospital && (
                              <div className="dir-fact" style={{ order: 2 }}>
                                <div className="dir-fact-top">
                                  <span className="dir-fact-icon"><Plus className="w-3 h-3" /></span>
                                  <span className="dir-fact-label">Nearest Hospital</span>
                                </div>
                                <p className="dir-fact-value" title={proximityData.hospital.name}>{proximityData.hospital.name}</p>
                                <p className="dir-fact-qualifier">{(proximityData.hospital.distanceFt / 5280).toFixed(2)} mi</p>
                              </div>
                            )}

                            {proximityData.stadium && (
                              <div className="dir-fact" style={{ order: 4 }}>
                                <div className="dir-fact-top">
                                  <span className="dir-fact-icon"><Building className="w-3 h-3" /></span>
                                  <span className="dir-fact-label">Nearest Stadium</span>
                                </div>
                                <p className="dir-fact-value" title={proximityData.stadium.name}>{proximityData.stadium.name}</p>
                                <p className="dir-fact-qualifier">{(proximityData.stadium.distanceFt / 5280).toFixed(2)} mi</p>
                              </div>
                            )}

                            {proximityData.highway && (
                              <div className="dir-fact" style={{ order: 5 }}>
                                <div className="dir-fact-top">
                                  <span className="dir-fact-icon"><Ruler className="w-3 h-3" /></span>
                                  <span className="dir-fact-label">Nearest Highway</span>
                                </div>
                                <p className="dir-fact-value dir-fact-value-caps" title={proximityData.highway.name}>{proximityData.highway.name}</p>
                                <p className="dir-fact-qualifier">{(proximityData.highway.distanceFt / 5280).toFixed(2)} mi</p>
                              </div>
                            )}

                            {proximityData.foreclosures && (
                              <div className="dir-fact" style={{ order: 10 }}>
                                <div className="dir-fact-top">
                                  <span className="dir-fact-icon"><AlertTriangle className="w-3 h-3" /></span>
                                  <span className="dir-fact-label">Foreclosures</span>
                                </div>
                                <p className="dir-fact-value">{proximityData.foreclosures.countInHalfMilePast5Years} in ½ mile</p>
                                <p className="dir-fact-qualifier">Past 5 years · {proximityData.foreclosures.per1000Pins.toFixed(1)}/1000 PINs</p>
                              </div>
                            )}

                            <div className="dir-fact" style={{ order: 11 }} data-testid="fact-vacant-abandoned">
                              <div className="dir-fact-top">
                                <span className="dir-fact-icon"><Building2 className="w-3 h-3" /></span>
                                <span className="dir-fact-label">Vacant &amp; abandoned</span>
                              </div>
                              <p className="dir-fact-value">
                                {isLoadingVacantBuildings ? 'Loading...' : vacantBuildingsData ? vacantBuildingsData.totalViolations > 0 ? `${vacantBuildingsData.totalUniqueAddresses} buildings · ${vacantBuildingsData.totalViolations} violations` : 'None within ½ mi' : pinLookupData?.pin ? 'Not Available' : 'PIN lookup required'}
                              </p>
                              <p className="dir-fact-qualifier">
                                {isLoadingVacantBuildings ? 'Loading vacant building data...' : vacantBuildingsData?.totalViolations ? 'Expand for nearby records · Chicago Data Portal' : vacantBuildingsData ? 'Chicago Data Portal · Vacant and Abandoned Buildings Violations' : 'Unable to load vacant building data'}
                              </p>
                            </div>
                            {vacantBuildingsData?.totalViolations > 0 && (
                              <div style={{ gridColumn: '1 / -1', order: 13 }}>
                              <Collapsible open={isVacantBuildingsOpen} onOpenChange={setIsVacantBuildingsOpen}>
                                <CollapsibleTrigger asChild>
                                  <div className="flex items-center justify-between cursor-pointer hover-elevate rounded-lg p-3 -mx-1">
                                    <h3 className="chead chead-icon">
                                      <Building2 className="w-4 h-4" />
                                      Vacant &amp; Abandoned Buildings
                                    </h3>
                                    <div className="flex items-center gap-2">
                                      {!isVacantBuildingsOpen && (
                                        <div className="flex flex-wrap gap-1.5">
                                          {isLoadingVacantBuildings ? (
                                            <Badge variant="secondary" className="text-xs">Loading...</Badge>
                                          ) : vacantBuildingsData ? (
                                            vacantBuildingsData.totalViolations > 0 ? (
                                              <>
                                                <Badge variant="secondary" className="text-xs">
                                                  {vacantBuildingsData.totalUniqueAddresses} Building{vacantBuildingsData.totalUniqueAddresses !== 1 ? 's' : ''}
                                                </Badge>
                                                <Badge variant="secondary" className="text-xs">
                                                  {vacantBuildingsData.totalViolations} Violation{vacantBuildingsData.totalViolations !== 1 ? 's' : ''}
                                                </Badge>
                                                {vacantBuildingsData.quarterMile.totalViolations > 0 && (
                                                  <Badge variant="default" className="text-xs">
                                                    {vacantBuildingsData.quarterMile.uniqueAddresses} within &frac14; mi
                                                  </Badge>
                                                )}
                                              </>
                                            ) : (
                                              <Badge variant="secondary" className="text-xs">None within &frac12; mi</Badge>
                                            )
                                          ) : (
                                            <Badge variant="secondary" className="text-xs">Not Available</Badge>
                                          )}
                                        </div>
                                      )}
                                      <span className="text-muted-foreground text-sm">{isVacantBuildingsOpen ? '▼' : '▶'}</span>
                                    </div>
                                  </div>
                                </CollapsibleTrigger>
                                <CollapsibleContent>
                                  <div className="px-4 pb-4 space-y-4">
                                    {isLoadingVacantBuildings ? (
                                      <p className="text-sm text-muted-foreground">Loading vacant building data...</p>
                                    ) : vacantBuildingsData && vacantBuildingsData.totalViolations > 0 ? (
                                      <>
                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                          <div className="p-3 rounded-lg bg-secondary border border-orange-200 text-center" data-testid="metric-vacant-quarter-violations">
                                            <p className="text-xs text-muted-foreground mb-1">&frac14; Mile Violations</p>
                                            <p className="text-lg font-bold text-muted-foreground">{vacantBuildingsData.quarterMile.totalViolations}</p>
                                          </div>
                                          <div className="p-3 rounded-lg bg-secondary border border-orange-200 text-center" data-testid="metric-vacant-quarter-buildings">
                                            <p className="text-xs text-muted-foreground mb-1">&frac14; Mile Buildings</p>
                                            <p className="text-lg font-bold text-muted-foreground">{vacantBuildingsData.quarterMile.uniqueAddresses}</p>
                                          </div>
                                          <div className="p-3 rounded-lg bg-muted border border-border text-center" data-testid="metric-vacant-half-violations">
                                            <p className="text-xs text-muted-foreground mb-1">&frac12; Mile Violations</p>
                                            <p className="text-lg font-bold">{vacantBuildingsData.quarterMile.totalViolations + vacantBuildingsData.halfMile.totalViolations}</p>
                                          </div>
                                          <div className="p-3 rounded-lg bg-muted border border-border text-center" data-testid="metric-vacant-half-buildings">
                                            <p className="text-xs text-muted-foreground mb-1">&frac12; Mile Buildings</p>
                                            <p className="text-lg font-bold">{vacantBuildingsData.totalUniqueAddresses}</p>
                                          </div>
                                        </div>

                                        {/* Quarter Mile Details */}
                                        {vacantBuildingsData.quarterMile.violations.length > 0 && (
                                          <div className="space-y-2">
                                            <h4 className="chead">
                                              <Badge variant="default" className="text-xs">Within &frac14; Mile</Badge>
                                              <span className="text-muted-foreground font-normal">({vacantBuildingsData.quarterMile.totalViolations} violation{vacantBuildingsData.quarterMile.totalViolations !== 1 ? 's' : ''})</span>
                                            </h4>
                                            <div className="space-y-2">
                                              {(() => {
                                                const grouped = vacantBuildingsData.quarterMile.violations.reduce((acc: Record<string, typeof vacantBuildingsData.quarterMile.violations>, v) => {
                                                  if (!acc[v.address]) acc[v.address] = [];
                                                  acc[v.address].push(v);
                                                  return acc;
                                                }, {});
                                                return Object.entries(grouped).map(([address, violations]) => (
                                                  <div key={address} className="p-3 rounded-lg border bg-card text-card-foreground">
                                                    <div className="flex items-start justify-between gap-2 flex-wrap">
                                                      <div className="flex-1 min-w-0">
                                                        <a
                                                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address + ', Chicago, IL')}`}
                                                          target="_blank"
                                                          rel="noopener noreferrer"
                                                          className="text-sm font-semibold text-primary hover:underline"
                                                          data-testid={`link-vacant-address-${address.replace(/\s+/g, '-')}`}
                                                        >
                                                          {address}
                                                        </a>
                                                        <p className="text-xs text-muted-foreground mt-0.5">
                                                          {violations.length} violation{violations.length !== 1 ? 's' : ''} • Owner: {violations[0].entity || 'Unknown'}
                                                        </p>
                                                      </div>
                                                      {violations.some(v => v.currentAmountDue > 0) && (
                                                        <Badge variant="destructive" className="text-xs">
                                                          ${violations.reduce((sum, v) => sum + Math.max(0, v.currentAmountDue), 0).toLocaleString()} due
                                                        </Badge>
                                                      )}
                                                    </div>
                                                    <div className="mt-2 space-y-1">
                                                      {violations.slice(0, 3).map((v, i) => (
                                                        <div key={i} className="text-xs text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5">
                                                          <span>{v.issuedDate ? new Date(v.issuedDate).toLocaleDateString() : 'No date'}</span>
                                                          <span className="truncate max-w-[250px]">{v.violationType.split('|')[0].trim()}</span>
                                                          <span className={v.disposition.toLowerCase().includes('liable') ? 'text-foreground font-medium' : ''}>
                                                            {v.disposition}
                                                          </span>
                                                        </div>
                                                      ))}
                                                      {violations.length > 3 && (
                                                        <p className="text-xs text-muted-foreground">+{violations.length - 3} more violation{violations.length - 3 !== 1 ? 's' : ''}</p>
                                                      )}
                                                    </div>
                                                  </div>
                                                ));
                                              })()}
                                            </div>
                                          </div>
                                        )}

                                        {/* Half Mile Details */}
                                        {vacantBuildingsData.halfMile.violations.length > 0 && (
                                          <div className="space-y-2">
                                            <h4 className="chead">
                                              <Badge variant="outline" className="text-xs">&frac14; - &frac12; Mile</Badge>
                                              <span className="text-muted-foreground font-normal">({vacantBuildingsData.halfMile.totalViolations} violation{vacantBuildingsData.halfMile.totalViolations !== 1 ? 's' : ''})</span>
                                            </h4>
                                            <div className="space-y-2">
                                              {(() => {
                                                const grouped = vacantBuildingsData.halfMile.violations.reduce((acc: Record<string, typeof vacantBuildingsData.halfMile.violations>, v) => {
                                                  if (!acc[v.address]) acc[v.address] = [];
                                                  acc[v.address].push(v);
                                                  return acc;
                                                }, {});
                                                return Object.entries(grouped).map(([address, violations]) => (
                                                  <div key={address} className="p-3 rounded-lg border bg-card text-card-foreground">
                                                    <div className="flex items-start justify-between gap-2 flex-wrap">
                                                      <div className="flex-1 min-w-0">
                                                        <a
                                                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address + ', Chicago, IL')}`}
                                                          target="_blank"
                                                          rel="noopener noreferrer"
                                                          className="text-sm font-semibold text-primary hover:underline"
                                                          data-testid={`link-vacant-address-half-${address.replace(/\s+/g, '-')}`}
                                                        >
                                                          {address}
                                                        </a>
                                                        <p className="text-xs text-muted-foreground mt-0.5">
                                                          {violations.length} violation{violations.length !== 1 ? 's' : ''} • Owner: {violations[0].entity || 'Unknown'}
                                                        </p>
                                                      </div>
                                                      {violations.some(v => v.currentAmountDue > 0) && (
                                                        <Badge variant="destructive" className="text-xs">
                                                          ${violations.reduce((sum, v) => sum + Math.max(0, v.currentAmountDue), 0).toLocaleString()} due
                                                        </Badge>
                                                      )}
                                                    </div>
                                                    <div className="mt-2 space-y-1">
                                                      {violations.slice(0, 3).map((v, i) => (
                                                        <div key={i} className="text-xs text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5">
                                                          <span>{v.issuedDate ? new Date(v.issuedDate).toLocaleDateString() : 'No date'}</span>
                                                          <span className="truncate max-w-[250px]">{v.violationType.split('|')[0].trim()}</span>
                                                          <span className={v.disposition.toLowerCase().includes('liable') ? 'text-foreground font-medium' : ''}>
                                                            {v.disposition}
                                                          </span>
                                                        </div>
                                                      ))}
                                                      {violations.length > 3 && (
                                                        <p className="text-xs text-muted-foreground">+{violations.length - 3} more violation{violations.length - 3 !== 1 ? 's' : ''}</p>
                                                      )}
                                                    </div>
                                                  </div>
                                                ));
                                              })()}
                                            </div>
                                          </div>
                                        )}

                                        <p className="text-xs text-muted-foreground pt-2 border-t border-border">
                                          Source: Chicago Data Portal - Vacant and Abandoned Buildings Violations (bank-owned properties since 2011)
                                        </p>
                                      </>
                                    ) : vacantBuildingsData && vacantBuildingsData.totalViolations === 0 ? (
                                      <p className="text-sm text-muted-foreground">No vacant or abandoned building violations found within &frac12; mile of this property.</p>
                                    ) : (
                                      <p className="text-sm text-muted-foreground">Unable to load vacant building data</p>
                                    )}
                                  </div>
                                </CollapsibleContent>
                              </Collapsible>
                              </div>
                            )}

                            {proximityData.vacantLand && (
                              <div className="dir-fact" style={{ order: 9 }}>
                                <div className="dir-fact-top">
                                  <span className="dir-fact-icon"><MapIcon className="w-3 h-3" /></span>
                                  <span className="dir-fact-label">Vacant Land</span>
                                </div>
                                <p className="dir-fact-value">{Math.round(proximityData.vacantLand.distanceFt).toLocaleString()} ft away</p>
                                <p className="dir-fact-qualifier">{proximityData.vacantLand.distanceFt > 0 ? `${(proximityData.vacantLand.distanceFt / 5280).toFixed(2)} mi` : 'This property'}</p>
                              </div>
                            )}


                            {proximityData.lakeMichigan && (
                              <div className="dir-fact" style={{ order: 7 }}>
                                <div className="dir-fact-top">
                                  <span className="dir-fact-icon"><Waves className="w-3 h-3" /></span>
                                  <span className="dir-fact-label">Lake Michigan</span>
                                </div>
                                <p className="dir-fact-value">{(proximityData.lakeMichigan.distanceFt / 5280).toFixed(2)} mi</p>
                                <p className="dir-fact-qualifier">{Math.round(proximityData.lakeMichigan.distanceFt).toLocaleString()} ft</p>
                              </div>
                            )}

                            {proximityData.bikeTrail && (
                              <div className="dir-fact" style={{ order: 6 }}>
                                <div className="dir-fact-top">
                                  <span className="dir-fact-icon"><Bike className="w-3 h-3" /></span>
                                  <span className="dir-fact-label">Bike Trail</span>
                                </div>
                                <p className="dir-fact-value">{(proximityData.bikeTrail.distanceFt / 5280).toFixed(2)} mi</p>
                                <p className="dir-fact-qualifier">{Math.round(proximityData.bikeTrail.distanceFt).toLocaleString()} ft</p>
                              </div>
                            )}

                            {proximityData.airportNoise !== undefined && proximityData.airportNoise !== null && (
                              <div className="dir-fact" style={{ order: 8 }}>
                                <div className="dir-fact-top">
                                  <span className="dir-fact-icon"><Plane className="w-3 h-3" /></span>
                                  <span className="dir-fact-label">Airport Noise</span>
                                </div>
                                <p className="dir-fact-value">{proximityData.airportNoise.toFixed(1)} dB</p>
                                <p className="dir-fact-qualifier">{proximityData.airportNoise > 65 ? 'High noise area' : proximityData.airportNoise > 55 ? 'Moderate noise' : 'Low noise area'}</p>
                              </div>
                            )}
                          </div>
                          <div className="kyp-src">City of Chicago Data Portal, data year {proximityData.dataYear}. Distances are straight-line from the parcel centroid.</div>
                        </div>
                      ) : !pinLookupData?.pin ? (
                        <p className="text-sm text-muted-foreground">PIN lookup required for proximity information</p>
                      ) : (
                        <p className="text-sm text-muted-foreground">Unable to load proximity information</p>
                      )}
                  </div>
          </motion.div>
          </AccordionSection>

                    <AccordionSection {...accProps("schools")}>
                    {/* Schools */}
                        <div className="pb-4 pt-1">
                          {isLoadingSchools ? (
                            <p className="text-sm text-muted-foreground">Loading...</p>
                          ) : (() => {
                            // ---- data prep ----
                            const otherIds = new Set<string>([
                              ...(schoolsData?.elementary ?? []).map((s: any) => s.schoolId),
                              ...(schoolsData?.high ?? []).map((s: any) => s.schoolId),
                            ]);
                            const bySort = (a: any, b: any) => ratingScore(b.overallRating) - ratingScore(a.overallRating) || (a.distanceMiles ?? 9e9) - (b.distanceMiles ?? 9e9);
                            const elem = [...(schoolsData?.elementary ?? [])].sort(bySort);
                            const middle = [...((schoolsData?.middle ?? []).filter((s: any) => !otherIds.has(s.schoolId)))].sort(bySort);
                            const high = [...(schoolsData?.high ?? [])].sort(bySort);
                            const radius = schoolsData?.radiusMiles ?? 1.5;
                            const dcData = areaViewMode === 'zip' ? childcareData : communityChildcareData;
                            const cps = dcData?.childrenPerSlot ?? null;
                            const noSlotsDesert = dcData != null && cps == null && dcData.status === 'desert';
                            const dcCat: 'desert' | 'underserved' | 'adequate' | 'plentiful' | null =
                              cps != null ? (cps > 3.0 ? 'desert' : cps >= 1.5 ? 'underserved' : cps >= 1.0 ? 'adequate' : 'plentiful') : noSlotsDesert ? 'desert' : null;
                            const dcGap = dcData ? Math.round(dcData.childrenUnder5 / 1.5 - dcData.licensedSlots) : 0;
                            const schoolSubsections = buildSubsectionNumbers([
                              ['childcare', true],
                              ['elementary', elem.length > 0],
                              ['middle', middle.length > 0],
                              ['high', high.length > 0],
                            ]);
                            const lvlClass = (r?: string) => { const t = ratingTier(r); return t === 'good' ? '' : t === 'caution' ? ' cau' : t === 'bad' ? ' bad' : ' neu'; };
                            const schoolRow = (school: any) => (
                              <div key={school.schoolId} className="srow step23-list-row" data-testid={`card-school-${school.schoolId}`}>
                                <a className="step23-name" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(school.name + ' Chicago IL')}`} target="_blank" rel="noopener noreferrer" data-testid={`link-school-${school.schoolId}`}>{school.name}</a>
                                {school.overallRating && <span className={`lvl${lvlClass(school.overallRating)}`} data-testid={`badge-school-rating-${school.schoolId}`}>{school.overallRating}</span>}
                                <span className={`acc ${school.attendanceBoundary ? 'boundary' : 'enroll'}`}>{school.attendanceBoundary ? 'Boundary' : 'Open enrollment'}</span>
                                {school.gradesOffered && <span className="step23-meta">Grades {school.gradesOffered}</span>}
                                <span className="step23-distance">{school.distanceMiles?.toFixed(2) ?? '—'} mi</span>
                              </div>
                            );
                            return (
                              <div className="schbox" id="print-section-schools-daycare" data-testid="section-schools-daycare">
                                <div className="kyp-blocks hero" data-testid="schools-childcare-facts">
                                  <div className={`kyp-block ${dcCat === 'desert' ? 'red' : dcCat === 'underserved' ? 'orange' : dcCat ? 'grn' : 'ind'}`}>
                                    <div className="bv">{cps != null ? cps.toFixed(1) : dcData?.status === 'desert' ? '0 slots' : '—'}</div>
                                    <div><div className="bl">Children under 5 per licensed slot</div><div className="bd">ZIP {facts?.zipCode || 'unavailable'} · INCCRRA band: {dcCat || 'not available'}</div></div>
                                  </div>
                                  <div className="kyp-block dark"><div className="bv">{elem.length}</div><div><div className="bl">Elementary within {radius} mi</div><div className="bd">{elem.filter((s: any) => s.attendanceBoundary).length} attendance boundary · {elem.filter((s: any) => !s.attendanceBoundary).length} open enrollment</div></div></div>
                                  <div className="kyp-block dark"><div className="bv">{high.length}</div><div><div className="bl">High schools within {radius} mi</div><div className="bd">{high.filter((s: any) => s.attendanceBoundary).length} with an attendance boundary in this radius</div></div></div>
                                </div>
                                {/* ---- Day Care ---- */}
                                <div className="subwrap" id="daycare">
                                  <KypSubhead subsection={schoolSubsections.childcare}><span className="lbl">Childcare</span><span className="ct">licensed early-childhood supply</span></KypSubhead>
                                  <div>
                                  {dcData ? (
                                    <ChildcareDemandMeter data={dcData} locationLabel={areaViewMode === 'zip' ? `ZIP ${facts?.zipCode ?? ''}` : facts?.communityArea ?? 'Community area'} />
                                  ) : (
                                    <div className="kyp-status-empty" role={(areaViewMode === 'zip' ? isChildcareError : isCommunityChildcareError) ? "alert" : "status"}>
                                      {(areaViewMode === 'zip' ? isLoadingChildcare : isLoadingCommunityChildcare)
                                        ? "Childcare supply records are loading."
                                        : "Childcare supply records are unavailable."}
                                    </div>
                                  )}
                                  </div>
                                </div>

                                {/* ---- School lists ---- */}
                                {!facts?.lat ? (
                                  <p className="text-sm text-muted-foreground mt-5">Geocoding required to find nearby schools.</p>
                                ) : isSchoolsError || !schoolsData ? (
                                  <p className="text-sm text-muted-foreground mt-5">Unable to load nearby schools. School coverage is unknown, not zero.</p>
                                ) : elem.length + middle.length + high.length === 0 ? (
                                  <p className="text-sm text-muted-foreground mt-5">No CPS schools found within {radius} miles.</p>
                                ) : (
                                  <>
                                    {/* ---- Elementary list ---- */}
                                    {elem.length > 0 && (
                                      <div className="subwrap" id="elementary">
                                        <KypSubhead subsection={schoolSubsections.elementary}><span className="lbl">Elementary</span><span className="ct">{elem.length} within {radius} mi</span></KypSubhead>
                                        <div><div>{elem.map((s: any) => schoolRow(s))}</div></div>
                                      </div>
                                    )}

                                    {/* ---- Middle list (standalone only) ---- */}
                                    {middle.length > 0 && (
                                      <div className="subwrap" id="middleschools">
                                        <KypSubhead subsection={schoolSubsections.middle}><span className="lbl">Middle</span><span className="ct">{middle.length} within {radius} mi</span></KypSubhead>
                                        <div><div>{middle.map((s: any) => schoolRow(s))}</div></div>
                                      </div>
                                    )}

                                    {/* ---- High school list ---- */}
                                    {high.length > 0 && (
                                      <div className="subwrap" id="highschools">
                                        <KypSubhead subsection={schoolSubsections.high}><span className="lbl">High schools</span><span className="ct">{high.length} within {radius} mi</span></KypSubhead>
                                        <div><div>{high.map((s: any) => schoolRow(s))}</div></div>
                                      </div>
                                    )}

                                    <div className="kyp-src">
                                      Within {radius} mi · Source: {schoolsData?.dataSource} · <b>Boundary</b> = the school has an attendance area, not that this address falls inside it; address-level assignment has not been checked. <b>Open Enrollment</b> = application / lottery. Ratings are CPS School Quality Rating Policy (SQRP) levels — Level 1+ highest, then Level 1.
                                    </div>
                                  </>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                    </AccordionSection>

                    <AccordionSection {...accProps("entCulture")}>
                    {/* Entertainment & Culture */}
                      <div className="ecbox seccard" id="print-section-entertainment-culture">
                      {(isLoadingMichelin || isLoadingJBA || isLoadingMurals || isLoadingDesignatedLandmarks || isLoadingArtGalleries) ? (
                        <p className="text-sm text-muted-foreground pt-2">Loading...</p>
                      ) : (() => {
                        const mich = michelinData?.restaurants ?? [];
                        const jba: any[] = jbaData?.restaurants ?? [];
                        const murals: any[] = muralsData?.murals ?? [];
                        const lms: any[] = designatedLandmarksData?.landmarks ?? [];
                        const gals: any[] = artGalleriesData?.galleries ?? [];
                        const jbaNames = new Set(jba.map((j: any) => j.name));
                        const muralRad = muralsData?.radiusMiles ?? 0.5;
                        const lmRad = designatedLandmarksData?.radiusMiles ?? 1;
                        const galRad = (artGalleriesData as any)?.radiusMiles ?? 1;
                        const nearestGal = gals.length ? gals[0] : null;
                        const oldestLandmark = lms.filter((landmark: any) => landmark.dateBuilt).sort((a: any, b: any) => Number(a.dateBuilt) - Number(b.dateBuilt))[0];
                        const notableArchitects = [...new Set(lms.map((landmark: any) => landmark.architect).filter(Boolean))].slice(0, 3);
                        const cultureSubsections = buildSubsectionNumbers([
                          ['michelin', true], ['jamesBeard', true], ['murals', true], ['landmarks', true], ['galleries', true],
                        ]);

                        return (
                          <>
                            <div className="kyp-blocks hero three" data-testid="ent-culture-facts">
                              <div className="kyp-block ind">
                                <div className="bv">{mich.length}</div>
                                <div><div className="bl">Michelin Guide · 1 mi</div><div className="bd">{mich.length} of Chicago's {michelinData?.citywideTotal ?? '—'} listed restaurants</div></div>
                              </div>
                              <div className="kyp-block dark">
                                <div className="bv">{lms.length}</div>
                                <div><div className="bl">Landmarks · 1 mi</div><div className="bd">Oldest {oldestLandmark?.dateBuilt || 'year not reported'} · {notableArchitects.length ? notableArchitects.join(', ') : 'architects not reported'}</div></div>
                              </div>
                              <div className="kyp-block dark">
                                <div className="bv">{gals.length}</div>
                                <div><div className="bl">Art galleries · 1 mi</div><div className="bd">Nearest {nearestGal ? `${nearestGal.distanceMiles} mi` : 'none'} · City licence records</div></div>
                              </div>
                            </div>

                            {/* Michelin Guide Restaurants */}
                            <div className="ec-sub" id="ec-michelin" style={{ marginTop: mich.length + jba.length + murals.length + lms.length + gals.length > 0 ? undefined : 8 }}>
                              <KypSubhead subsection={cultureSubsections.michelin} data-testid="trigger-michelin-sub"><span className="lbl">Michelin Guide</span><span className="ct">{mich.length} within 1 mi</span></KypSubhead>
                              <div>
                              {mich.length > 0 ? (
                                <div data-testid="list-michelin-restaurants">
                                  {mich.map((r: any, idx: number) => (
                                    <div key={idx} className={`row${!ecShowAll.michelin && idx >= 6 ? ' culture-overflow' : ''}`} data-testid={`michelin-restaurant-${idx}`}>
                                      <div className="rtop">
                                        <div className="rnm">
                                          {r.googleUrl ? (
                                            <a href={r.googleUrl} target="_blank" rel="noopener noreferrer" className="name">{r.name}</a>
                                          ) : (
                                            <span className="name">{r.name}</span>
                                          )}
                                          {r.rating?.includes('Star') ? (
                                            <span className="aw bib">{'\u2605'.repeat(parseInt(r.rating) || 1)}</span>
                                          ) : r.rating === 'Bib Gourmand' ? (
                                            <span className="aw bib">Bib Gourmand</span>
                                          ) : r.rating === 'Selected' ? (
                                            <span className="aw sel">Selected</span>
                                          ) : (
                                            <span className="aw mich">{r.rating}</span>
                                          )}
                                          {jbaNames.has(r.name) && <span className="aw jb">James Beard</span>}
                                        </div>
                                        <span className="dist">{r.distanceMiles} mi</span>
                                      </div>
                                      <div className="meta">{r.cuisine} · {r.price} · {r.neighborhood}</div>
                                      <div className="addr">{r.address}</div>
                                    </div>
                                  ))}
                                  {mich.length > 6 && (
                                    <button type="button" className="more" onClick={() => setEcShowAll(s => ({ ...s, michelin: !s.michelin }))} data-testid="button-ec-michelin-more">
                                      {ecShowAll.michelin ? 'Show fewer' : `Show all ${mich.length} within 1 mile →`}
                                    </button>
                                  )}
                                  <div className="src">Source: Michelin Guide Chicago</div>
                                </div>
                              ) : (
                                <p className="text-sm text-muted-foreground py-2">{!geocode.data?.lat ? 'Geocoding required for restaurant data' : isMichelinError ? 'Unable to load Michelin Guide records.' : 'No Michelin Guide restaurants found within 1 mile'}</p>
                              )}
                              </div>
                            </div>

                            {/* James Beard Award Winners */}
                            <div className="ec-sub" id="ec-jamesbeard">
                              <KypSubhead subsection={cultureSubsections.jamesBeard} data-testid="trigger-jba-sub"><span className="lbl">James Beard</span><span className="ct">{jba.length} of {jbaData?.citywideTotal ?? '—'} citywide</span></KypSubhead>
                              <div>
                              {jba.length > 0 ? (
                                <div data-testid="list-jba-restaurants">
                                  {jba.map((r: any, idx: number) => (
                                    <div key={idx} className="row" data-testid={`jba-restaurant-${idx}`}>
                                      <div className="rtop">
                                        <div className="rnm">
                                          {r.googleUrl ? (
                                            <a href={r.googleUrl} target="_blank" rel="noopener noreferrer" className="name">{r.name}</a>
                                          ) : (
                                            <span className="name">{r.name}</span>
                                          )}
                                          <span className="aw jb">{r.category}{r.year ? ` · ${r.year}` : ''}</span>
                                        </div>
                                        <span className="dist">{r.distanceMiles} mi</span>
                                      </div>
                                      <div className="meta">{r.cuisine} · {r.price} · {r.neighborhood}</div>
                                      <div className="addr">{r.address}</div>
                                    </div>
                                  ))}
                                  <div className="src">Source: James Beard Foundation</div>
                                </div>
                              ) : (
                                <p className="text-sm text-muted-foreground py-2">{!geocode.data?.lat ? 'Geocoding required for restaurant data' : isJBAError ? 'Unable to load James Beard Foundation records.' : 'No James Beard Award winners within 1 mile.'}</p>
                              )}
                              </div>
                            </div>

                            {/* Registered Murals */}
                            <div className="ec-sub" id="ec-murals">
                              <KypSubhead subsection={cultureSubsections.murals} data-testid="trigger-murals-sub"><span className="lbl">Registered murals</span><span className="ct">{murals.length} within {muralRad} mi</span></KypSubhead>
                              <div>
                              {murals.length > 0 ? (
                                <div data-testid="list-murals">
                                  {murals.map((m: any, idx: number) => (
                                    <div key={idx} className={`row${!ecShowAll.murals && idx >= 6 ? ' culture-overflow' : ''}`} data-testid={`mural-item-${idx}`}>
                                      <div className="rtop">
                                        <div className="rnm">
                                          <span className="name">{m.title}</span>
                                          {m.yearInstalled && <span className="yr">{m.yearInstalled}</span>}
                                        </div>
                                        <span className="dist">{m.distanceMiles} mi</span>
                                      </div>
                                      <div className="meta">by {m.artist}{m.media ? ` · ${m.media}` : ''}</div>
                                      <a className="addr" href={`https://www.google.com/maps/search/?api=1&query=${m.latitude},${m.longitude}`} target="_blank" rel="noopener noreferrer" data-testid={`link-mural-address-${idx}`}>{m.address}</a>
                                    </div>
                                  ))}
                                  {murals.length > 6 && (
                                    <button type="button" className="more" onClick={() => setEcShowAll(s => ({ ...s, murals: !s.murals }))} data-testid="button-ec-murals-more">
                                      {ecShowAll.murals ? 'Show fewer' : `Show all ${murals.length} within ${muralRad} mi →`}
                                    </button>
                                  )}
                                  <div className="src">Source: Chicago Mural Registry (City of Chicago Data Portal)</div>
                                </div>
                              ) : (
                                <p className="text-sm text-muted-foreground py-2">{!geocode.data?.lat ? 'Geocoding required for mural data' : isMuralsError ? 'Unable to load Chicago Mural Registry records.' : `No registered murals found within ${muralRad} miles`}</p>
                              )}
                              </div>
                            </div>

                            {/* Architectural Landmarks */}
                            <div className="ec-sub" id="ec-landmarks">
                              <KypSubhead subsection={cultureSubsections.landmarks} data-testid="trigger-landmarks-designated-sub"><span className="lbl">Architectural landmarks</span><span className="ct">{lms.length} within {lmRad} mi</span></KypSubhead>
                              <div>
                              {lms.length > 0 ? (
                                <div data-testid="list-designated-landmarks">
                                  {lms.map((l: any, idx: number) => (
                                    <div key={idx} className={`row${!ecShowAll.landmarks && idx >= 4 ? ' culture-overflow' : ''}`} data-testid={`landmark-designated-item-${idx}`}>
                                      <div className="rtop">
                                        <div className="rnm">
                                          <span className="name">{l.name}</span>
                                          {l.dateBuilt && <span className="yr">Built {l.dateBuilt}</span>}
                                        </div>
                                        <span className="dist">{l.distanceMiles} mi</span>
                                      </div>
                                      {(l.architect || l.landmarkDate) && (
                                        <div className="meta">{l.architect ? `Architect: ${l.architect}` : ''}{l.architect && l.landmarkDate ? ' · ' : ''}{l.landmarkDate ? `Designated ${l.landmarkDate}` : ''}</div>
                                      )}
                                      <a className="addr" href={`https://www.google.com/maps/search/?api=1&query=${l.latitude},${l.longitude}`} target="_blank" rel="noopener noreferrer" data-testid={`link-landmark-designated-address-${idx}`}>{l.address}</a>
                                    </div>
                                  ))}
                                  {lms.length > 4 && (
                                    <button type="button" className="more" onClick={() => setEcShowAll(s => ({ ...s, landmarks: !s.landmarks }))} data-testid="button-ec-landmarks-more">
                                      {ecShowAll.landmarks ? 'Show fewer' : `Show all ${lms.length} within ${lmRad} mile →`}
                                    </button>
                                  )}
                                  <div className="src">Source: Chicago Landmarks (City of Chicago Data Portal)</div>
                                </div>
                              ) : (
                                <p className="text-sm text-muted-foreground py-2">{!geocode.data?.lat ? 'Geocoding required for landmark data' : isDesignatedLandmarksError ? 'Unable to load Chicago Landmarks records.' : 'No designated landmarks found within 1 mile'}</p>
                              )}
                              </div>
                            </div>

                            {/* Art Galleries */}
                            <div className="ec-sub" id="ec-galleries">
                              <KypSubhead subsection={cultureSubsections.galleries} data-testid="trigger-art-galleries-sub"><span className="lbl">Art galleries</span><span className="ct">{gals.length} within {galRad} mi</span></KypSubhead>
                              <div>
                              {gals.length > 0 ? (
                                <div data-testid="list-art-galleries">
                                  {gals.map((g: any, idx: number) => (
                                    <div key={idx} className={`row${!ecShowAll.galleries && idx >= 2 ? ' culture-overflow' : ''}`} data-testid={`art-gallery-item-${idx}`}>
                                      <div className="rtop">
                                        <div className="rnm">
                                          <span className="name">{g.businessName}</span>
                                          <span className="aw mich">License · {g.applicationType === 'ISSUE' ? 'New' : g.applicationType === 'C_LOC' ? 'Relocated' : 'Renewal'}</span>
                                        </div>
                                        <span className="dist">{g.distanceMiles} mi</span>
                                      </div>
                                      {g.startDate && (
                                        <div className="meta">Licensed {new Date(g.startDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</div>
                                      )}
                                      <a className="addr" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(g.businessName + ', ' + g.address + ', Chicago, IL')}`} target="_blank" rel="noopener noreferrer" data-testid={`link-art-gallery-address-${idx}`}>{g.address}</a>
                                    </div>
                                  ))}
                                  {gals.length > 2 && (
                                    <button type="button" className="more" onClick={() => setEcShowAll(s => ({ ...s, galleries: !s.galleries }))} data-testid="button-ec-galleries-more">
                                      {ecShowAll.galleries ? 'Show fewer' : `Show all ${gals.length} within ${galRad} mi →`}
                                    </button>
                                  )}
                                  <div className="src">Source: City of Chicago Business Licenses (Sale of Art)</div>
                                </div>
                              ) : (
                                <p className="text-sm text-muted-foreground py-2">{!geocode.data?.lat ? 'Geocoding required for gallery data' : isArtGalleriesError ? 'Unable to load City of Chicago Business License records.' : 'No art galleries found within 1 mile'}</p>
                              )}
                              </div>
                            </div>
                            <div className="kyp-src">Michelin Guide Chicago · James Beard Foundation · Chicago Mural Registry · Chicago Landmarks · City of Chicago Business Licenses (Sale of Art).</div>
                          </>
                        );
                      })()}
                      </div>
                    </AccordionSection>

          {/* Transit Proximity Section */}

          <AccordionSection {...accProps("permits")}>
            <div id="print-section-permits" className="space-y-5">
              {/* ---- A. Permit History ---- */}
              <div id="dob-permits">
                <KypSubhead className="first" subsection={permitSubsections.history}>
                  <span className="lbl">Permit History</span>
                  {dobDerived && dobDerived.allPermits.length > 0 && (
                    <span className="ct" data-testid="badge-dob-count">{dobDerived.allPermits.length}{dobDerived.permitYears ? ` · ${dobDerived.permitYears.earliest}–${dobDerived.permitYears.latest}` : ''}</span>
                  )}
                  <span className="rule" />
                </KypSubhead>
                <div>
                {isLoadingPermits ? (
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-4 w-1/2" />
                  </div>
                ) : permitsData?.parseError ? (
                  <p className="text-sm text-muted-foreground flex items-center gap-1"><AlertTriangle className="w-4 h-4" />Unable to parse address for permit lookup</p>
                ) : permitsData?.apiError ? (
                  <p className="text-sm text-muted-foreground flex items-center gap-1"><AlertTriangle className="w-4 h-4" />Could not fetch permit data</p>
                ) : dobDerived && dobDerived.allPermits.length > 0 ? (() => {
                  const d = dobDerived;
                  const fmt$ = (n: number) => '$' + Math.round(n).toLocaleString();
                  const fmtK = (n: number) => n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M` : n >= 1000 ? `$${Math.round(n / 1000)}K` : `$${Math.round(n)}`;
                  const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
                  const saleLabel = d.saleDateRaw ? new Date(d.saleDateRaw).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : null;
                  const cleanType = (t: string) => (t || '').replace(/^PERMIT\s*-\s*/i, '').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
                  // Display-only: sentence-case raw all-caps DOB scope text for legibility
                  const sentenceCase = (s: string) => {
                    const t = (s || '').trim();
                    if (!t || t !== t.toUpperCase()) return t;
                    return t.toLowerCase().replace(/(^\s*[a-z])|([.!?]\s+[a-z])/g, (c) => c.toUpperCase());
                  };
                  const permitCard = (permit: any, index: number) => {
                    const gc = (permit.contractors || []).find((c: any) => /GENERAL/i.test(c.type || '')) || (permit.contractors || [])[0] || null;
                    const gcLabel = gc?.type ? cleanType(gc.type) : 'General contractor';
                    return (
                      <div key={permit.id || index} className={`kyp-permit ${permit.eff === 'complete' ? 'good' : permit.eff === 'expired' ? 'att' : ''}`} data-testid={`permit-item-${index}`}>
                        <div className="ph">
                          <div className="pscope">{sentenceCase(permit.workDescription || '') || cleanType(permit.permitType)}</div>
                          {permit.estimatedCost != null && permit.estimatedCost > 0 && <div className="pcost">{fmt$(permit.estimatedCost)}</div>}
                        </div>
                        <div className="ptags">
                          <span className={`ptag ${permit.eff === 'complete' ? 'good' : 'att'}`}>{permit.eff === 'complete' ? 'Complete' : permit.eff === 'expired' ? 'Expired · not closed' : 'Open'}</span>
                          {permit.era && <span className="ptag era">{permit.era === 'current' ? 'Current owner' : 'Prior owner'}</span>}
                          <span className="ptag">{cleanType(permit.permitType)}</span>
                          {permit.architectType === 'Self-Certified' && <span className="ptag">Self-certified</span>}
                        </div>
                        <div className="pmeta">
                          <div><div className="pml">Permit no.</div><div className="pmv">{permit.permitNumber || '—'}{permit.issueDate ? ` · ${fmtDate(permit.issueDate)}` : ''}</div></div>
                          <div><div className="pml">Owner of record</div><div className="pmv">{permit.ownerName || '—'}</div></div>
                          <div><div className="pml">Architect</div>{permit.architectName && permit.architectName.toUpperCase().trim() !== (permit.ownerName || '').toUpperCase().trim() ? <div className="pmv">{permit.architectName}</div> : <div className="pmv dim">— (not required)</div>}</div>
                          <div><div className="pml">{gcLabel}</div><div className="pmv">{gc?.name || '—'}</div></div>
                        </div>
                      </div>
                    );
                  };
                  // Truncation: 3 current + 1 prior visible; the rest expand via the
                  // more-link and always print (hidden print:block) so nothing is lost.
                  const CUR_CAP = 3, PRIOR_CAP = 1;
                  const renderEraList = (permits: any[], cap: number, startIdx: number) => {
                    const visible = showAllPermits ? permits : permits.slice(0, cap);
                    const hidden = showAllPermits ? [] : permits.slice(cap);
                    return (
                      <>
                        {visible.map((p: any, i: number) => permitCard(p, startIdx + i))}
                        {hidden.length > 0 && <div className="hidden print:block">{hidden.map((p: any, i: number) => permitCard(p, startIdx + visible.length + i))}</div>}
                      </>
                    );
                  };
                  const hiddenCount = d.hasSaleDate
                    ? Math.max(0, d.currentPermits.length - CUR_CAP) + Math.max(0, d.priorPermits.length - PRIOR_CAP)
                    : Math.max(0, d.allPermits.length - (CUR_CAP + PRIOR_CAP));
                  return (
                    <>
                      <div className="kyp-blocks" style={d.notClosedCount > 0 ? undefined : { gridTemplateColumns: 'repeat(2,1fr)' }}>
                        <div className="kyp-block ind">
                          <div className="bv">{d.allPermits.length}</div>
                          <div><div className="bl">Permits on record</div><div className="bd">{d.permitYears ? `${d.permitYears.earliest} – ${d.permitYears.latest} · ` : ''}15-yr window</div></div>
                        </div>
                        <div className="kyp-block dark">
                          <div className="bv">{d.totalCost > 0 ? fmtK(d.totalCost) : '—'}</div>
                          <div><div className="bl">Declared value</div><div className="bd">{d.totalCost > 0 ? 'across all permitted work' : 'no declared values on record'}</div></div>
                        </div>
                        {d.notClosedCount > 0 && (
                          <div className="kyp-block orange">
                            <div className="bv">{d.notClosedCount}</div>
                            <div><div className="bl">Not closed out</div><div className="bd">no final inspection recorded</div></div>
                          </div>
                        )}
                      </div>
                      {!d.hasSaleDate && (
                        <p className="dob-basis">
                          No recorded sale date was found for this property, so permits are shown as one list — the current-vs-prior-owner split couldn't be computed.
                        </p>
                      )}
                      {d.hasSaleDate ? (
                        <>
                          <div className="kyp-eradiv">
                            <span className="lbl">Under current ownership</span>
                            <span className="meta">since {saleLabel} · {d.currentPermits.length} permit{d.currentPermits.length !== 1 ? 's' : ''}{d.currentCost > 0 ? ` · ${fmt$(d.currentCost)}` : ''}</span>
                            <span className="ln" />
                          </div>
                          {d.currentPermits.length > 0
                            ? renderEraList(d.currentPermits, CUR_CAP, 0)
                            : <p className="dob-noera">No permits pulled under current ownership.</p>}
                          {d.priorPermits.length > 0 && (
                            <>
                              <div className="kyp-eradiv">
                                <span className="lbl">Under prior ownership</span>
                                <span className="meta">before {saleLabel} · {d.priorPermits.length} permit{d.priorPermits.length !== 1 ? 's' : ''}{d.priorCost > 0 ? ` · ${fmt$(d.priorCost)}` : ''}</span>
                                <span className="ln" />
                              </div>
                              {renderEraList(d.priorPermits, PRIOR_CAP, d.currentPermits.length)}
                            </>
                          )}
                        </>
                      ) : (
                        renderEraList(d.allPermits, CUR_CAP + PRIOR_CAP, 0)
                      )}
                      {(hiddenCount > 0 || showAllPermits) && (
                        <span className="kyp-morelink no-print" role="button" tabIndex={0} onClick={() => setShowAllPermits(!showAllPermits)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setShowAllPermits(!showAllPermits); } }} data-testid="button-toggle-all-permits">
                          {showAllPermits ? 'Show fewer permits ↑' : `Show all ${d.allPermits.length} permits →`}
                        </span>
                      )}
                    </>
                  );
                })() : (
                  <p className="text-sm text-muted-foreground">No building permits on record for this address.</p>
                )}
                </div>
              </div>

              {/* ---- B. Professionals who worked on this building ---- */}
              {dobDerived && dobDerived.professionals.length > 0 && (() => {
                const fmt$ = (n: number) => '$' + Math.round(n).toLocaleString();
                return (
                  <div data-testid="dob-professionals">
                    <KypSubhead subsection={permitSubsections.professionals}>
                      <span className="lbl">Professionals who worked on this building</span>
                      <span className="ct">{dobDerived.professionals.length} · most recent first</span>
                      <span className="rule" />
                    </KypSubhead>
                    <div>
                    {dobDerived.professionals.map((pro, pi) => {
                      const enr = dobEnrichFor(pro.name);
                      const isExpediter = /EXPEDIT/i.test(pro.role);
                      const rankingView = pro.isDesign ? 'architect-rankings' : isExpediter ? 'expeditor-rankings' : 'gc-rankings';
                      return (
                        <div key={pro.key} className={`kyp-procard ${pro.era === 'prior' ? 'prior' : ''}`} data-testid={`dob-pro-${pi}`}>
                          <div className="ptop">
                            <span className="prole">{pro.role}</span>
                            <span className="pnm">{pro.name}</span>
                            {pro.era && <span className="pera">{pro.era === 'current' ? 'Current owner' : 'Prior owner'}</span>}
                          </div>
                          <div className="phere">
                            <b>Here:</b> <span className="n">{pro.permitIds.size}</span> permit{pro.permitIds.size !== 1 ? 's' : ''}
                            {pro.value > 0 && <> — <span className="n">{fmt$(pro.value)}</span></>}
                            {' '}· latest {pro.latestYear}
                          </div>
                          {enr?.matched && (enr.certs?.length || 0) > 0 && (
                            <div className="kyp-pcerts">
                              {enr.certs.map((c) => <span key={c} className="kyp-cert" data-testid={`cert-${c.toLowerCase()}`}>{c}</span>)}
                            </div>
                          )}
                          <div className="pcity">
                            {isLoadingDobEnrichment ? (
                              <span>Checking citywide records…</span>
                            ) : enr?.matched && enr.citywide ? (
                              <>
                                <span><b>Citywide · 5 yr</b> — {enr.citywide.permits.toLocaleString()} permits{enr.citywide.lastActiveYear ? ` · last active ${enr.citywide.lastActiveYear}` : ''} · {enr.citywide.mix}</span>
                                <a className="pview" href={`/discovery?view=${rankingView}&highlight=${encodeURIComponent(pro.name)}&search=${encodeURIComponent(pro.name)}`} target="_blank" rel="noopener noreferrer">View this record →</a>
                              </>
                            ) : (
                              <span>No confident citywide match — showing this property's record only.</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    <div className="kyp-footnote">
                      Every professional on the building's permits is listed — a starting point, not a recommendation. Citywide figures are <b>permit activity, not a quality rating</b>; matches are made by firm name, and where we can't match confidently only this property's record is shown. Verify licensing and references before relying on any firm.
                    </div>
                    </div>
                  </div>
                );
              })()}

              {/* ---- C. Building Violations ---- */}
              <div id="dob-violations">
                <KypSubhead subsection={permitSubsections.violations}>
                  <span className="lbl">Building Violations</span>
                  {violationsData && !violationsData.parseError && !violationsData.apiError && (
                    <span className="ct">{violationsData.openViolations || 0} open · {((violationsData as any).olderViolations || []).length} historical</span>
                  )}
                  <span className="rule" />
                </KypSubhead>
                <div>
                {isLoadingViolations ? (
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-4 w-2/3" />
                  </div>
                ) : violationsData?.parseError ? (
                  <p className="text-sm text-muted-foreground flex items-center gap-1"><AlertTriangle className="w-4 h-4" />Unable to parse address for violation lookup</p>
                ) : violationsData?.apiError ? (
                  <p className="text-sm text-muted-foreground flex items-center gap-1"><AlertTriangle className="w-4 h-4" />Could not fetch violation data</p>
                ) : violationsData ? (() => {
                  const v: any = violationsData;
                  const openCount = v.openViolations || 0;
                  const older: any[] = v.olderViolations || [];
                  const olderSummary = v.olderViolationsSummary;
                  const saleTime = dobDerived?.hasSaleDate && dobDerived.saleDateRaw ? new Date(dobDerived.saleDateRaw).getTime() : null;
                  const isComplied = (viol: any) => /compl/i.test(viol.violationStatus || '');
                  const staleOpenCount = older.filter(o => !isComplied(o)).length;
                  const fmtVDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
                  return (
                    <>
                      <div className="kyp-blocks" style={{ gridTemplateColumns: older.length > 0 ? 'repeat(2,1fr)' : '1fr' }} data-testid="dob-violations-hero">
                        <div className={`kyp-block ${openCount === 0 ? 'grn' : 'bad'}`}>
                          <div className="bv">{openCount}</div>
                          <div>
                            <div className="bl">Open violations</div>
                            <div className="bd">{openCount === 0 ? `clean record, last 5 years${v.totalViolationsLast5Years === 0 && !olderSummary ? ' — clean record overall' : ''}` : 'unresolved building-code violations — review below'}</div>
                          </div>
                        </div>
                        {older.length > 0 && (
                          <div className="kyp-block slate">
                            <div className="bv">{older.length}</div>
                            <div>
                              <div className="bl">Historical records</div>
                              <div className="bd">{olderSummary && olderSummary.earliestYear !== olderSummary.latestYear ? `${olderSummary.earliestYear} – ${olderSummary.latestYear}` : olderSummary?.earliestYear || ''}{saleTime !== null && older.every(o => new Date(o.violationDate).getTime() < saleTime) ? ' · all prior owner' : ''}</div>
                            </div>
                          </div>
                        )}
                      </div>

                      {openCount > 0 && v.violations && v.violations.length > 0 && (
                        <div className="mb-2">
                          {v.violations.map((viol: any, vi: number) => (
                            <div key={viol.id || vi} className="kyp-viol" data-testid={`dob-open-violation-${vi}`}>
                              <span className="vchip open">Open</span>
                              <div className="vbody">
                                <div className="vsc">{viol.violationDescription}</div>
                                <div className="vmeta">Issued {fmtVDate(viol.violationDate)}{viol.violationCode ? ` · ${viol.violationCode}` : ''}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {older.length > 0 && (
                        <>
                          <span className="kyp-morelink no-print" role="button" tabIndex={0} onClick={() => setShowOlderViolationsList(!showOlderViolationsList)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setShowOlderViolationsList(!showOlderViolationsList); } }} data-testid="button-toggle-older-violations">
                            {showOlderViolationsList ? 'Hide historical records ↑' : `Show ${older.length} historical record${older.length !== 1 ? 's' : ''} · older than 5 years →`}
                          </span>
                          <div className={showOlderViolationsList ? '' : 'hidden print:block'}>
                            {older.map((viol: any, vi: number) => {
                              const complied = isComplied(viol);
                              const yr = new Date(viol.violationDate).getFullYear();
                              const era = saleTime !== null ? (new Date(viol.violationDate).getTime() >= saleTime ? 'current owner' : 'prior owner') : null;
                              return (
                                <div key={viol.id || vi} className="kyp-viol" data-testid={`dob-hist-violation-${vi}`}>
                                  <span className={`vchip ${complied ? 'complied' : 'stale'}`}>{complied ? 'Complied' : `Open · ${yr}`}</span>
                                  <div className="vbody">
                                    <div className="vsc">{viol.violationDescription}</div>
                                    <div className="vmeta">Issued {fmtVDate(viol.violationDate)}{viol.statusDate ? ` · ${complied ? 'complied' : 'last status'} ${new Date(viol.statusDate).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}` : ''}{era ? ` · ${era}` : ''}</div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      )}

                      {staleOpenCount > 0 && (
                        <div className="kyp-caveat" data-testid="dob-violations-caveat">
                          <b>{staleOpenCount} historical record{staleOpenCount !== 1 ? 's' : ''} still show "Open," but {staleOpenCount !== 1 ? 'they are' : 'it is'} not a current problem.</b> {staleOpenCount !== 1 ? 'They' : 'It'} predate{staleOpenCount !== 1 ? '' : 's'} the current 5-year window and the city often never posts a final disposition on old cases. We treat records older than 5 years as historical, not active. If any matter to you, confirm current standing with the Department of Buildings.
                        </div>
                      )}
                    </>
                  );
                })() : (
                  <p className="text-sm text-muted-foreground">Unable to load violation history</p>
                )}
                </div>
              </div>

              {/* ---- D. Sidewalk Cafe Permits (kept as-is) ---- */}
              {isLoadingSidewalkCafe ? (
                <div className="pt-4 border-t border-border/40">
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : sidewalkCafeData?.permits?.length > 0 ? (
                <div className="pt-4 border-t border-border/40">
                  <h4 className="font-jbmono text-[11px] font-bold uppercase tracking-[0.14em] text-[#565651] flex items-center gap-2 mb-3">
                    <Coffee className="w-4 h-4" />
                    Sidewalk Cafe Permit{sidewalkCafeData.permits.length > 1 ? 's' : ''}
                  </h4>
                  <div className="space-y-2">
                    {sidewalkCafeData.permits.map((permit: any, idx: number) => (
                      <div key={permit.permitNumber || idx} className="border border-border p-3 text-sm space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-medium">{permit.doingBusinessAs || permit.legalName}</p>
                            {permit.doingBusinessAs && permit.legalName && permit.doingBusinessAs !== permit.legalName && (
                              <p className="text-xs text-muted-foreground">{permit.legalName}</p>
                            )}
                          </div>
                          <Badge className="text-xs shrink-0">
                            {permit.isActive ? 'Active' : 'Expired'}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                          {permit.issuedDate && (
                            <span>Issued: {new Date(permit.issuedDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                          )}
                          {permit.expirationDate && (
                            <span>Expires: {new Date(permit.expirationDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                          )}
                          {permit.permitNumber && (
                            <span>#{permit.permitNumber}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="kyp-src">Source: Chicago Data Portal (Building Permits &amp; Building Violations)</div>
            </div>
          </AccordionSection>

          {/* 04 · Ownership & Title — one evidence-first surface for transfers, debt and claims. */}
          <AccordionSection {...accProps("ownership")}>
            <motion.div id="print-section-ownership" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.12 }}>
              <OwnershipTitleSection pin={submittedPin || pinLookupData?.pin || null} city={facts?.city} pinLookupData={pinLookupData} lienData={lienData} debtSnapRec={debtSnapRec} isDebtSnapshotFetched={debtSnapFetched} isBuildingDebtSnapshot={buildDebtSnap.isPending || !!lienData?.detailsPending} debtSnapshotError={buildDebtSnap.error?.message || debtSnapReadError?.message || null} onRetryDebtSnapshot={lienData?.documents?.length && !lienData?.detailsPending ? retryDebtTimeline : undefined} lienDistress={lienDistress} isLoadingLiens={isCheckingTitle} relatedParcels={relatedParcels} address={run?.address} saleDerivation={saleDerivation} />
            </motion.div>
          </AccordionSection>

          <AccordionSection {...accProps("newBusinessLicenses")}>
            <div id="section-new-business-licenses">
              <NewBusinessLicensesSection
                data={nearbyLicensesData}
                isLoading={isLoadingNearbyLicenses}
                isError={isErrorNearbyLicenses}
              />
            </div>
          </AccordionSection>

          <AccordionSection {...accProps("crime")}>
            <div id="print-section-crime">
                      <div>
                      {isLoadingCrime ? (
                        <div className="space-y-2">
                          <Skeleton className="h-4 w-3/4" />
                          <Skeleton className="h-4 w-1/2" />
                        </div>
                      ) : crimeData && crimeData.nearby && crimeData.quarterMile ? (
                        <div className="kyp-sec">
                          <div className="kyp-content">
                            {(() => {
                              const CLIENT_VIOLENT = new Set(['HOMICIDE', 'CRIMINAL SEXUAL ASSAULT', 'CRIM SEXUAL ASSAULT', 'ROBBERY', 'ASSAULT', 'BATTERY', 'KIDNAPPING', 'HUMAN TRAFFICKING', 'SEX OFFENSE']);
                              const isViol = (t: string) => CLIENT_VIOLENT.has(t.toUpperCase());
                              const selected = crimeRadius === 'nearby' ? crimeData.nearby : crimeData.quarterMile;
                              const radiusLabel = crimeRadius === 'nearby' ? '250 ft' : 'quarter mile';
                              const ranked = Object.entries(selected.crimesByType).sort(([, a], [, b]) => Number(b) - Number(a));
                              const max = Number(ranked[0]?.[1] || 1);
                              const violCount = ranked.filter(([t]) => isViol(t)).reduce((s, [, c]) => s + Number(c), 0);
                              const violNames = ranked.filter(([t]) => isViol(t)).map(([t]) => t.toLowerCase()).join(', ');
                              const qm = crimeData.quarterMile.totalCrimes, nb = crimeData.nearby.totalCrimes;
                              const violPct = Math.round((violCount / Math.max(1, selected.totalCrimes)) * 100);
                              const blk = crimeTractData?.violent ? tierBlock(crimeTier(crimeTractData.violent.saferThanPercent)) : 'slate';
                              return (
                                <div id="crime-breakdown">
                                  <KypSubhead subsection={1}><span className="lbl">Around this address</span><span className="ct">trailing 12 mo</span><span className="rule" /></KypSubhead>
                                  <div>
                                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 6 }}>
                                    <button type="button" className={`kyp-block count ${blk}`} data-testid="crime-radius-250ft" aria-pressed={crimeRadius === 'nearby'} onClick={() => setCrimeRadius('nearby')}
                                         style={{ cursor: 'pointer', border: 'none', textAlign: 'left', font: 'inherit', boxShadow: crimeRadius === 'nearby' ? '0 0 0 2px var(--kyp-indigoL)' : 'none' }}>
                                      <div className="bv">{nb.toLocaleString()}</div><div><div className="bl">Within 250 ft · my block</div><div className="bd">trailing 12 months</div></div>
                                    </button>
                                    <button type="button" className={`kyp-block count ${blk}`} data-testid="crime-radius-quarter" aria-pressed={crimeRadius === 'quarterMile'} onClick={() => setCrimeRadius('quarterMile')}
                                         style={{ cursor: 'pointer', border: 'none', textAlign: 'left', font: 'inherit', boxShadow: crimeRadius === 'quarterMile' ? '0 0 0 2px var(--kyp-indigoL)' : 'none' }}>
                                      <div className="bv">{qm.toLocaleString()}</div><div><div className="bl">Within quarter mile</div><div className="bd">trailing 12 months</div></div>
                                    </button>
                                  </div>
                                  {ranked.length === 0 ? (
                                    <p className="text-sm text-muted-foreground">No incidents within {radiusLabel} in the last 12 months.</p>
                                  ) : (<>
                                    <div className="kyp-charttitle">Breakdown by type · {radiusLabel}</div>
                                    <div className="kyp-leg">
                                      <span className="kyp-lg"><span className="ln" style={{ background: 'var(--kyp-indigoL)' }} />Property / petty</span>
                                      <span className="kyp-lg"><span className="ln" style={{ background: 'var(--kyp-bad)' }} />Violent</span>
                                    </div>
                                    {ranked.map(([type, count]) => {
                                      const cat = isViol(type) ? 'red' : 'ind';
                                      return (
                                        <div className="kyp-hbar" key={type} title={`${type}: ${count}`}>
                                          <span className="hl"><span className={`tick ${cat}`} />{type.charAt(0) + type.slice(1).toLowerCase()}</span>
                                          <span className="htrack"><i className={cat} style={{ width: `${(Number(count) / max) * 100}%` }}><b className="hbar-count">{count}</b></i></span>
                                        </div>
                                      );
                                    })}
                                    <div className="kyp-hsum">Violent types{violNames ? ` (${violNames})` : ''} make up <b>{violCount} of {selected.totalCrimes.toLocaleString()}</b> incidents — about <b>{violPct}%</b>.</div>
                                  </>)}
                                  </div>
                                </div>
                              );
                            })()}

                            {crimeTractData?.violent && crimeTractData?.property && (
                              <div id="crime-area-ranking" data-testid="crime-area-ranking">
                                <KypSubhead subsection={2}>
                                  <span className="lbl">{facts?.communityArea ? `${facts.communityArea} community area` : 'Community area'}</span>
                                  <span className="ct">per capita · last full year</span><span className="rule" />
                                </KypSubhead>
                                <div>
                                {[
                                  { key: 'violent', label: 'Violent crime · per 1,000 residents', d: crimeTractData.violent },
                                  { key: 'property', label: 'Property & other crime · per 1,000 residents', d: crimeTractData.property },
                                ].map(({ key, label, d }) => {
                                  const t = crimeTier(d.saferThanPercent);
                                  return (
                                    <div className="kyp-cmp" key={key}>
                                      <div className="kyp-cmptop"><span className="kyp-cmplab">{label}</span><span className={`kyp-pill ${t}`} data-testid={`crime-status-badge-${key}`}>{d.tier} · safer than {d.saferThanPercent}%</span></div>
                                      <div className="kyp-track">
                                        <div className="fill" style={{ width: `${d.saferThanPercent}%`, background: tierFill(t) }} />
                                        <div className="tick" style={{ left: '50%' }}><span className="tlab">City median</span></div>
                                      </div>
                                      {d.ratePer1000 != null && <div className="kyp-cap"><b>{d.ratePer1000} {key === 'violent' ? 'violent' : 'property'} crimes per 1,000 residents</b> — safer than {d.saferThanPercent}% of all Chicago community areas.</div>}
                                    </div>
                                  );
                                })}
                                {crimeTractData.trend && crimeTractData.trend.years.length >= 2 && (() => {
                                  const years = crimeTractData.trend!.years;
                                  const yoy = crimeTractData.trend!.yoyPercent;
                                  const threeYr = crimeTractData.trend!.threeYearPercent;
                                  const maxCount = Math.max(...years.map(y => y.count), 1);
                                  const falling = yoy != null && yoy <= 0;
                                  return (
                                    <div className={`kyp-ytrend${falling ? '' : ' att'}`}>
                                      <div className="yttop">
                                        <span className="kyp-charttitle" style={{ margin: 0 }}>All incidents · full calendar years</span>
                                        {yoy != null && (
                                          <span className={`kyp-pill ${falling ? 'good' : 'att'}`} data-testid="crime-status-badge-trend">
                                            {falling ? '▼ Down' : '▲ Up'} {Math.abs(yoy)}% YoY{threeYr != null && ` · ${Math.abs(threeYr)}% since ${years[0].year}`}
                                          </span>
                                        )}
                                      </div>
                                      <div className="ytbars">
                                        {years.map((y, i) => (
                                          <div key={y.year} className={`kyp-ytcol${i === years.length - 1 ? ' cur' : ''}`}>
                                            <span className="v">{y.count.toLocaleString()}</span>
                                            <span className="bar" style={{ height: `${Math.max(8, Math.round((y.count / maxCount) * 100))}%` }} />
                                            <span className="yr">{y.year}</span>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  );
                                })()}
                                </div>
                              </div>
                            )}
                            <div className="kyp-src">Source: Chicago Data Portal — crimes reported to CPD{crimeTractData?.perCapita ? ' · rates per 2023 ACS population · rankings use the last full calendar year' : ''}.</div>
                          </div>
                        </div>
                      ) : (crimeData?.nearby?.apiError || crimeData?.quarterMile?.apiError) ? (
                        <p className="text-sm text-muted-foreground flex items-center gap-1">
                          <AlertTriangle className="w-4 h-4" />
                          Could not fetch crime data
                        </p>
                      ) : !geocode.data?.lat ? (
                        <p className="text-sm text-muted-foreground">Geocoding required for crime statistics</p>
                      ) : (
                        <p className="text-sm text-muted-foreground">Unable to load crime statistics</p>
                      )}
                      </div>
            </div>
          </AccordionSection>

          <AccordionSection {...accProps("transit")}>
          <motion.div
            id="print-section-transit"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.19 }}
          >
                {isLoadingTransit ? (
                  <div className="space-y-3">
                    <Skeleton className="h-6 w-2/3" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-3/4" />
                  </div>
                ) : transitData ? (
                  <div className="space-y-4">
                    {/* ===== Transit at a Glance ===== */}
                    {(() => {
                      const nearestRail = transitData.ctaRail?.[0] ?? null;
                      const nearestMetra = transitData.metra?.[0] ?? null;
                      const busStops = transitData.ctaBus || [];
                      const wm = (mi: number) => Math.max(1, Math.round(Number(mi) * 20));
                      // Access tier — must mirror the server rule exactly:
                      // Strong = rapid transit ≤ ~10-min walk (0.5 mi) AND 2+ bus routes ≤ ~5-min walk (0.25 mi)
                      const rapidWithin10 = [nearestRail, nearestMetra].some(s => s && Number(s.distance) <= 0.5);
                      const closeBusRoutes = busStops.filter(s => Number(s.distance) <= 0.25).length;
                      const accessTier = rapidWithin10 && closeBusRoutes >= 2 ? 'Strong' : (rapidWithin10 || closeBusRoutes >= 2) ? 'Moderate' : 'Limited';
                      const tierCls = accessTier === 'Strong' ? 'good' : accessTier === 'Moderate' ? 'neu' : 'bad';
                      const topBusDirs = busStops.slice(0, 2).map(s => s.direction).filter(Boolean);
                      const coversBoth = topBusDirs.length === 2 && topBusDirs[0] !== topBusDirs[1];
                      const dirChip = (d?: 'NS' | 'EW') => d ? (
                        <span className="tz-dir">
                          <svg viewBox="0 0 24 24" strokeWidth="2.5" strokeLinecap="round">
                            {d === 'NS' ? <><line x1="12" y1="4" x2="12" y2="20" /><polyline points="8 8 12 4 16 8" /><polyline points="8 16 12 20 16 16" /></>
                              : <><line x1="4" y1="12" x2="20" y2="12" /><polyline points="8 8 4 12 8 16" /><polyline points="16 8 20 12 16 16" /></>}
                          </svg>
                          {d === 'NS' ? 'N–S' : 'E–W'}
                        </span>
                      ) : null;
                      return (
                        <div id="transit-glance" data-testid="transit-glance">
                          <KypSubhead className="fam-indigo" subsection={transitSubsections.glance} style={{marginTop:6}}><span className="lbl">Closest Mode of Transport</span><span className="rule"/></KypSubhead>
                          <div>
                          {<div className="kyp-modes">
                            {/* Bus */}
                            <div className="kyp-mtile" data-testid="glance-mode-bus">
                              {busStops.length ? (
                                <>
                                  <div className="kyp-mtw"><span className="big">{wm(busStops[0].distance)}</span><span className="u">min walk</span></div>
                                  <div className="kyp-mtbody">
                                    <div className="kyp-mth">CTA Bus</div>
                                    <div className="kyp-mtn">{String(busStops[0].routes?.[0] ?? '').match(/^X?\d+[A-Z]?/i)?.[0] ?? busStops[0].routes?.[0]}{dirChip(busStops[0].direction)}</div>
                                    {busStops[1] && (
                                      <div className="kyp-mts">
                                        Also <b>{String(busStops[1].routes?.[0] ?? '').match(/^X?\d+[A-Z]?/i)?.[0] ?? busStops[1].routes?.[0]}</b>{dirChip(busStops[1].direction)} · {wm(busStops[1].distance)} min walk
                                      </div>
                                    )}
                                    <div className="kyp-mts">
                                      {coversBoth
                                        ? <>Covers both <b>N–S &amp; E–W</b> travel</>
                                        : <>{busStops.length} route{busStops.length !== 1 ? 's' : ''} within ½ mi</>}
                                    </div>
                                  </div>
                                </>
                              ) : (
                                <div className="kyp-mtbody"><div className="kyp-mth">CTA Bus</div><div className="kyp-mts">No routes within ½ mi</div></div>
                              )}
                            </div>
                            {/* CTA L */}
                            <div className="kyp-mtile" data-testid="glance-mode-rail">
                              {nearestRail ? (
                                <>
                                  <div className="kyp-mtw"><span className="big">{wm(nearestRail.distance)}</span><span className="u">min walk</span></div>
                                  <div className="kyp-mtbody">
                                    <div className="kyp-mth">CTA L</div>
                                    <div className="kyp-mtn">{nearestRail.stopName.split(/[-/]/)[0].trim()}</div>
                                    <div className="kyp-mtpills">
                                      {nearestRail.routes.map((r, ri) => (
                                        <span key={ri} className="kyp-linepill" style={{ background: getRouteHexColors([r])[0] }}>{r.replace(/ Line$/i, '')} Line</span>
                                      ))}
                                    </div>
                                    <div className="kyp-mts">{Number(nearestRail.distance).toFixed(2)} mi · nearest of {transitData.ctaRail.length} station{transitData.ctaRail.length !== 1 ? 's' : ''} within 2 mi</div>
                                  </div>
                                </>
                              ) : (
                                <div className="kyp-mtbody"><div className="kyp-mth">CTA L</div><div className="kyp-mts">No L stations within 2 mi</div></div>
                              )}
                            </div>
                            {/* Metra */}
                            <div className="kyp-mtile" data-testid="glance-mode-metra">
                              {nearestMetra ? (
                                <>
                                  <div className="kyp-mtw"><span className="big">{wm(nearestMetra.distance)}</span><span className="u">min walk</span></div>
                                  <div className="kyp-mtbody">
                                    <div className="kyp-mth">Metra</div>
                                    <div className="kyp-mtn">{nearestMetra.stopName}</div>
                                    <div className="kyp-mtpills">
                                      {nearestMetra.routes.map((r: string, ri: number) => (
                                        <span key={ri} className="kyp-linepill" style={{ background: getMetraRouteHex(r) }}>{r}</span>
                                      ))}
                                    </div>
                                    <div className="kyp-mts">{Number(nearestMetra.distance).toFixed(2)} mi · nearest of {transitData.metra.length} station{transitData.metra.length !== 1 ? 's' : ''} within 2 mi</div>
                                  </div>
                                </>
                              ) : (
                                <div className="kyp-mtbody"><div className="kyp-mth">Metra</div><div className="kyp-mts">No Metra stations within 2 mi</div></div>
                              )}
                            </div>
                          </div>}
                          </div>
                        </div>
                      );
                    })()}
                    {/* CTA Rail */}
                    {transitData.ctaRail.length > 0 && (
                      <div>
                        <KypSubhead className="fam-indigo" subsection={transitSubsections.ctaRail}><span className="lbl">CTA Rail Stations</span><span className="ct">2 mi</span><span className="rule"/></KypSubhead>
                        <div className="mt-2">
                            <div className="space-y-1">
                              {transitData.ctaRail.map((stop, idx) => (
                                <div key={idx} className="kyp-row" data-testid={`rail-station-row-${idx}`}>
                                  <span className="kyp-rbar" style={{ background: getRouteHexColors([stop.routes[0]])[0] }} />
                                  <span className="kyp-rn kyp-station-lines">
                                    <span>{stop.stopName}</span>
                                    <span className="kyp-route-pills">
                                      {stop.routes.map((r, ri) => {
                                        const color = getRouteHexColors([r])[0];
                                         return <span key={ri} className="kyp-linepill" style={{ background: color }}>{r}</span>;
                                      })}
                                    </span>
                                  </span>
                                  <span className="kyp-rd">{stop.distance} mi</span>
                                </div>
                              ))}
                            </div>
                          </div>
                      </div>
                    )}

                    {/* CTA L Ridership Data */}
                    {transitData.ctaRail.length > 0 && (
                      <div id="transit-ridership">
                        <KypSubhead className="fam-indigo" subsection={transitSubsections.ctaRidership}><span className="lbl">CTA L Ridership</span><span className="rule"/></KypSubhead>
                        <div className="mt-2">
                            {isLoadingRidership ? (
                              <div className="space-y-3">
                                <Skeleton className="h-6 w-2/3" />
                                <Skeleton className="h-4 w-full" />
                                <Skeleton className="h-4 w-3/4" />
                              </div>
                            ) : ctaRidershipData?.stations?.length ? (
                              <div className="space-y-4">
                                {ctaRidershipData.stations.map((station: any, sIdx: number) => {
                                  const stationRoutes: string[] = closest2CtaRail.find((s: any) => s.stationId === station.stationId)?.routes
                                    || (Array.isArray(station.routes) && station.routes.length ? station.routes : []);
                                  return (
                                  <div key={sIdx} className="space-y-3">
                                    {<div className="kyp-rhead">
                                      <span className="kyp-rname" data-testid={`badge-ridership-station-${sIdx}`}>{station.stationName}</span>
                                      {stationRoutes.map((r: string, ri: number) => (
                                         <span key={ri} className="kyp-linepill" style={{ background: getRouteHexColors([r])[0] }}>{r}</span>
                                      ))}
                                      {station.weekdayRank > 0 && (
                                        <span className="kyp-rank" data-testid={`badge-ridership-rank-${sIdx}`}>#{station.weekdayRank} / {station.totalStationsRanked}</span>
                                      )}
                                      {station.trendPct !== null && (
                                        <span className={`kyp-trend ${station.trendPct >= 0 ? 'up' : 'down'}`} data-testid={`badge-ridership-trend-${sIdx}`}>
                                          {station.trendPct >= 0 ? '▲' : '▼'} {Math.abs(station.trendPct)}% · 3-yr
                                        </span>
                                      )}
                                    </div>}

                                    {station.latest && ((() => {
                                      const wd = station.latest.weekday, sa = station.latest.saturday, su = station.latest.sunday;
                                      const h = (n: number) => `${Math.max(6, Math.round((n / Math.max(wd, 1)) * 100))}%`;
                                      return (
                                        <div className="kyp-daybox">
                                          <div className="kyp-daytop">
                                            <div data-testid={`card-ridership-weekday-${sIdx}`}><div className="kyp-dbig">{wd.toLocaleString()}</div><div className="kyp-dbl">Avg weekday · entries/day</div></div>
                                            <div className="kyp-dtri">
                                              <div className="kyp-dcell" data-testid={`card-ridership-saturday-${sIdx}`}><div className="dv">{sa.toLocaleString()}</div><div className="dl">Sat</div></div>
                                              <div className="kyp-dcell" data-testid={`card-ridership-sunday-${sIdx}`}><div className="dv">{su.toLocaleString()}</div><div className="dl">Sun/Hol</div></div>
                                            </div>
                                          </div>
                                          <div className="kyp-daybars"><i style={{ height: "100%" }} /><i className="sat" style={{ height: h(sa) }} /><i className="sun" style={{ height: h(su) }} /></div>
                                          <div className="kyp-dlab"><span>Weekday</span><span>Sat</span><span>Sun/Hol</span></div>
                                        </div>
                                      );
                                    })())}

                                    {ctaRidershipData.systemStats && station.latest && (() => {
                                      // Single linear scale drives marker, ticks AND labels — never hardcode axis values.
                                      const v = Math.round(station.latest.weekday);
                                      const med = Math.round(ctaRidershipData.systemStats.median);
                                      const avg = Math.round(ctaRidershipData.systemStats.average);
                                      const scaleMax = Math.max(v, med, avg) * 1.15;
                                      const pos = (x: number) => `${Math.min(100, (x / scaleMax) * 100)}%`;
                                      const pctile = station.weekdayRank > 0 && station.totalStationsRanked > 0
                                        ? Math.round(((station.totalStationsRanked - station.weekdayRank) / station.totalStationsRanked) * 100) : null;
                                      const tier = pctile == null ? null : pctile > 70 ? 'Strong' : pctile >= 30 ? 'Moderate' : 'Limited';
                                      return (
                                        <div className="kyp-cmp" data-testid={`cmp-ridership-${sIdx}`}>
                                          <div className="kyp-cmptop">
                                            <span className="kyp-cmplab">vs. all {station.totalStationsRanked || ''} L stations · weekday avg</span>
                                            {tier && (
                                              <span className={`kyp-pill ${tier === 'Strong' ? 'good' : 'ctx'}`}>{tier} activity</span>
                                            )}
                                          </div>
                                          <div className="kyp-track">
                                            <div className="fill" style={{ width: pos(v) }} />
                                            <div className="tick" style={{ left: pos(med) }}><span className="tlab">Median</span></div>
                                            <div className="tick" style={{ left: pos(avg) }}><span className="tlab">Sys avg</span></div>
                                          </div>
                                          <div className="kyp-cap">
                                            <b>This station {v.toLocaleString()}</b> · Median {med.toLocaleString()} · System avg {avg.toLocaleString()}
                                            {pctile != null && <> — busier than {pctile}% of stations.</>}
                                          </div>
                                        </div>
                                      );
                                      return (
                                        <div className="tz-cmp" data-testid={`cmp-ridership-${sIdx}`}>
                                          <div className="tz-cmptop">
                                            <span className="l">vs. all {station.totalStationsRanked || ''} L stations (weekday avg)</span>
                                            {tier && (
                                              <span className={`tz-pill ${tier === 'Strong' ? 'good' : ''}`}><span className="d" />{tier} station activity</span>
                                            )}
                                          </div>
                                          <div className="tz-track">
                                            <div className="tz-tick" style={{ left: pos(med) }} />
                                            <div className="tz-tick" style={{ left: pos(avg) }} />
                                            <div className="tz-mk" style={{ left: pos(v) }} />
                                          </div>
                                          <div className="tz-labs"><span>0</span><span>{Math.round(scaleMax).toLocaleString()}</span></div>
                                          <div className="tz-cap">
                                            <b>This station {v.toLocaleString()}</b> · Median {med.toLocaleString()} · System avg {avg.toLocaleString()}
                                            {pctile != null && <> · busier than <b>{pctile}%</b> of stations</>}
                                          </div>
                                        </div>
                                      );
                                    })()}

                                  </div>
                                  );
                                })}

                                {(() => {
                                  const allStations = ctaRidershipData.stations.slice(0, 2);
                                  const hasData = allStations.some((s: any) => s.monthlyData?.length > 0);
                                  if (!hasData) return null;
                                  const allMonths = Array.from(new Set(allStations.flatMap((s: any) => s.monthlyData?.map((m: any) => m.month) || []))).sort();
                                  const chartData = allMonths.map(month => {
                                    const [y, m] = month.split('-');
                                    const point: any = { month: `${m}/${y.slice(2)}` };
                                    allStations.forEach((s: any, idx: number) => {
                                      const entry = s.monthlyData?.find((m: any) => m.month === month);
                                      point[`station${idx}`] = entry?.weekday || 0;
                                    });
                                    return point;
                                  });
                                  const stationColors = allStations.map((s: any) => getStationLineColor(s.stationId).hex);
                                  return (
                                    <div className="space-y-2 pt-2">
                                      {<div className="kyp-charttitle">Weekday trend · 36 months</div>}
                                      <div className="h-52 w-full" data-testid="chart-l-ridership-trend">
                                        <ResponsiveContainer width="100%" height="100%">
                                          <LineChart data={chartData} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                                            <CartesianGrid stroke="#eae8e2" vertical={false} />
                                            <XAxis dataKey="month" tick={{ fontSize: 10, fontFamily: 'var(--font-jbmono)', fill: '#8b8a84' }} tickLine={false} axisLine={{ stroke: '#eae8e2' }} interval={5} />
                                            <YAxis tick={{ fontSize: 10, fontFamily: 'var(--font-jbmono)', fill: '#8b8a84' }} tickFormatter={(v) => v >= 1000 ? `${(v/1000).toFixed(1)}k` : v} tickLine={false} axisLine={false} width={45} />
                                            <Tooltip
                                              formatter={(value: number, name: string) => {
                                                const idx = parseInt(name.replace('station', ''));
                                                return [value.toLocaleString() + '/day', allStations[idx]?.stationName || name];
                                              }}
                                              labelFormatter={(label) => `Month: ${label}`}
                                              contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }}
                                            />
                                            <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} formatter={(value) => { const idx = parseInt(value.replace('station', '')); return allStations[idx]?.stationName || value; }} />
                                            {allStations.map((_: any, idx: number) => (
                                              <Line key={idx} type="monotone" dataKey={`station${idx}`} stroke={stationColors[idx]} strokeWidth={2} strokeLinecap="round" strokeDasharray={stationColors.slice(0, idx).includes(stationColors[idx]) ? '6 4' : undefined} dot={false} activeDot={{ r: 4 }} />
                                            ))}
                                          </LineChart>
                                        </ResponsiveContainer>
                                      </div>
                                    </div>
                                  );
                                })()}

                                {<div className="kyp-src">
                                    Source: CTA L Station Entries, City of Chicago Data Portal. Data as of {ctaRidershipData.systemStats?.latestMonth}. Trend based on 36-month comparison.
                                  </div>}
                              </div>
                            ) : (
                              <p className="text-sm text-muted-foreground">
                                Ridership data not available for this station.
                              </p>
                            )}
                          </div>
                      </div>
                    )}

                    {/* Metra */}
                    {transitData.metra.length > 0 && (
                      <div>
                        <KypSubhead className="fam-indigo" subsection={transitSubsections.metra}><span className="lbl">Metra Stations & Ridership</span><span className="ct">2 mi</span><span className="rule"/></KypSubhead>
                          <div className="mt-2">
                            <div className="space-y-1">
                              {transitData.metra.map((stop, idx) => (
                                <div key={idx} className="kyp-row">
                                  <span className="kyp-rbar" style={{ background: getMetraRouteHex(stop.routes[0]) }} />
                                  <span className="kyp-rn kyp-station-lines">
                                    <span>{stop.stopName}</span>
                                    <span className="kyp-route-pills">
                                      {stop.routes.map((r: string, ri: number) => {
                                        const color = getMetraRouteHex(r);
                                        return <span key={ri} className="kyp-linepill" style={{ background: color }}>{r}</span>;
                                      })}
                                    </span>
                                  </span>
                                  <span className="kyp-rd">{stop.distance} mi</span>
                                </div>
                              ))}
                            </div>
                          </div>
                      </div>
                    )}

                    {/* Metra Ridership */}
                    {nearestMetraStopName && (metraRidershipData || isLoadingMetraRidership || metraLineData) && (
                      <div data-testid="trigger-metra-ridership-subsection">
                          <div className="mt-2 space-y-5">
                            {metraLineData && (() => {
                              const stations = (transitData?.metra ?? []).slice(0, 2);
                              const lineByName = new Map(metraLineData.lines.map((l) => [l.name, l]));
                              const uniqueLines: string[] = [];
                              stations.forEach((s: any) => (s.routes || []).forEach((r: string) => { if (lineByName.has(r) && !uniqueLines.includes(r)) uniqueLines.push(r); }));
                              if (uniqueLines.length === 0) return null;
                              const [uy, um] = metraLineData.meta.updatedThrough.split('-');
                              const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
                              const latestLabel = `${MONTH_NAMES[parseInt(um, 10) - 1]} ${uy}`;
                              const allMonths = Array.from(new Set(uniqueLines.flatMap((ln) => lineByName.get(ln)!.monthly.map((m) => m.month)))).sort();
                              const chartData = allMonths.map((month) => {
                                const [y, m] = month.split('-');
                                const point: any = { month: `${m}/${y.slice(2)}` };
                                uniqueLines.forEach((ln) => {
                                  const entry = lineByName.get(ln)!.monthly.find((mm) => mm.month === month);
                                  if (entry) point[ln] = entry.rides;
                                });
                                return point;
                              });
                              // Metra brand colors per line (same semantic-color exception as the CTA rail chart)
                              const zoneFor = (s: any): number | undefined =>
                                (s?.stationId && metraLineData.stationZonesById[s.stationId]) || metraLineData.stationZones[s?.stopName];
                              const zone = zoneFor(stations[0]);
                              const pairs = metraLineData.zoneFlows?.pairs;
                              let zoneFlowNote: string | null = null;
                              if (zone && pairs) {
                                let toDowntown = 0, within = 0, other = 0, total = 0;
                                Object.entries(pairs).forEach(([pair, riders]) => {
                                  const [a, b] = pair.split(' to ').map(Number);
                                  if (a !== zone && b !== zone) return;
                                  total += riders;
                                  if (a === zone && b === zone) within += riders;
                                  else if (a === 1 || b === 1) toDowntown += riders;
                                  else other += riders;
                                });
                                if (total > 0) {
                                  const pct = (n: number) => Math.round((n / total) * 100);
                                  const [zy, zm] = metraLineData.zoneFlows!.month.split('-');
                                  const zoneMonthLabel = `${MONTH_NAMES[parseInt(zm, 10) - 1]} ${zy}`;
                                  zoneFlowNote = zone === 1
                                    ? `Station is in fare Zone 1 (downtown). Of all Metra trips touching Zone 1 (${zoneMonthLabel}): ${pct(within)}% stay within downtown, ${pct(other + toDowntown)}% connect to outlying zones.`
                                    : `Station is in fare Zone ${zone}. Of all Metra trips touching Zone ${zone} (${zoneMonthLabel}): ${pct(toDowntown)}% connect to downtown (Zone 1), ${pct(within)}% stay within Zone ${zone}, ${pct(other)}% go to other outlying zones.`;
                                }
                              }
                              return (
                                <div className="space-y-4" data-testid="block-metra-line-ridership">
                                  <div className="space-y-3">
                                    {stations.map((s: any, si: number) => {
                                      const stationLines = (s.routes || []).filter((r: string) => lineByName.has(r));
                                      if (stationLines.length === 0) return null;
                                      const sZone = zoneFor(s);
                                      return (
                                        <div key={si} className="kyp-mcard" data-testid={`metra-line-station-${si}`}>
                                          <div className="kyp-mctop">
                                            <span className="kyp-rname" style={{ fontSize: 15 }}>{s.stopName}</span>
                                            <span className="kyp-rd">{s.distance} mi</span>
                                            {sZone && <span className="kyp-zb">Zone {sZone}</span>}
                                          </div>
                                          {stationLines.map((r: string, ri: number) => {
                                            const ld = lineByName.get(r)!;
                                            return (
                                              <div key={ri} className="kyp-mline" data-testid={`metra-line-row-${si}-${ri}`}>
                                                <span><span className="kyp-linepill" style={{ background: getMetraRouteHex(r) }}>{r}</span>{" "}<b>{ld.latest.rides.toLocaleString()}</b> riders/mo</span>
                                                {ld.yoyPct != null && (
                                                  <span className={`kyp-trend ${ld.yoyPct >= 0 ? 'up' : 'down'}`}>{ld.yoyPct >= 0 ? '▲' : '▼'} {Math.abs(ld.yoyPct)}% YoY</span>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      );
                                      return (
                                        <div key={si} className="rounded-lg border p-3 space-y-2" style={{ borderColor: '#eae8e2', background: si === 0 ? 'var(--sb-paper, #faf9f6)' : 'transparent' }} data-testid={`metra-line-station-${si}`}>
                                          <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-sm font-semibold" style={{ color: '#141414' }}>{s.stopName}</span>
                                            <span className="text-xs" style={{ fontFamily: 'var(--font-jbmono)', color: '#8b8a84' }}>{s.distance} mi</span>
                                            {sZone && (
                                              <Badge variant="outline" className="text-xs">Zone {sZone}</Badge>
                                            )}
                                          </div>
                                          <div className="space-y-1.5">
                                            {stationLines.map((r: string, ri: number) => {
                                              const ld = lineByName.get(r)!;
                                              return (
                                                <div key={ri} className="flex items-center gap-2 flex-wrap" data-testid={`metra-line-row-${si}-${ri}`}>
                                                  <span className="transit-line-pill" style={{ background: getMetraRouteHex(r) }}>{r}</span>
                                                  <span className="text-sm" style={{ color: '#565651' }}>{ld.latest.rides.toLocaleString()} riders/mo</span>
                                                  {ld.yoyPct != null && (
                                                    <Badge className="text-xs border-0" style={ld.yoyPct >= 0 ? { background: '#edf6ef', color: '#2f7d3f' } : { background: '#fbecea', color: '#b3311f' }}>
                                                      {ld.yoyPct >= 0 ? '+' : ''}{ld.yoyPct}% YoY
                                                    </Badge>
                                                  )}
                                                </div>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>

                                  <div className="space-y-2 pt-1">
                                    {<div className="kyp-charttitle">Monthly line ridership · 24 months, through {latestLabel}</div>}
                                    <div className="h-52 w-full" data-testid="chart-metra-line-ridership">
                                      <ResponsiveContainer width="100%" height="100%">
                                        <LineChart data={chartData} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                                          <CartesianGrid stroke="#eae8e2" vertical={false} />
                                          <XAxis dataKey="month" tick={{ fontSize: 10, fontFamily: 'var(--font-jbmono)', fill: '#8b8a84' }} tickLine={false} axisLine={{ stroke: '#eae8e2' }} interval={3} />
                                          <YAxis tick={{ fontSize: 10, fontFamily: 'var(--font-jbmono)', fill: '#8b8a84' }} tickFormatter={(v) => v >= 1000 ? `${Math.round(v / 1000)}k` : v} tickLine={false} axisLine={false} width={45} />
                                          <Tooltip
                                            formatter={(value: number, name: string) => [value.toLocaleString() + ' riders', name]}
                                            labelFormatter={(label) => `Month: ${label}`}
                                            contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }}
                                          />
                                          <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                                          {uniqueLines.map((ln) => (
                                            <Line key={ln} type="monotone" dataKey={ln} stroke={getMetraRouteHex(ln)} strokeWidth={2} strokeLinecap="round" dot={false} activeDot={{ r: 4 }} />
                                          ))}
                                        </LineChart>
                                      </ResponsiveContainer>
                                    </div>
                                  </div>

                                  {zoneFlowNote && (<div className="kyp-zone" data-testid="text-metra-zone-flows">{zoneFlowNote}</div>)}

                                  {<div className="kyp-src">
                                      Source: RTAMS Metra Monthly Ridership by Line / by Fare Zone, updated through {latestLabel}. Metra reports ridership at the line level only — figures are total monthly rides for each line, not boardings at an individual station. Dataset at{' '}
                                      <a href={metraLineData.meta.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">rtams.org</a>.
                                    </div>}
                                </div>
                              );
                            })()}
                            {isLoadingMetraRidership ? (
                              <div className="space-y-3">
                                <Skeleton className="h-6 w-2/3" />
                                <Skeleton className="h-4 w-full" />
                              </div>
                            ) : metraRidershipData ? (
                              <div className="space-y-4">
                                {<>
                                    {metraLineData && (
                                      <div className="kyp-title" style={{ fontSize: 14 }}>Station-level detail <span style={{ fontWeight: 400, color: 'var(--kyp-ink2)' }}>· {metraRidershipData.surveyYear} survey — last station-level count Metra conducted</span></div>
                                    )}
                                    <div className="kyp-rhead">
                                      <span className="kyp-rname" style={{ fontSize: 15 }} data-testid="badge-metra-ridership-station">{metraRidershipData.stationName}</span>
                                      {metraRidershipData.rank > 0 && (
                                        <span className="kyp-rank" data-testid="badge-metra-ridership-rank">#{metraRidershipData.rank} / {metraRidershipData.totalStations}</span>
                                      )}
                                      {metraRidershipData.boards2016 != null && metraRidershipData.boards2016 > 0 && (() => {
                                        const pct = Math.round(((metraRidershipData.boards2018 - metraRidershipData.boards2016) / metraRidershipData.boards2016) * 1000) / 10;
                                        return (
                                          <span className={`kyp-trend ${pct >= 0 ? 'up' : 'down'}`} data-testid="badge-metra-ridership-trend">
                                            {pct >= 0 ? '▲' : '▼'} {Math.abs(pct)}% since 2016
                                          </span>
                                        );
                                      })()}
                                    </div>
                                    <div className="kyp-blocks">
                                      <div className="kyp-block ind" data-testid="card-metra-ridership-boardings"><div className="bv">{metraRidershipData.boards2018.toLocaleString()}</div><div><div className="bl">Daily boardings</div><div className="bd">avg weekday · {metraRidershipData.surveyYear}</div></div></div>
                                      <div className="kyp-block dark" data-testid="card-metra-ridership-rank"><div className="bv">#{metraRidershipData.rank}</div><div><div className="bl">Station rank</div><div className="bd">of {metraRidershipData.totalStations} stations</div></div></div>
                                      {metraRidershipData.boards2006 != null && metraRidershipData.boards2006 > 0 && (
                                        <div className="kyp-block grn" data-testid="card-metra-ridership-2006"><div className="bv">{metraRidershipData.boards2006.toLocaleString()}</div><div><div className="bl">2006 baseline</div><div className="bd">boardings/day</div></div></div>
                                      )}
                                    </div>
                                  </>}

                                {(() => {
                                  const points = ([
                                    { year: '2006', boards: metraRidershipData.boards2006 },
                                    { year: '2014', boards: metraRidershipData.boards2014 },
                                    { year: '2016', boards: metraRidershipData.boards2016 },
                                    { year: '2018', boards: metraRidershipData.boards2018 },
                                  ] as { year: string; boards: number | null }[]).filter(p => p.boards != null && p.boards > 0);
                                  if (points.length < 2) return null;
                                  return (
                                    <div className="space-y-2 pt-2">
                                      {<div className="kyp-charttitle">Survey-year boardings trend</div>}
                                      <div className="h-40 w-full" data-testid="chart-metra-ridership-trend">
                                        <ResponsiveContainer width="100%" height="100%">
                                          <LineChart data={points} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                                            <CartesianGrid stroke="#eae8e2" vertical={false} />
                                            <XAxis dataKey="year" tick={{ fontSize: 10, fontFamily: 'var(--font-jbmono)', fill: '#8b8a84' }} tickLine={false} axisLine={{ stroke: '#eae8e2' }} />
                                            <YAxis tick={{ fontSize: 10, fontFamily: 'var(--font-jbmono)', fill: '#8b8a84' }} tickFormatter={(v) => v >= 1000 ? `${(v/1000).toFixed(1)}k` : v} tickLine={false} axisLine={false} width={45} />
                                            <Tooltip
                                              formatter={(value: number) => [value.toLocaleString() + '/day', 'Boardings']}
                                              labelFormatter={(label) => `Survey year: ${label}`}
                                              contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }}
                                            />
                                            <Line type="monotone" dataKey="boards" stroke="#3f51c5" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 4 }} />
                                          </LineChart>
                                        </ResponsiveContainer>
                                      </div>
                                    </div>
                                  );
                                })()}

                                {<div className="kyp-src">
                                    Source: RTAMS Metra Boarding &amp; Alighting Survey ({metraRidershipData.surveyYear}) · station-level boardings for {metraRidershipData.stationName}. Latest systemwide reports at{' '}
                                    <a href="https://metra.com/ridership-and-on-time-performance" target="_blank" rel="noopener noreferrer" className="underline">metra.com</a>.
                                  </div>}
                              </div>
                            ) : !metraLineData ? (
                              <p className="text-sm text-muted-foreground">No ridership data available for {nearestMetraStopName}.</p>
                            ) : null}
                          </div>
                      </div>
                    )}


                    {/* CTA Bus */}
                    {transitData.ctaBus.length > 0 && (
                      <div>
                        <KypSubhead className="fam-indigo" subsection={transitSubsections.ctaBus}><span className="lbl">CTA Bus Routes</span><span className="ct">0.5 mi</span><span className="rule"/></KypSubhead>
                          <div className="mt-2">
                            <div className="space-y-1">
                              {transitData.ctaBus.map((stop, idx) => (
                                <div key={idx} className="kyp-row">
                                  <span className="kyp-rbar" style={{ background: "var(--kyp-indigo)" }} />
                                  <span className="kyp-rn">{stop.routes[0] || stop.stopName} <span style={{ fontWeight: 400, color: "var(--kyp-ink2)" }}>at {stop.stopName}</span></span>
                                  <span className="kyp-rd">{stop.distance} mi</span>
                                </div>
                              ))}
                            </div>
                          </div>
                      </div>
                    )}

                    {/* CTA Bus Ridership Data */}
                    {transitData.ctaBus.length > 0 && (
                      <div>
                        <KypSubhead className="fam-indigo" subsection={transitSubsections.ctaBusRidership}><span className="lbl">CTA Bus Ridership</span><span className="rule"/></KypSubhead>
                        <div className="mt-2">
                            {isLoadingBusRidership ? (
                              <div className="space-y-3">
                                <Skeleton className="h-6 w-2/3" />
                                <Skeleton className="h-4 w-full" />
                                <Skeleton className="h-4 w-3/4" />
                              </div>
                            ) : ctaBusRidershipData?.routes?.length ? (
                              <div className="space-y-4">
                                {ctaBusRidershipData.routes.map((route: any, rIdx: number) => (
                                  <div key={rIdx} className="space-y-3">
                                    {<div className="kyp-rhead">
                                      <span className="kyp-rname" data-testid={`badge-bus-ridership-route-${rIdx}`}>#{route.route} {route.routeName}</span>
                                      {route.weekdayRank > 0 && (
                                        <span className="kyp-rank" data-testid={`badge-bus-ridership-rank-${rIdx}`}>#{route.weekdayRank} / {route.totalRoutesRanked}</span>
                                      )}
                                      {route.trendPct !== null && (
                                        <span className={`kyp-trend ${route.trendPct >= 0 ? 'up' : 'down'}`} data-testid={`badge-bus-ridership-trend-${rIdx}`}>
                                          {route.trendPct >= 0 ? '▲' : '▼'} {Math.abs(route.trendPct)}% · 3-yr
                                        </span>
                                      )}
                                    </div>}

                                    {route.latest && ((() => {
                                      const wd = Math.round(route.latest.weekday), sa = Math.round(route.latest.saturday), su = Math.round(route.latest.sunday);
                                      const h = (n: number) => `${Math.max(6, Math.round((n / Math.max(wd, 1)) * 100))}%`;
                                      return (
                                        <div className="kyp-daybox">
                                          <div className="kyp-daytop">
                                            <div data-testid={`card-bus-ridership-weekday-${rIdx}`}><div className="kyp-dbig">{wd.toLocaleString()}</div><div className="kyp-dbl">Avg weekday · riders/day</div></div>
                                            <div className="kyp-dtri">
                                              <div className="kyp-dcell" data-testid={`card-bus-ridership-saturday-${rIdx}`}><div className="dv">{sa.toLocaleString()}</div><div className="dl">Sat</div></div>
                                              <div className="kyp-dcell" data-testid={`card-bus-ridership-sunday-${rIdx}`}><div className="dv">{su.toLocaleString()}</div><div className="dl">Sun/Hol</div></div>
                                            </div>
                                          </div>
                                          <div className="kyp-daybars"><i style={{ height: "100%" }} /><i className="sat" style={{ height: h(sa) }} /><i className="sun" style={{ height: h(su) }} /></div>
                                          <div className="kyp-dlab"><span>Weekday</span><span>Sat</span><span>Sun/Hol</span></div>
                                        </div>
                                      );
                                    })())}

                                    {ctaBusRidershipData.systemStats && route.latest && (() => {
                                      // Single linear scale drives marker, ticks AND labels.
                                      const v = Math.round(route.latest.weekday);
                                      const med = Math.round(ctaBusRidershipData.systemStats.median);
                                      const avg = Math.round(ctaBusRidershipData.systemStats.average);
                                      const scaleMax = Math.max(v, med, avg) * 1.15;
                                      const pos = (x: number) => `${Math.min(100, (x / scaleMax) * 100)}%`;
                                      const pctile = route.weekdayRank > 0 && route.totalRoutesRanked > 0
                                        ? Math.round(((route.totalRoutesRanked - route.weekdayRank) / route.totalRoutesRanked) * 100) : null;
                                      const tier = pctile == null ? null : pctile > 70 ? 'Strong' : pctile >= 30 ? 'Moderate' : 'Limited';
                                      return (
                                        <div className="kyp-cmp" data-testid={`cmp-bus-ridership-${rIdx}`}>
                                          <div className="kyp-cmptop">
                                            <span className="kyp-cmplab">vs. all {route.totalRoutesRanked || ''} bus routes · weekday avg</span>
                                            {tier && (
                                              <span className={`kyp-pill ${tier === 'Strong' ? 'good' : 'ctx'}`}>{tier} activity</span>
                                            )}
                                          </div>
                                          <div className="kyp-track">
                                            <div className="fill" style={{ width: pos(v) }} />
                                            <div className="tick" style={{ left: pos(med) }}><span className="tlab">Median</span></div>
                                            <div className="tick" style={{ left: pos(avg) }}><span className="tlab">Sys avg</span></div>
                                          </div>
                                          <div className="kyp-cap">
                                            <b>This route {v.toLocaleString()}</b> · Median {med.toLocaleString()} · System avg {avg.toLocaleString()}
                                            {pctile != null && <> — busier than {pctile}% of routes.</>}
                                          </div>
                                        </div>
                                      );
                                      return (
                                        <div className="tz-cmp" data-testid={`cmp-bus-ridership-${rIdx}`}>
                                          <div className="tz-cmptop">
                                            <span className="l">vs. all {route.totalRoutesRanked || ''} bus routes (weekday avg)</span>
                                            {tier && (
                                              <span className={`tz-pill ${tier === 'Strong' ? 'good' : ''}`}><span className="d" />{tier} route activity</span>
                                            )}
                                          </div>
                                          <div className="tz-track">
                                            <div className="tz-tick" style={{ left: pos(med) }} />
                                            <div className="tz-tick" style={{ left: pos(avg) }} />
                                            <div className="tz-mk" style={{ left: pos(v) }} />
                                          </div>
                                          <div className="tz-labs"><span>0</span><span>{Math.round(scaleMax).toLocaleString()}</span></div>
                                          <div className="tz-cap">
                                            <b>This route {v.toLocaleString()}</b> · Median {med.toLocaleString()} · System avg {avg.toLocaleString()}
                                            {pctile != null && <> · busier than <b>{pctile}%</b> of routes</>}
                                          </div>
                                        </div>
                                      );
                                    })()}

                                  </div>
                                ))}

                                {(() => {
                                  const allRoutes = ctaBusRidershipData.routes.slice(0, 2);
                                  const hasData = allRoutes.some((r: any) => r.monthlyData?.length > 0);
                                  if (!hasData) return null;
                                  const allMonths = Array.from(new Set(allRoutes.flatMap((r: any) => r.monthlyData?.map((m: any) => m.month) || []))).sort();
                                  const chartData = allMonths.map(month => {
                                    const [y, m] = month.split('-');
                                    const point: any = { month: `${m}/${y.slice(2)}` };
                                    allRoutes.forEach((r: any, idx: number) => {
                                      const entry = r.monthlyData?.find((m: any) => m.month === month);
                                      point[`route${idx}`] = entry ? Math.round(entry.weekday) : 0;
                                    });
                                    return point;
                                  });
                                  // Bus series use the two indigo shades only — never CTA line or status colors.
                                  const lineColors = ['#2b3a9e', '#93a0da'];
                                  return (
                                    <div className="space-y-2 pt-2">
                                      {<div className="kyp-charttitle">Weekday trend · 36 months</div>}
                                      <div className="h-52 w-full" data-testid="chart-bus-ridership-trend">
                                        <ResponsiveContainer width="100%" height="100%">
                                          <LineChart data={chartData} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                                            <CartesianGrid stroke="#eae8e2" vertical={false} />
                                            <XAxis dataKey="month" tick={{ fontSize: 10, fontFamily: 'var(--font-jbmono)', fill: '#8b8a84' }} tickLine={false} axisLine={{ stroke: '#eae8e2' }} interval={5} />
                                            <YAxis tick={{ fontSize: 10, fontFamily: 'var(--font-jbmono)', fill: '#8b8a84' }} tickFormatter={(v) => v >= 1000 ? `${(v/1000).toFixed(1)}k` : v} tickLine={false} axisLine={false} width={45} />
                                            <Tooltip
                                              formatter={(value: number, name: string) => {
                                                const idx = parseInt(name.replace('route', ''));
                                                const r = allRoutes[idx];
                                                return [value.toLocaleString() + '/day', r ? `#${r.route} ${r.routeName}` : name];
                                              }}
                                              labelFormatter={(label) => `Month: ${label}`}
                                              contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }}
                                            />
                                            <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} formatter={(value) => { const idx = parseInt(value.replace('route', '')); const r = allRoutes[idx]; return r ? `#${r.route} ${r.routeName}` : value; }} />
                                            {allRoutes.map((_: any, idx: number) => (
                                              <Line key={idx} type="monotone" dataKey={`route${idx}`} stroke={lineColors[idx % lineColors.length]} strokeWidth={2} strokeLinecap="round" dot={false} activeDot={{ r: 4 }} />
                                            ))}
                                          </LineChart>
                                        </ResponsiveContainer>
                                      </div>
                                    </div>
                                  );
                                })()}

                                {<div className="kyp-src">
                                    Source: CTA Bus Ridership, City of Chicago Data Portal. Data as of {ctaBusRidershipData.systemStats?.latestMonth}. Ridership is total route-wide boardings, not specific to any individual bus stop. Trend based on 36-month comparison.
                                  </div>}
                              </div>
                            ) : (
                              <p className="text-sm text-muted-foreground">
                                No ridership data available for nearby bus routes.
                              </p>
                            )}
                          </div>
                      </div>
                    )}

                    {/* Street Traffic Count */}
                    {(isLoadingTraffic || trafficData) && (
                      <div>
                        <KypSubhead className="fam-indigo" subsection={transitSubsections.traffic}><span className="lbl">Street Traffic Volume</span><span className="rule"/></KypSubhead>
                          <div className="mt-2 pb-4">
                            {isLoadingTraffic ? (
                              <div className="space-y-3">
                                <Skeleton className="h-6 w-2/3" />
                                <Skeleton className="h-4 w-full" />
                                <Skeleton className="h-4 w-3/4" />
                              </div>
                            ) : trafficData ? (
                              <div className="space-y-4">
                                {/* Segment info */}
                                {<div>
                                  <div className="kyp-title" style={{ fontSize: 15 }}>{trafficData.roadName} ({trafficData.direction}) — {trafficData.fromSegment} to {trafficData.toSegment}</div>
                                  <div style={{ fontFamily: "var(--kyp-sans)", fontSize: 12, color: "var(--kyp-ink2)", marginTop: -8 }}>Nearest monitored segment · {trafficData.distanceFt < 5280 ? `${trafficData.distanceFt.toLocaleString()} ft away` : `${(trafficData.distanceFt / 5280).toFixed(2)} mi away`}</div>
                                </div>}

                                {/* Key stats */}
                                {<div className="kyp-blocks">
                                  <div className="kyp-block ind" data-testid="card-traffic-daily"><div className="bv">{trafficData.latestCount.toLocaleString()}</div><div><div className="bl">Daily vehicles</div><div className="bd">vehicles/day</div></div></div>
                                  <div className="kyp-block dark" data-testid="card-traffic-rank"><div className="bv">#{trafficData.cityRank > 0 ? trafficData.cityRank.toLocaleString() : '—'}</div><div><div className="bl">City rank</div><div className="bd">of {trafficData.cityTotal.toLocaleString()} segments</div></div></div>
                                  <div className="kyp-block grn" data-testid="card-traffic-percentile"><div className="bv">{trafficData.percentile > 0 ? <>{trafficData.percentile}<span style={{ fontSize: 18 }}>th</span></> : '—'}</div><div><div className="bl">Percentile</div><div className="bd">busier than {trafficData.percentile}%</div></div></div>
                                </div>}

                                {/* City comparison bar — neutral positional scale: traffic volume
                                    isn't inherently good or bad (depends on the use case). */}
                                {trafficData.cityRank > 0 && (
                                  <div className="kyp-cmp" data-testid="cmp-traffic">
                                    <div className="kyp-cmptop"><span className="kyp-cmplab">vs. all monitored segments citywide</span></div>
                                    <div className="kyp-track"><div className="fill" style={{ width: `${Math.min(100, trafficData.percentile)}%`, background: "var(--kyp-orange)" }} />
                                      <div className="tick" style={{ left: `${Math.min(100, trafficData.percentile)}%` }}><span className="tlab">This segment</span></div></div>
                                    <div className="kyp-cap">Busier isn't better or worse — high-visibility retail wants traffic; quiet residential doesn't.</div>
                                  </div>
                                )}

                                {/* Yearly trend chart */}
                                {trafficData.yearlyAverages.length >= 2 && (
                                  <div className="space-y-2 pt-2">
                                    {<div className="kyp-charttitle">Annual average daily traffic</div>}
                                    <div className="h-44 w-full" data-testid="chart-traffic-trend">
                                      <ResponsiveContainer width="100%" height="100%">
                                        <LineChart data={trafficData.yearlyAverages} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                                          <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
                                          <XAxis dataKey="year" tick={{ fontSize: 10 }} tickLine={false} />
                                          <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v} tickLine={false} axisLine={false} width={45} />
                                          <Tooltip
                                            formatter={(value: number) => [value.toLocaleString() + ' vehicles/day', 'Daily Avg']}
                                            labelFormatter={(label) => `Year: ${label}`}
                                            contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px', fontSize: '12px' }}
                                          />
                                          <Line type="monotone" dataKey="avgCount" stroke={"#e07a2e"} strokeWidth={2} dot={{ r: 3, fill: "#e07a2e" }} activeDot={{ r: 5 }} />
                                        </LineChart>
                                      </ResponsiveContainer>
                                    </div>
                                  </div>
                                )}

                                <div className="text-xs text-muted-foreground pt-2 border-t flex items-start gap-1">
                                  <Info className="w-3 h-3 mt-0.5 flex-shrink-0" />
                                  <span>Source: Chicago Traffic Tracker, City of Chicago Data Portal (dataset gc7y-n4xa). Daily vehicle counts updated continuously. Ranking based on 30-day rolling average across {trafficData.cityTotal.toLocaleString()} monitored segments. Data as of {trafficData.latestDate}.</span>
                                </div>
                              </div>
                            ) : null}
                          </div>
                      </div>
                    )}
                    {transitData.ctaRail.length === 0 && transitData.metra.length === 0 && transitData.ctaBus.length === 0 && (
                      <p className="text-sm text-muted-foreground">
                        No transit stops found nearby.
                      </p>
                    )}

                    <div className="kyp-src">Source: CTA and Metra GTFS feeds. Previously usable cached data may be retained during feed outages. Distances are straight-line; walk times are estimates.</div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Complete transit data is temporarily unavailable. Nearby CTA and Metra service has not been verified; this does not mean there are no nearby stops. The lookup will retry automatically.
                  </p>
                )}
          </motion.div>
          </AccordionSection>

          <AccordionSection {...accProps("market")}>
            <motion.div
              id="print-section-mortgage-lending"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.192 }}
            >
              <div>
                {(facts?.tractGeoid || facts?.communityArea) && (
                  <div id="print-section-hmda-stats">
                    <div className="kyp-market-panel">
                      <HMDAFinancingStats hmdaData={hmdaData} communityArea={facts?.communityArea} tractGeoid={facts?.tractGeoid} isLoading={isLoadingHmda}>
                        {({ scope, year, view, stats }) => {
                          const actionKey = view === 'closed' ? '1' : view === 'denied' ? '3' : null;
                          const count = actionKey ? stats?.byAction.find((item) => item.key === actionKey)?.count : stats?.total;
                          const countText = count == null ? 'count unavailable' : count.toLocaleString();
                          const whatFundedText = view === 'all' ? `all ${countText} applications` : view === 'closed' ? `${countText} originated loans` : `${countText} denied applications`;
                          const borrowingText = view === 'all' ? 'all applicants' : view === 'closed' ? 'borrowers who closed' : 'applicants who were denied';
                          const lendersText = view === 'all' ? 'ranked by applications' : view === 'closed' ? 'ranked by loans closed' : 'ranked by applications denied';
                          return <>
                             <ValuationMetricBridge
                               runId={id}
                               metric={count == null ? undefined : `${countText} ${scope === 'tract' ? 'tract' : 'area'} ${view === 'closed' ? 'loans closed' : view === 'denied' ? 'denials' : 'applications'} · ${year}`}
                               onMetric={handleMarketMetricBadge}
                             />
                            <KypSubhead subsection={2}><span className="lbl">What Got Funded</span><span className="ct">{whatFundedText}</span></KypSubhead>
                             <div>{stats ? <HMDAMarketMixPanel stats={stats} view={view} /> : <p className="kyp-emptypanel">Funding breakdown is not available for this scope and year.</p>}</div>
                            <KypSubhead subsection={3}><span className="lbl">Who's Borrowing</span><span className="ct">{borrowingText}</span></KypSubhead>
                             {hmdaData && <div><div className="kyp-market-buyer"><HMDABuyerProfile hmdaData={hmdaData} scope={scope} year={year} view={view} /></div></div>}
                            <KypSubhead subsection={4}><span className="lbl">Active Lenders</span><span className="ct">{lendersText}</span></KypSubhead>
                             <div>{stats ? <HMDALenders lenders={stats.byLender ?? []} view={view} /> : <p className="kyp-emptypanel">Lender records are not available for this scope and year.</p>}</div>
                            <HMDAResidentialFooter scope={scope} communityArea={facts?.communityArea} tractGeoid={facts?.tractGeoid} />
                          </>;
                        }}
                      </HMDAFinancingStats>
                    </div>
                  </div>
                )}

                {facts?.zipCode && (
                  <div id="print-section-transaction-trends">
                  <KypSubhead subsection={5} data-testid="trigger-transaction-trends-subsection"><span className="lbl">Area Transaction Trends</span><span className="ct">Cook County transfer records</span></KypSubhead>
                      <div>
                      <div className="kyp-market-panel">
                        {transactionTrendsData?.isStale && (
                          <p className="text-xs text-muted-foreground" role="status" data-testid="transaction-trends-stale">
                            Showing the last successful Cook County snapshot
                            {transactionTrendsData.lastUpdated ? ` from ${newsFmtD(transactionTrendsData.lastUpdated)}` : ''}.
                            The live refresh has not completed; this data may have changed.
                          </p>
                        )}
                        {isLoadingTransactionTrends ? (
                          <div className="space-y-3">
                            <Skeleton className="h-52 w-full" />
                            <div className="grid grid-cols-4 gap-2">
                              <Skeleton className="h-16 w-full" />
                              <Skeleton className="h-16 w-full" />
                              <Skeleton className="h-16 w-full" />
                              <Skeleton className="h-16 w-full" />
                            </div>
                          </div>
                        ) : isTransactionTrendsError && !transactionTrendsData ? (
                          <div className="kyp-emptypanel" role="alert" data-testid="transaction-trends-error">
                            Could not load transaction trends for ZIP {facts.zipCode}. The data request failed; this does not mean there were no sales.{" "}
                            <button type="button" className="underline" onClick={() => refetchTransactionTrends()}>Try again</button>
                          </div>
                        ) : transactionTrendsData?.years?.length > 0 ? (() => {
                          const td = transactionTrendsData;
                          const years = (td.years || []) as any[];
                          if (years.every((year: any) => ['singleFamily', 'unit2to4', 'condo', 'commercial'].every(key => parseTransactionCount(year?.[key]) === 0))) {
                            return <div className="kyp-emptypanel">No qualifying property sales were recorded for ZIP {facts?.zipCode} in the four-year source period.</div>;
                          }
                          const latestYear = years[years.length - 1];
                          const prevYear = years[years.length - 2];
                           const TT_TYPES = [
                            { key: 'singleFamily', label: 'Single Family', color: '#2b3a9e' },
                            { key: 'unit2to4', label: '2–4 Unit', color: '#b1466f' },
                            { key: 'condo', label: 'Condo', color: '#9a7fd0' },
                            { key: 'commercial', label: 'Commercial', color: '#f0a41c' },
                          ] as const;
                          // Missing/non-numeric counts stay null — never silently coerced to 0
                          const ttVal = (y: any, key: string): number | null => {
                            return parseTransactionCount(y?.[key]);
                          };
                          // Nice axis max: smallest "round" number ≥ tallest bar, divisible by 4
                          const ttMaxVal = Math.max(1, ...years.flatMap((y: any) => TT_TYPES.map(t => ttVal(y, t.key) ?? 0)));
                          const ttBase = Math.pow(10, Math.floor(Math.log10(ttMaxVal)));
                          const ttAxisMax = (() => {
                            for (const u of [ttBase / 20, ttBase / 10, ttBase / 4, ttBase / 2, ttBase]) {
                              const cand = Math.ceil(ttMaxVal / (4 * u)) * 4 * u;
                              if (cand >= ttMaxVal && cand / ttMaxVal <= 1.3) return cand;
                            }
                            return Math.ceil(ttMaxVal / (4 * ttBase)) * 4 * ttBase;
                          })();
                          // Per-type YoY: pct + raw delta, tiny-base guard. Null when either year's count is missing.
                          const ttChange = (key: string) => {
                            const cur = ttVal(latestYear, key);
                            const prv = prevYear ? ttVal(prevYear, key) : null;
                            if (cur === null || prv === null) return null;
                            const delta = cur - prv;
                            const pct = prv > 0 ? (delta / prv) * 100 : null;
                            const smallBase = prv < 50 || cur < 50;
                            let text: string;
                            if (delta === 0) text = 'no change';
                            else if (smallBase || pct === null) text = `${Math.abs(delta).toLocaleString()} ${delta > 0 ? 'more' : 'fewer'}${pct !== null && Math.abs(pct) < 10 ? ' (≈flat)' : ''}`;
                            else text = `${Math.abs(pct).toFixed(1)}% ${delta > 0 ? 'more' : 'fewer'}`;
                            return { delta, pct, smallBase, text };
                          };
                          return (
                            <div className="ttbox">
                              {/* Grouped bar chart */}
                              <div id="tt-chart">
                               <div className="kyp-blocks four">
                                 {TT_TYPES.map(t => {
                                   const count = ttVal(latestYear, t.key);
                                   const median = latestYear.medianPrice?.[t.key];
                                   const change = ttChange(t.key);
                                   return <div className="kyp-block ind" key={t.key}>
                                     <div className="bv">{count !== null ? count.toLocaleString() : '—'}</div>
                                     <div className="bl"><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: t.color, marginRight: 6, verticalAlign: 1 }} />{t.label} · {latestYear.year} sales</div>
                                     <div className="bd">{typeof median === 'number' ? `Median ${median.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })}` : 'Median unavailable'}{change && <><br />{change.delta > 0 ? '▲' : change.delta < 0 ? '▼' : '—'} {change.text}{change.delta !== 0 ? ` than ${prevYear?.year}` : ''}</>}</div>
                                   </div>;
                                 })}
                               </div>
                                <div className="chart kyp-ttchart">
                                  <div className="yax">
                                    <span>{ttAxisMax.toLocaleString()}</span>
                                    <span>{(ttAxisMax * 0.75).toLocaleString()}</span>
                                    <span>{(ttAxisMax * 0.5).toLocaleString()}</span>
                                    <span>{(ttAxisMax * 0.25).toLocaleString()}</span>
                                    <span>0</span>
                                  </div>
                                  <div className="plot">
                                    <div className="plotarea area">
                                      <div className="grid" style={{ bottom: '25%' }}></div>
                                      <div className="grid" style={{ bottom: '50%' }}></div>
                                      <div className="grid" style={{ bottom: '75%' }}></div>
                                      <div className="grid" style={{ top: 0 }}></div>
                                      {years.map((y: any) => (
                                        <div className="grp" key={y.year} data-testid={`tt-group-${y.year}`}>
                                          <div className="tip">
                                            <span className="ty">{y.year}</span>
                                            {TT_TYPES.map(t => (
                                              <span className="tr" key={t.key}>
                                                <span className="sw" style={{ background: t.color }} />
                                                {t.label}: {ttVal(y, t.key) !== null ? ttVal(y, t.key)!.toLocaleString() : '—'}
                                              </span>
                                            ))}
                                          </div>
                                          {TT_TYPES.map(t => (
                                            <i key={t.key} className="bar" style={{ background: t.color, height: `${((ttVal(y, t.key) ?? 0) / ttAxisMax) * 100}%` }} />
                                          ))}
                                        </div>
                                      ))}
                                    </div>
                                    <div className="xlab">{years.map((y: any) => <span key={y.year}>{y.year}</span>)}</div>
                                  </div>
                                </div>
                                <div className="legend kyp-ttlegend">
                                  {TT_TYPES.map(t => (
                                    <span className="lg" key={t.key}><span className="sw" style={{ background: t.color }} />{t.label}</span>
                                  ))}
                                </div>
                              </div>

                              {/* ZIP ranking intentionally removed: only render a rank when benchmarked against N>1 real ZIPs (backend currently compares the ZIP against itself). */}

                              <div className="kyp-src ttfoot">Describes ZIP {facts?.zipCode}, not this address. Counts are transaction volume, not price. Median price is the most recent complete year only. Source: Cook County Assessor parcel sales.</div>
                            </div>
                          );
                        })() : (
                          <p className="kyp-emptypanel">Transaction data not available for this ZIP code.</p>
                        )}
                      </div>
                      </div>
                  </div>
                )}

                {(compsData || isLoadingComps) && compPropertyClass && (
                  <div id="print-section-comparable-sales">
                    <KypSubhead subsection={6} data-testid="trigger-recently-sold-comps"><span className="lbl">Recently Sold Comps</span><span className="ct">within {compsData?.searchParams?.radiusMiles ?? 0.75} mi · class-matched</span></KypSubhead>
                        <div>
                        <div className="kyp-market-panel">
                          <ComparableSalesView
                            compsData={compsData}
                            isLoading={isLoadingComps}
                            subjectSqft={pinLookupData?.characteristicsData?.buildingSf ?? null}
                          />
                        </div>
                        </div>
                  </div>
                )}

                {facts?.zipCode && (
                  <div id="print-section-sba-loans">
                    <SBAKpiStrip data={sbaLoansData} isLoading={isLoadingSBALoans} zipCode={facts.zipCode} />
                    <KypSubhead subsection={7} data-testid="trigger-sba-loans-subsection"><span className="lbl">Commercial Lending — SBA 504</span><span className="ct">owner-occupied CRE · borrower, not property address</span></KypSubhead>
                      <div>
                      <div className="kyp-market-panel">
                        <SBALoansView
                          data={sbaLoansData}
                          isLoading={isLoadingSBALoans}
                          isError={isSBALoansError}
                          onRetry={() => refetchSBALoans()}
                          zipCode={facts.zipCode}
                          subjectIsCommercial={!isLoadingZoning && !!facts?.zoning && !!zoningInfo?.category && zoningInfo.category !== 'residential'}
                          zoningCode={facts?.zoning ?? null}
                          hideKpis
                        />
                      </div>
                      </div>
                  </div>
                )}
              </div>
            </motion.div>
          </AccordionSection>

          {/* Site-Specific Coverage — address-level news, only shown when articles exist.
              The wrapper div is a stable scroll anchor for the scan view even when no articles render. */}
          <AccordionSection {...accProps("news")}>
          <div id="section-address-news">
          {/* Merged News section (site-specific + neighborhood). */}
          {(() => {
            const bothLoaded = !isLoadingAddressNews && (!coParcelAddress || !isLoadingCoParcelAddressNews);
            const primaryArticles = (addressNewsData?.articles || []).map((a: any) => ({ ...a, _addressLabel: run?.address?.split(',')[0] }));
            const coArticles = coParcelAddress ? (coParcelAddressNewsData?.articles || []).map((a: any) => ({ ...a, _addressLabel: coParcelAddress.split(',')[0] })) : [];
            const seenUrls = new Set<string>();
            const merged = [...primaryArticles, ...coArticles]
              .filter(a => { if (!a.url || seenUrls.has(a.url)) return false; seenUrls.add(a.url); return true; })
              .sort((a, b) => new Date(b.published).getTime() - new Date(a.published).getTime());
            const showLabels = coParcelAddress && coArticles.length > 0;
            const genSite = newsTakeaway?.section && newsTakeaway.meta?.length ? newsTakeaway : null;
            const parcelArts = genSite ? genSite.meta.filter(m => m.tier === 'parcel') : [];
            const adjArts = genSite ? genSite.meta.filter(m => m.tier === 'adjacent') : [];
            const genById = genSite ? new Map(genSite.articles.map(a => [a.id, a])) : new Map();
            const hasSite = !!genSite || (bothLoaded && merged.length > 0);
            const nn = nnTakeaway?.takeaway ? nnTakeaway : null;
            const hasNeighborhood = !!facts?.communityArea;
            if (!hasSite && !hasNeighborhood) return null;
            const siteCount = genSite ? parcelArts.length + adjArts.length : merged.length;
            const siteSources = genSite?.sources_line || "Block Club Chicago, Crain's Chicago Business, The Real Deal, Chicago YIMBY, Chicago Tribune, Chicago Sun-Times";
            const nnSources = nn?.sources_line ? `${nn.sources_line}. Podcasts: Crain's Daily Gist, Reset (WBEZ), Eater's The Digest, Good Beer Hunting` : hasNeighborhood ? "Block Club Chicago, Eater Chicago, The Infatuation, WhatNow Chicago, Timeout Chicago, Chicago Reader, Chicago YIMBY, Crain's Chicago Business, The Real Deal, Dwell, Dezeen. Podcasts: Crain's Chicago Daily Gist, Reset (WBEZ), Eater's The Digest, Good Beer Hunting" : '';
            return (
              <motion.div id="print-section-news" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 }}>
                  <div className="pt-0">
                        <div className="kyp-sec">
                          <div className="kyp-content">
                            {/* ── Subsection 1: Site-Specific Coverage — always rendered; an explicit "none" is a real finding ── */}
                                <KypSubhead className="fam-slate" subsection={1}><span className="lbl">Site-Specific Coverage</span><span className="ct">{hasSite ? siteCount : 0}</span><span className="rule" /></KypSubhead>
                                <div>
                                {!hasSite ? (
                                  <div className="kyp-empty" data-testid="news-site-empty">No news coverage names this property.</div>
                                ) : genSite ? (
                                  <div data-testid="news-coverage-generated">
                                    <div className="kyp-arch">
                                      {[...parcelArts, ...adjArts].map((m, i) => (
                                        <NewsSiteCard key={m.id} m={m} g={genById.get(m.id)} idx={i} lead={i === 0} />
                                      ))}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="kyp-arch">
                                    {merged.map((article: any, idx: number) => (
                                      <div className="kyp-archrow" key={article.url || idx} data-testid={`address-news-article-${idx}`}>
                                        <LogoTile url={article.url} source={article.source} date={article.published ? new Date(article.published).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : undefined} />
                                        <div className="kyp-archbody">
                                          <div className="kyp-archkick">
                                            {article.published && <span className="kyp-archdate" data-testid={`text-address-news-date-${idx}`}>{new Date(article.published).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}</span>}
                                            {showLabels && <span className="kyp-archtag adj">{article._addressLabel}</span>}
                                          </div>
                                          {safeUrl(article.url) ? <a className="kyp-archtitle" href={safeUrl(article.url)} target="_blank" rel="noopener noreferrer" data-testid={`link-address-news-${idx}`}>{article.title}</a> : <span className="kyp-archtitle" data-testid={`link-address-news-${idx}`}>{article.title}</span>}
                                          {article.summary && <div className="kyp-archsum">{article.summary}</div>}
                                          <div className="kyp-archfoot">
                                            {safeUrl(article.url) && <a className="kyp-archread" href={safeUrl(article.url)} target="_blank" rel="noopener noreferrer"><span data-testid={`text-address-news-source-${idx}`}>Read at {article.source}</span> ↗</a>}
                                          </div>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                                </div>

                            {/* ── Subsection 2: Neighborhood News ── */}
                            {hasNeighborhood && (
                              <>
                                <KypSubhead className="fam-slate" subsection={2} id="print-section-neighborhood-news" style={{ marginTop: 34 }}><span className="lbl">Neighborhood News</span><span className="ct">{facts?.communityArea} · past year</span><span className="rule" /></KypSubhead>
                                <div>
                                {isLoadingNeighborhoodNews ? (
                                  <div className="space-y-2">
                                    <Skeleton className="h-4 w-3/4" />
                                    <Skeleton className="h-4 w-2/3" />
                                    <Skeleton className="h-4 w-1/2" />
                                  </div>
                                ) : nn ? (
                                  <div data-testid="neighborhood-news-generated">
                                    {nn.kpis && (
                                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 18 }}>
                                        <div className={`kyp-block count ${nn.kpis.momentumScore >= 75 ? 'grn' : nn.kpis.momentumScore >= 50 ? 'orange' : 'red'}`}>
                                          <div className="bv" data-testid="text-news-score">{nn.kpis.momentumScore}</div>
                                          <div><div className="bl">Momentum · <span data-testid="text-news-label">{nn.kpis.momentumLabel}</span></div><div className="bd">vs. Chicago community areas</div></div>
                                        </div>
                                        <div className="kyp-block count slate">
                                          <div className="bv" data-testid="text-news-articles">{neighborhoodNewsData?.article_count ?? nn.kpis.articleCount}</div>
                                          <div><div className="bl">Articles found</div><div className="bd">past year</div></div>
                                        </div>
                                      </div>
                                    )}
                                    <div className="kyp-cath"><Utensils className="w-3.5 h-3.5" />Entertainment &amp; Culture</div>
                                    {nn.culture.length === 0 && <p className="text-sm text-muted-foreground italic">No recent entertainment or culture coverage found.</p>}
                                    <div className="kyp-arch">{nn.culture.map((a, i) => <NewsArchCard key={a.url || i} a={a} testid={`nn-culture-${i}`} />)}</div>

                                    <div className="kyp-cath"><Building2 className="w-3.5 h-3.5" />Real Estate &amp; Development</div>
                                    {nn.dev.length === 0 && <p className="text-sm text-muted-foreground italic">No recent development coverage found.</p>}
                                    <div className="kyp-arch">{nn.dev.map((p, i) => <NewsDevCard key={p.url || i} p={p} testid={`nn-dev-${i}`} />)}</div>
                                  </div>
                                ) : neighborhoodNewsData ? (
                                  <div>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 18 }}>
                                      <div className={`kyp-block count ${neighborhoodNewsData.momentum_score >= 75 ? 'grn' : neighborhoodNewsData.momentum_score >= 50 ? 'orange' : 'red'}`}>
                                        <div className="bv" data-testid="text-news-score">{neighborhoodNewsData.momentum_score}</div>
                                        <div><div className="bl">Momentum · <span data-testid="text-news-label">{neighborhoodNewsData.momentum_label}</span></div><div className="bd">vs. Chicago community areas</div></div>
                                      </div>
                                      <div className="kyp-block count slate">
                                        <div className="bv" data-testid="text-news-articles">{neighborhoodNewsData.article_count}</div>
                                        <div><div className="bl">Articles found</div><div className="bd">past year</div></div>
                                      </div>
                                    </div>
                                    {(() => {
                                      const cultureArticles = (neighborhoodNewsData.articles || []).filter((a: any) => classifyArticle(a.title || '', a.summary || '', a.url || '') === 'culture');
                                      const realEstateArticles = (neighborhoodNewsData.articles || []).filter((a: any) => classifyArticle(a.title || '', a.summary || '', a.url || '') === 'development');
                                      const toArch = (a: any) => ({ url: a.url, source: a.source, title: a.title, date: a.published ? String(a.published).slice(0, 10) : '' });
                                      return (
                                        <>
                                          <div className="kyp-cath"><Utensils className="w-3.5 h-3.5" />Entertainment &amp; Culture</div>
                                          {cultureArticles.length === 0 && <p className="text-sm text-muted-foreground italic">No recent entertainment or culture coverage found for {facts.communityArea}.</p>}
                                          <div className="kyp-arch">{cultureArticles.map((a: any, i: number) => <NewsArchCard key={a.url || i} a={toArch(a)} testid={`row-culture-article-${i}`} />)}</div>
                                          <div className="kyp-cath"><Building2 className="w-3.5 h-3.5" />Real Estate &amp; Development</div>
                                          {realEstateArticles.length === 0 && <p className="text-sm text-muted-foreground italic">No recent real estate or development coverage found for {facts.communityArea}.</p>}
                                          <div className="kyp-arch">{realEstateArticles.map((a: any, i: number) => <NewsArchCard key={a.url || i} a={toArch(a)} testid={`row-realestate-article-${i}`} />)}</div>
                                          {(neighborhoodNewsData.podcasts || []).length > 0 && (
                                            <>
                                              <div className="kyp-cath"><Mic className="w-3.5 h-3.5" />Podcast Coverage</div>
                                              <div className="kyp-arch">{(neighborhoodNewsData.podcasts || []).map((ep: any, i: number) => <NewsArchCard key={ep.url || i} a={toArch(ep)} testid={`row-podcast-neighborhood-${i}`} />)}</div>
                                            </>
                                          )}
                                        </>
                                      );
                                    })()}
                                  </div>
                                ) : (
                                  <p className="text-sm text-muted-foreground">News data not available for this area.</p>
                                )}
                                {!!neighborhoodNewsData?.archive?.length && (
                                  <details className="mt-5" data-testid="neighborhood-news-archive">
                                    <summary className="cursor-pointer font-medium text-sm py-2">
                                      Full-year neighborhood archive · {neighborhoodNewsData.archive.length} stories
                                    </summary>
                                    <div className="kyp-arch">
                                      {neighborhoodNewsData.archive.map((a: any, i: number) => (
                                        <NewsArchCard key={a.url || i} a={{ ...a, date: a.published }} testid={`row-neighborhood-archive-${i}`} />
                                      ))}
                                    </div>
                                  </details>
                                )}
                                </div>
                              </>
                            )}

                            <div className="kyp-src">
                              {hasSite && <>Site coverage summarized from original reporting; every headline links to its source. Summaries are paraphrased, not reproduced — verify current status at the linked article. Corridor-level signals appear in the separate Corridor Intelligence section. Sources: {siteSources}. </>}
                              {hasNeighborhood && <>Neighborhood development items are matched to permit records by address and de-duplicated across sections — coverage often surfaces projects before they appear in permit filings, so a story may run ahead of the record. Sources: {nnSources}.</>}
                            </div>
                          </div>
                        </div>
                      </div>
              </motion.div>
            );
          })()}
          </div>
          </AccordionSection>

          <AccordionSection {...accProps("corridor")}>
            <div id="print-section-corridor-news">
              {isLoadingCorridorNews ? (
                <p className="text-sm text-muted-foreground">Loading corridor intelligence…</p>
              ) : isErrorCorridorNews ? (
                <p className="text-sm text-muted-foreground">Corridor intelligence could not be loaded.</p>
              ) : corridorNewsData?.is_near_corridor === false ? (
                <p className="text-sm text-muted-foreground">No major corridor was identified within 0.5 miles of this property.</p>
              ) : corridorNewsData?.is_near_corridor !== true ? (
                <p className="text-sm text-muted-foreground">Corridor proximity data is not available for this property.</p>
              ) : (
                <>
                  {!corridorRollupReady && (
                    <p className="text-sm text-muted-foreground">
                      Corridor rollup data is not ready yet; counts and corridor details are unavailable.
                    </p>
                  )}
                  <CorridorIntelligenceView
                    kpis={{
                      permits: corridorNewsData.kpis?.permits ?? null,
                      permitUnits: corridorNewsData.kpis?.permitUnits ?? null,
                      licenses: corridorNewsData.kpis?.licenses ?? null,
                      articles: corridorNewsData.kpis?.articles ?? null,
                      zoningAppeals: corridorNewsData.kpis?.zoningAppeals ?? null,
                      dpdApplications: corridorNewsData.kpis?.dpdApplications ?? null,
                    }}
                    corridors={(corridorNewsData.cards || []) as CorridorCardData[]}
                    sourceCoverage={Object.fromEntries(
                      Object.entries(corridorNewsData.sourceCoverage || {})
                        .filter(([, coverage]: [string, any]) => coverage?.status && coverage.status !== "available")
                        .map(([key, coverage]: [string, any]) => [key, coverage.status]),
                    )}
                    renderNewsArticle={(article, testid) => (
                      <NewsArchCard a={article} testid={testid} />
                    )}
                  />
                  {visibleCorridorArticles
                    .filter((article: any) => article.mentionsNeighborhood && !article.corridorKeys?.length)
                    .map((article: any, index: number) => (
                      <NewsArchCard
                        key={article.url || index}
                        a={article}
                        testid={`row-corridor-article-neighborhood-${index}`}
                      />
                    ))}
                  {(corridorNewsData.podcasts || []).map((episode: any, index: number) => (
                    <NewsArchCard
                      key={episode.url || index}
                      a={{
                        ...episode,
                        source: episode.showName || episode.show || episode.source,
                        date: episode.date || episode.published,
                      }}
                      testid={`row-corridor-podcast-${index}`}
                    />
                  ))}
                </>
              )}
            </div>
          </AccordionSection>

          {/* Upcoming Developments Section */}
          <AccordionSection {...accProps("development")}>
          {!!(facts?.neighborhood || facts?.communityArea || (facts?.lat != null && facts?.lon != null)) ? (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.205 }}
            >
              <DevelopmentSection
                pipelineData={upcomingDevsData}
                pipelineLoading={isLoadingUpcomingDevs}
                pipelineError={isErrorUpcomingDevs}
                permitData={upcomingDevsData?.newConstruction || (newConstructionData ? { ...newConstructionData, permits: upcomingDevsData?.pipelinePermits || newConstructionData.permits } : newConstructionData)}
                permitLoading={!upcomingDevsData?.newConstruction && isLoadingNewConstruction}
                permitError={!upcomingDevsData?.newConstruction && isErrorNewConstruction}
                dpdData={upcomingDevsData ? { ...upcomingDevsData, sourceCoverage: upcomingDevsData.pipeline?.sourceCoverage } : undefined}
                dpdLoading={isLoadingUpcomingDevs}
                dpdError={isErrorUpcomingDevs}
                zbaData={upcomingDevsData ? { ...upcomingDevsData, sourceCoverage: upcomingDevsData.pipeline?.sourceCoverage } : undefined}
                zbaLoading={isLoadingUpcomingDevs}
                zbaError={isErrorUpcomingDevs}
                radiusMi={upcomingRadiusMi}
                onRadiusChange={setUpcomingRadiusMi}
                ward={wardNumber}
                lat={facts?.lat}
                lon={facts?.lon}
                subjectUnits={(propertyTaxData as any)?.units ?? (pinLookupData as any)?.characteristicsData?.units ?? null}
                renderLogo={(item) => <LogoTile url={item.url} source={item.publisher || item.sourceName || (item.source === "blockclub" ? "Block Club Chicago" : item.source === "yimby" ? "Chicago YIMBY" : item.source) || "Development news"} date={newsFmtD(item.publishDate || item.date)} />}
              />
            </motion.div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Location data is not available, so nearby development records cannot be scoped.
            </p>
          )}
          </AccordionSection>

          <AccordionSection {...accProps("professionals")}>
            <ProfessionalRecordSection data={professionalRecord} loading={professionalsLoading} error={professionalsError} />
          </AccordionSection>

           {/* Neighborhood & People */}
          <AccordionSection {...accProps("people")}>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.195 }}
            >
              <div className="space-y-6">

          {/* Languages Spoken Section */}
            <div id="print-section-languages">
              <KypSubhead subsection={peopleSubsections.languages}>
                <span className="lbl">Languages Spoken</span>
                <span className="ct">{languagesViewMode === 'zip'
                  ? `ZIP ${languageZipData?.zipCode ?? facts?.zipCode ?? ''}`
                  : languageData?.communityArea ?? facts?.communityArea ?? 'Unavailable'}</span>
              </KypSubhead>
              <div>
              <div className="kyp-segrow">
                <div className="kyp-seg" data-testid="tabs-languages-view">
                  <button type="button" className={languagesViewMode === "zip" ? "on" : ""} onClick={() => setLanguagesViewMode("zip")} data-testid="tab-languages-zip">By ZIP Code</button>
                  <button type="button" className={languagesViewMode === "community" ? "on" : ""} onClick={() => setLanguagesViewMode("community")} data-testid="tab-languages-community">By Neighborhood</button>
                </div>
              </div>
              <div className="space-y-4">
                  {(languagesViewMode === 'zip' ? isLoadingLanguageZip : isLoadingLanguage) ? (
                    <div className="space-y-3">
                      <Skeleton className="h-6 w-2/3" />
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-3/4" />
                    </div>
                  ) : (() => {
                    const currentLangData = languagesViewMode === 'zip' ? languageZipData : languageData;
                    if (!currentLangData) {
                      return (
                        <p className="text-sm text-muted-foreground">
                          Language data not available for this {languagesViewMode === 'zip' ? 'ZIP code' : 'area'}.
                        </p>
                      );
                    }
                    const areaLabel = languagesViewMode === 'zip'
                      ? `ZIP ${(currentLangData as any).zipCode ?? facts?.zipCode ?? ''}`
                      : (currentLangData as any).communityArea ?? facts?.communityArea ?? 'unavailable';
                    return (
                    <div className="space-y-4">
                      <div className="kyp-blocks two">
                        <div className="kyp-block ind">
                          <div className="bv">{currentLangData.nonEnglishPct}%</div>
                          <div className="bl">Speak a language other than English at home</div>
                        </div>
                        <div className="kyp-block slate">
                          <div className="bv txt">{currentLangData.linguisticDiversity === 'high' ? 'High' : currentLangData.linguisticDiversity === 'moderate' ? 'Moderate' : 'Low'}</div>
                          <div className="bl">Linguistic diversity</div>
                          <div className="bd">{currentLangData.comparedToCityAvg}</div>
                          {currentLangData.rankDescription && <div className="bd" data-testid="text-language-rank">{currentLangData.rankDescription}</div>}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="kyp-charttitle">Top Languages at Home</div>
                        {currentLangData.topLanguages.map((lang) => {
                          const pct = Math.min(lang.pct, 100);
                          return (
                            <div key={lang.language} className="kyp-hbar" title={`${lang.language}: ${lang.pct}%`}>
                              <span className="hl">{lang.language}</span>
                              <div className="htrack">
                                <i className="ind" style={{ width: `${pct}%` }}>
                                  {pct >= 12 && <span className="hbar-count">{lang.pct}%</span>}
                                </i>
                                {pct < 12 && <b className="out" style={{ left: `${pct}%` }}>{lang.pct}%</b>}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="kyp-blocks two">
                        <div className="kyp-block slate" data-testid="text-lep-count">
                          <div className="bv">{currentLangData.limitedEnglishProficiency.count.toLocaleString()}</div>
                          <div className="bl">Limited English proficiency</div>
                          <div className="bd">{currentLangData.limitedEnglishProficiency.pct}% of population 5+</div>
                        </div>
                        <div className="kyp-block slate" data-testid="text-population-5-plus">
                          <div className="bv">{currentLangData.population5Plus.toLocaleString()}</div>
                          <div className="bl">Population 5+</div>
                          <div className="bd">{areaLabel}</div>
                        </div>
                      </div>

                      <div className="kyp-src">
                        Describes {areaLabel}, not this address. Source: American Community Survey 5-Year Estimates {languagesViewMode === 'zip' ? 'by ZIP Code' : 'by Community Area'} (ACS 2019–2023).
                      </div>
                    </div>
                    );
                  })()}
                </div>
              </div>
            </div>

          {/* Demographic Trends Section */}
            <div id="print-section-demographics">
              <KypSubhead subsection={peopleSubsections.demographics}>
                <span className="lbl">Demographic Trends</span>
                <span className="ct">{demoViewMode === 'zip'
                  ? `ZIP ${facts?.zipCode || 'unavailable'}`
                  : `Census Tract ${facts?.tractGeoid || 'unavailable'}`} · {(demoViewMode === 'zip' ? censusACSData?.zip : censusACSData?.tract)?.periods || 'ACS 5-year estimates'}</span>
              </KypSubhead>
              <div>
              <div className="space-y-4">

                  {/* ACS demographics — ZIP ⇄ Census Tract toggle (mirrors the HMDA scope control). Community Area removed: Chicago Data Portal snapshot was incomplete. */}
                  <div>
                    {(() => {
                      const sel = demoViewMode === 'zip' ? censusACSData?.zip : censusACSData?.tract;
                      return (
                        <>
                          <div className="kyp-segrow">
                            <div className="kyp-seg" data-testid="toggle-demographics-geo">
                              <button type="button" className={demoViewMode === 'zip' ? 'on' : ''} onClick={() => setDemoViewMode('zip')} data-testid="button-demographics-zip">ZIP Code</button>
                              <button type="button" className={demoViewMode === 'tract' ? 'on' : ''} onClick={() => setDemoViewMode('tract')} data-testid="button-demographics-tract">Census Tract</button>
                            </div>
                          </div>
                          {isLoadingCensusACS ? (
                            <div className="space-y-2">
                              <Skeleton className="h-4 w-full" />
                              <Skeleton className="h-4 w-full" />
                              <Skeleton className="h-4 w-3/4" />
                            </div>
                          ) : sel ? (
                            <div className="space-y-3">
                              <div className="overflow-x-auto">
                                <div className="demo-legend"><span><i className="demo-dot" style={{background:'#2f7d3f'}} />Favorable trend</span><span><i className="demo-dot" style={{background:'#d13b26'}} />Unfavorable trend</span><span><i className="demo-dot" style={{background:'#8b8a84'}} />Contextual — not rated</span></div>
                                <table className="kyp-dtab" data-testid={demoViewMode === 'zip' ? 'table-demographics-zip' : 'table-demographics-tract'}>
                                  <thead>
                                    <tr className="border-b bg-muted">
                                      <th className="text-left py-2 px-3 font-semibold">Metric</th>
                                      {sel.priorMetrics && <th className="text-right py-2 px-3 font-semibold">{sel.priorYear - 4}–{sel.priorYear}</th>}
                                      <th className="text-right py-2 px-3 font-semibold">{sel.dataYear - 4}–{sel.dataYear}</th>
                                      {sel.priorMetrics && <th className="text-right py-2 px-3 font-semibold">Change</th>}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {sel.metrics.map((m, idx) => {
                                      const prior = sel.priorMetrics?.find(p => p.label === m.label);
                                      const change = (() => {
                                        if (!prior || m.rawValue == null || prior.rawValue == null || prior.rawValue === 0) return null;
                                        if (m.label.startsWith('%')) {
                                          const pts = m.rawValue - prior.rawValue;
                                          return { text: (pts >= 0 ? '+' : '') + pts.toFixed(1) + ' pts', up: pts >= 0 };
                                        }
                                        const pct = ((m.rawValue - prior.rawValue) / Math.abs(prior.rawValue)) * 100;
                                        return { text: (pct >= 0 ? '+' : '') + pct.toFixed(1) + '%', up: pct >= 0 };
                                      })();
                                      return (
                                        <tr key={idx} className={idx % 2 === 0 ? 'bg-background' : 'bg-muted'}>
                                          <td className="py-2 px-3 font-medium">{m.label}</td>
                                          {sel.priorMetrics && <td className="text-right py-2 px-3 text-muted-foreground">{prior?.value ?? '—'}</td>}
                                          <td className="text-right py-2 px-3">{m.value}</td>
                                          {sel.priorMetrics && (
                                            <td className="text-right">
                                              {change ? (() => {
                                                const tone = demographicChangeClass(m.label, change.up);
                                                const toneClass = tone === 'demo-good' ? 'up' : tone === 'demo-bad' ? 'down' : '';
                                                const background = tone === 'demo-good' ? '#2f7d3f' : tone === 'demo-bad' ? '#d13b26' : 'var(--kyp-slate)';
                                                return <span className={`kyp-trend ${toneClass}`} style={{ background }}>{change.up ? '↑' : '↓'} {change.text}</span>;
                                              })() : <span className="text-muted-foreground">—</span>}
                                            </td>
                                          )}
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                               <div className="kyp-src">
                                 Describes {demoViewMode === 'zip' ? `ZIP ${facts?.zipCode || 'unavailable'}` : `Census Tract ${facts?.tractGeoid || 'unavailable'}`}, not this address. Source: {sel.source}, {sel.periods}. These are five-year estimates, not year-over-year changes. Income is median household income; dollar comparisons are not inflation-adjusted. ZIP/tract boundaries may differ between releases. Children under 5 describes children in households. Last retrieved: {new Date(sel.retrievedAt).toLocaleDateString()}. {sel.refreshWarning} Favourable and unfavourable mark conventional directions, not statistically verified trends; race, tenure and commute rows are reported and not rated.
                              </div>
                            </div>
                          ) : (
                            <p className="text-sm text-muted-foreground">No {demoViewMode === 'zip' ? 'ZIP code' : 'census tract'} demographic data available.</p>
                          )}
                        </>
                      );
                    })()}
                  </div>

                  </div>
                </div>
              </div>
                <div data-testid="section-lodes">
                    <KypSubhead subsection={peopleSubsections.daytimeEconomy}>
                      <span className="lbl">Daytime Economy</span>
                      <span className="ct">Census Tract {facts?.tractGeoid || "unavailable"}</span>
                    </KypSubhead>
                    <div>
                      {isLoadingLodes ? (
                        <div className="space-y-2">
                          <Skeleton className="h-4 w-full" />
                          <Skeleton className="h-4 w-3/4" />
                        </div>
                      ) : lodesData ? (
                        <div className="space-y-4">
                          {/* Worker flow summary */}
                          <div className="kyp-blocks four">
                            <div className="kyp-block ind" data-testid="lodes-workers-in">
                              <div className="bv">{lodesData.workersInTract.toLocaleString()}</div>
                              <div className="bl">Jobs here</div>
                              <div className="bd">workers commute in daily</div>
                            </div>
                            <div className="kyp-block slate" data-testid="lodes-residents-out">
                              <div className="bv">{lodesData.residentsWhoWork.toLocaleString()}</div>
                              <div className="bl">Residents working</div>
                              <div className="bd">residents leave to work</div>
                            </div>
                            <div className="kyp-block slate" data-testid="lodes-net-flow">
                              <div className="bv">{`${lodesData.workersInTract - lodesData.residentsWhoWork >= 0 ? '+' : '\u2212'}${Math.abs(lodesData.workersInTract - lodesData.residentsWhoWork).toLocaleString()}`}</div>
                              <div className="bl">Net daytime pull</div>
                              <div className="bd">{lodesData.workersInTract > lodesData.residentsWhoWork ? 'employment center' : 'bedroom community'}</div>
                            </div>
                            {lodesData.highEarners > 0 && lodesData.workersInTract > 0 && (
                              <div className="kyp-block slate">
                                <div className="bv">{Math.round((lodesData.highEarners / lodesData.workersInTract) * 100)}%</div>
                                <div className="bl">Higher-earning jobs</div>
                                <div className="bd">of jobs pay &gt; $3,333/month</div>
                              </div>
                            )}
                          </div>
                          {/* Industry breakdown */}
                          {(lodesData.retailJobs > 0 || lodesData.healthcareJobs > 0 || lodesData.foodServiceJobs > 0 || lodesData.artsEntertainmentJobs > 0) && (
                            <div>
                              <p className="kyp-charttitle">Jobs by Industry · Tract</p>
                              <div>
                                {[
                                  { label: 'Healthcare & Social Assistance', value: lodesData.healthcareJobs },
                                  { label: 'Food Service & Accommodation', value: lodesData.foodServiceJobs },
                                  { label: 'Retail Trade', value: lodesData.retailJobs },
                                  { label: 'Arts & Entertainment', value: lodesData.artsEntertainmentJobs },
                                ].filter(r => r.value > 0).sort((a, b) => b.value - a.value).map(({ label, value }) => {
                                  const maxVal = Math.max(lodesData!.healthcareJobs, lodesData!.foodServiceJobs, lodesData!.retailJobs, lodesData!.artsEntertainmentJobs);
                                  const pct = maxVal > 0 ? (value / maxVal) * 100 : 0;
                                  return (
                                    <div key={label} className="kyp-hbar wide" title={`${label}: ${value.toLocaleString()} jobs`}>
                                      <span className="hl">{label}</span>
                                      <div className="htrack"><i className="ind" style={{ width: `${pct}%` }}><span className="hbar-count">{value.toLocaleString()}</span></i></div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                          <div className="kyp-src">
                            Describes Census Tract {facts?.tractGeoid || "unavailable"}, not this address. Source: U.S. Census Bureau LEHD Origin-Destination Employment Statistics (LODES8), 2021. WAC = workers at workplace; RAC = workers at home.
                          </div>
                        </div>
                      ) : <p className="text-sm text-muted-foreground">Daytime employment data unavailable.</p>}
                    </div>
                  </div>

          {/* Voting Trends Section */}
            <div id="print-section-political" data-testid="section-political-profile">
              <KypSubhead subsection={peopleSubsections.voting} data-testid="trigger-voting-trends">
                <span className="lbl" data-testid="text-political-title">Voting &amp; Civic</span>
                <span className="ct">Community Area {facts?.communityArea || "unavailable"} · not rated</span>
              </KypSubhead>
              <div>
                  {isLoadingElection ? (
                    <div className="space-y-3">
                      <Skeleton className="h-6 w-2/3" />
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-3/4" />
                    </div>
                  ) : electionData ? (
                    <div className="space-y-6">
                      <div className="kyp-blocks two">
                        <div className="kyp-block ind">
                          <div className="bv txt" data-testid="badge-classification">{electionData.classification}</div>
                          <div className="bl" data-testid="text-trend">{electionData.trend}</div>
                        </div>
                        <div className="kyp-block slate">
                          <div className="bv" data-testid="text-dem-margin">
                            {electionData.avg_dem_margin > 0 ? 'D+' : 'R+'}{Math.abs(electionData.avg_dem_margin).toFixed(1)}%
                          </div>
                          <div className="bl">Average Democratic Margin</div>
                        </div>
                      </div>

                      <div>
                        <p className="kyp-charttitle">Presidential Elections</p>
                        <div>
                          <div className="overflow-x-auto">
                            <table className="kyp-votetab" data-testid="table-presidential">
                              <thead>
                                <tr>
                                  <th className="wide">Year</th>
                                  <th>Vote</th>
                                  <th>Margin</th>
                                  <th>Turnout</th>
                                </tr>
                              </thead>
                              <tbody>
                                {(['2024', '2020', '2016'] as const).map((year) => {
                                  const result = electionData.presidential[year];
                                  return (
                                    <tr key={year} data-testid={`row-presidential-${year}`}>
                                      <td>{year}</td>
                                      <td>
                                        <div className="kyp-votebar">
                                          <i className="dem" style={{ width: `${result.democratic_pct}%` }} />
                                          <i className="rep" style={{ width: `${result.republican_pct}%` }} />
                                        </div>
                                        <div className="kyp-votekey">
                                          <span><b>D</b> {result.democratic_pct.toFixed(1)}%</span>
                                          <span><b>R</b> {result.republican_pct.toFixed(1)}%</span>
                                        </div>
                                      </td>
                                      <td>
                                        <span className="kyp-votemargin" data-testid={`badge-margin-${year}`}>
                                          {result.margin}
                                        </span>
                                      </td>
                                      <td>
                                        {result.total_votes.toLocaleString()}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>

                      <div>
                        <p className="kyp-charttitle">Mayoral Elections</p>
                        <div className="kyp-mix" data-testid="section-mayoral">
                            {(['2023', '2019'] as const).map((year) => {
                              const result = electionData.mayoral[year];
                              return (
                                <div key={year} className="kyp-mixcard" data-testid={`card-mayoral-${year}`}>
                                  <div className="mh">{year} Runoff</div>
                                  <div className="kyp-mixrow">
                                    <span className="sw" style={{ background: "var(--kyp-indigoL)" }} />
                                    <span className="nm"><span data-testid={`text-winner-${year}`}>{result.winner}</span> ({result.winner_label})</span>
                                    <span className="pc">{result.winner_pct.toFixed(1)}%</span>
                                  </div>
                                  <div className="kyp-mixrow">
                                    <span className="sw" style={{ background: "var(--kyp-slate)" }} />
                                    <span className="nm">{result.opponent} ({result.opponent_label})</span>
                                    <span className="pc">{result.opponent_pct.toFixed(1)}%</span>
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      </div>

                      {electionData.referendums && electionData.referendums.length > 0 && (
                        <div>
                          <p className="kyp-charttitle">Recent Referendums</p>
                          <div data-testid="section-referendums">
                            {electionData.referendums.map((ref, idx) => (
                              <div key={idx} className="kyp-refrow" data-testid={`row-referendum-${idx}`}>
                                <div className="rn">
                                  <span data-testid={`text-referendum-question-${idx}`}>{ref.question}</span>
                                  <u>{ref.year}</u>
                                </div>
                                <div className="rt"><i style={{ width: `${ref.yes_pct}%` }} /></div>
                                <span className={`ro ${ref.passed ? 'passed' : 'failed'}`} data-testid={`badge-referendum-result-${idx}`}>
                                  {ref.passed ? 'Passed' : 'Failed'}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="kyp-src">
                        Describes Community Area {facts?.communityArea || "unavailable"}, not this address. Sources: {electionData.data_sources?.join(', ')}. Results are reported, not rated.
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Political data not available for this community area.
                    </p>
                  )}
                </div>
            </div>

          </div>

            </motion.div>
          </AccordionSection>

          <AccordionSection {...accProps("valuation")}>
          <ValuationCalculator
            key={run?.id ?? "new-run"}
            runId={id}
            onChatController={(controller) => { calculatorChatRef.current = controller; }}
            isDaycare={isDaycare}
            buildingSqFt={run?.manualBuildingSqFt || propertyTaxData?.buildingSquareFeet || pinLookupData?.commercialData?.bldgSf || 0}
            buildingAreaSource={run?.manualBuildingSqFt != null ? "Manual site entry" : propertyTaxData?.buildingSquareFeet != null ? "Cook County Assessor building record" : pinLookupData?.commercialData?.bldgSf != null ? "Commercial property record" : "No site-area record"}
            onUpdateProperty={({ id: propertyId, data }) => updateManualProperty.mutateAsync({ id: propertyId, data: data as any })}
            annualCountyTaxes={parseFormattedNumber(valuationAnnualTaxes)}
            annualInsuranceEstimate={parseFormattedNumber(valuationAnnualInsurance)}
            taxesInput={valuationAnnualTaxes}
            insuranceInput={valuationAnnualInsurance}
            insuranceEstimated={insuranceEstimated}
            onTaxesChange={setValuationAnnualTaxes}
            onInsuranceChange={(value) => { setInsuranceEstimated(false); setValuationAnnualInsurance(value); }}
            initialPurchasePrice={valuationPurchasePrice}
            listingListPrice={listingSnapshot?.status === "active" ? listingSnapshot.listPrice ?? null : null}
            listingMonthlyHoa={activeListingMonthlyHoa(listingSnapshot)}
            isCondo={(pinLookupData?.characteristicsData as { isCondo?: boolean } | undefined)?.isCondo === true || /^(204|299)$/.test(String(propertyTaxData?.propertyClass ?? "").replace(/\D/g, "")) || /\bcondo(?:minium)?\b/i.test(selectedProjectType ?? "")}
            onPurchasePriceChange={(value) => setValuationPurchasePrice(formatNumberWithCommas(value))}
            onSavePrice={handleSaveAskingPrice}
            savePending={updateManualProperty.isPending}
            mortgageRate={mortgageRateData?.rate ?? null}
            mortgageRateDate={mortgageRateData?.date ?? null}
            sbaBusinessRate={sbaRatesData?.sevenARate ?? null}
            sbaRealEstateRate={sbaRatesData?.fiveOhFourRate ?? null}
            initialLoanType={valuationLoanType as "conventional" | "fha_va" | "sba_business" | "sba_biz_re"}
            initialFinancing={{
              purchasePrice: valuationPurchasePrice, interestRate: valuationInterestRate || (mortgageRateData?.rate != null ? String(mortgageRateData.rate) : ""),
              businessPrice: sbaBusinessPrice, realEstatePrice: sbaRealEstatePrice,
              businessDown: sbaBusinessDownPercent, businessTerm: sbaBusinessTermYears, businessRate: sbaBusinessInterestRate,
              realEstateDown: sbaRealEstateDownPercent, realEstateTerm: sbaRealEstateTermYears, realEstateRate: sbaRealEstateInterestRate,
            }}
            initialUnitCount={homes.count ?? 1}
            unitCountSource={homes.count === null ? "not recorded by any source, so 1 is assumed; set it in Parcel & Building Details" : `${homes.count}, from ${homes.source === "chosen" ? "your number" : `the ${homes.label}`}${homes.disagree ? ". Sources disagree; see Parcel & Building Details" : ""}`}
            dscrLoanEligible={
              !String(propertyTaxData?.propertyClass ?? "").startsWith("5")
              && String(propertyTaxData?.propertyClass ?? "") !== "212"
              && !(Number(pinLookupData?.commercialData?.bldgSf) > 0)
              && (homes.count ?? 1) <= 4
            }
            commercialIncomeAllowed={
              String(propertyTaxData?.propertyClass ?? "").startsWith("5")
              || String(propertyTaxData?.propertyClass ?? "") === "212"
              || Number(pinLookupData?.commercialData?.bldgSf) > 0
              || Number(unitInputs.county?.commercial) > 0
            }
            commercialOnly={String(propertyTaxData?.propertyClass ?? "").startsWith("5") && !homes.count}
            onLoanTypeChange={setValuationLoanType}
            onFinancingChange={(next) => {
              setSbaBusinessPrice(next.businessPrice);
              setSbaRealEstatePrice(next.realEstatePrice);
              setSbaBusinessDownPercent(next.businessDown);
              setSbaBusinessTermYears(next.businessTerm);
              setSbaBusinessInterestRate(next.businessRate);
              setSbaRealEstateDownPercent(next.realEstateDown);
              setSbaRealEstateTermYears(next.realEstateTerm);
              setSbaRealEstateInterestRate(next.realEstateRate);
              setValuationInterestRate(next.interestRate);
            }}
            onMetric={handleValuationMetricBadge}
            onSnapshot={(snapshot) => {
              valuationSnapshotRef.current = snapshot;
              const inputs = snapshot.inputSnapshot as any;
              const nextNoiOption = snapshot.daycareModel ? inputs.daycare.choice : "";
              const nextManualNoi = inputs.directNoi ?? "";
              const nextRentalNoi = inputs.rentSource === "direct" ? "" : inputs.rentSource;
              const nextGrossIncome = inputs.grossIncomeForReport == null ? "" : String(Math.round(Number(inputs.grossIncomeForReport)));
              setValuationNoiOption((current) => current === nextNoiOption ? current : nextNoiOption);
              if (snapshot.daycareModel) setDaycareScenarioKey((current) => current === nextNoiOption ? current : nextNoiOption);
              setValuationManualNoi((current) => current === nextManualNoi ? current : nextManualNoi);
              setValuationRentalNoiOption((current) => current === nextRentalNoi ? current : nextRentalNoi);
              setValuationGrossIncome((current) => current === nextGrossIncome ? current : nextGrossIncome);
            }}
            daycareScenarioKey={daycareScenarioKey}
            daycareRevenueRate={daycareRevenueRate}
            taxRecordLabel="Cook County property tax record"
            listingStatedNoi={listingSnapshot?.status === "active" ? listingSnapshot.statedNoi ?? null : null}
            listingRevenue={listingSnapshot?.status === "active" ? (listingSnapshot as any).revenue ?? null : null}
            listingSde={listingSnapshot?.status === "active" ? (listingSnapshot as any).sde ?? null : null}
            listingEbitda={listingSnapshot?.status === "active" ? (listingSnapshot as any).ebitda ?? null : null}
            rentalSources={buildValuationRentalSources(
              listingSnapshot?.status === "active" ? listingSnapshot : null,
              rentcastRadiusData,
              rentcastData,
              fmrData,
              (homes.count ?? 1),
            )}
          />
          </AccordionSection>
          </div>{/* /kyp-acc */}

          {/* Step 5 — Generate Insight Report moved to the bottom */}
          {isReportUnlocked && run?.id && (run as any).insightAccess !== false && (
            <div className="kyp-gen" id="insight-report-section" data-testid="gen-insight">
                  <InsightReportSection
                    runId={run.id}
                    accessKey={shareKey ?? run.id}
                    canAccess={isReportUnlocked}
                    currentProjectType={selectedProjectType || (run as any)?.lastProjectType || null}
                    projectTypeComplete={!!(selectedProjectType || (run as any)?.lastProjectType)}
                    contextComplete={!!((run as any)?.lastFreeformDescription || (run as any)?.lastRole || (run as any)?.lastTransactionType)}
                    valuationComplete={!!(valuationPurchasePrice || sbaBusinessPrice || sbaRealEstatePrice || (run?.reportContext as any)?.valuation?.purchasePrice)}
                    onCompleteProjectType={() => {
                      setCypModalOpen(true);
                    }}
                    onCompleteContext={() => setShowFunnelEdit(true)}
                    onCompleteValuation={() => revealAnchor('valuation-calculator-section')}
                    registerTrigger={(fn) => { insightTriggerRef.current = fn; }}
                  />
            </div>
          )}

          </div>
          </div>
        </div>
      </main>

      {run && (
        <ReportChat
          key={run?.id ?? "report-chat"}
          runIds={[run.id]}
          address={run.address}
          projectType={selectedProjectType || run.lastProjectType}
          zoning={facts?.zoning}
          tifName={facts?.tifName}
          opportunityZone={facts?.opportunityZone}
          getReportSections={getReportSections}
          getCalculatorState={() => {
            const controller = calculatorChatRef.current;
            const state = controller?.getState();
            return state?.runId === run.id ? state : undefined;
          }}
          onApplyCalculatorProposal={async (proposal) => {
            const controller = calculatorChatRef.current;
            if (!controller || controller.getState().runId !== run.id) throw new Error("Open this property's calculator before applying changes.");
            await controller.apply(proposal);
          }}
        />
      )}

      {showFunnelEdit && run && (
        <FunnelModal
          address={run.address}
          initialAnswers={{
            role: (run as any).lastRole ?? null,
            transactionType: (run as any).lastTransactionType ?? null,
            projectType: run.lastProjectType ?? null,
            freeformDescription: (run as any).lastFreeformDescription ?? null,
            referralNeeds: (run as any).lastReferralNeeds ?? null,
          }}
          onComplete={(answers) => {
            setShowFunnelEdit(false);
            if (!answers) return;
            if (!isStandaloneReport) updateFunnelAnswers.mutate({ id: run.id, answers });
            if (answers.projectType) {
              setSelectedProjectType(answers.projectType);
            }
          }}
        />
      )}
    </div>
  );
}
