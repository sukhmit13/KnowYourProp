import { taxSmartArea } from "./taxSmartAreas";
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as turf from '@turf/turf';
import { onListChange } from './keptLists';
import type { OfficialAreas } from "../shared/officialAreas";
import { incentivePurposeAdjustment } from "../shared/incentivePurpose";
import { INCENTIVE_RULES, propertyKind, historicMatch, isEntityType, type HistoricRecord } from "../shared/incentiveRules";
import { isVisibleIncentive, type ApplicationAvailability } from "../shared/incentiveLifecycle";
import { lookupHomegrownZone, homegrownIncomeColumn, homegrownRecaptureColumn, HOMEGROWN_ZONE_MAP } from "./homegrownZones";
import { checkAddressIncentives } from "./addressIncentives";
import { checkFit, liveFacts, type FitFacts } from "./incentiveFit";
import { currentNote, type DatedNote } from "../shared/incentiveDates";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface IncentiveProgram {
  key: string;
  name: string;
  category: string;
  method: 'chicago_polygon' | 'use_based' | 'conditional' | 'federal_tract' | 'federal_zcta' | 'manual' | 'derived' | 'tract_lookup' | 'zoning_check' | 'project_type_check' | 'official_homegrown_zone' | 'official_area' | 'citywide' | 'fit';
  implement: 'now' | 'needs_data' | 'stub' | 'discontinued';
  geojsonEndpoint?: string;
  featureNameProp?: string[];
  featureNumberProp?: string[];
  requiresZoningPrefix?: string[];
  requiresProjectType?: string[];
  requiresLandmark?: boolean;
  requiresOfficialLandmark?: boolean;
  isRequirement?: boolean;
  maxUnits?: number;
  automatic: boolean;
  priority?: string;
  tractLookupFile?: string;
  grantType?: string;
  applicationDates?: string;
  applicationAvailability?: ApplicationAvailability;
  nextRoundNote?: string;
  /** Published dates that stop showing by themselves once they pass. */
  dates?: DatedNote[];
  learnMoreUrl?: string;
  detailColumns?: Array<{ head: string; items: string[] }>;
  detailColumnsHighNeed?: Array<{ head: string; items: string[] }>;
  additionalLinks?: Array<{ label: string; href: string }>;
  lenders?: Array<{ name: string; contact: string; phone: string }>;
  resultPhrasing: {
    inArea?: string;
    inAreaHighNeed?: string;
    notInArea?: string;
    potentiallyEligible?: string;
    notApplicableUnits?: string;
    notApplicable?: string;
    pending?: string;
    manual?: string;
    discontinued?: string;
  };
}

interface IncentivesConfig {
  programs: IncentiveProgram[];
}

export interface CheckResult {
  key: string;
  name: string;
  category: string;
  status: 'in_area' | 'not_in_area' | 'potentially_eligible' | 'not_applicable' | 'manual_check' | 'data_pending';
  statement: string;
  automatic: boolean;
  actionRequired: boolean;
  priority?: string;
  isRequirement?: boolean;
  awaitingProjectType?: boolean;
  grantType?: string;
  applicationDates?: string;
  applicationAvailability?: ApplicationAvailability;
  nextRoundNote?: string;
  learnMoreUrl?: string;
  source?: { label: string; url: string };
  detailColumns?: Array<{ head: string; items: string[] }>;
  additionalLinks?: Array<{ label: string; href: string }>;
  lenders?: Array<{ name: string; contact: string; phone: string }>;
}

export interface IncentivesCheckInput extends HistoricRecord {
  role?: string | null;
  transactionType?: string | null;
  entityType?: string | null;
  isCondo?: boolean;
  /** Cook County assessor class; stands in for the use until one is chosen. */
  propertyClass?: string | null;
  lat: number;
  lon: number;
  address?: string | null;
  projectCategory?: string | null;
  projectType?: string | null;
  /** Live answers for this point; missing means they could not be checked. */
  officialAreas?: Pick<OfficialAreas, "dda"> | null;
  tractGeoid?: string | null;
  zipCode?: string | null;
  zoningCode?: string | null;
  unitCount?: number | null;
}

let config: IncentivesConfig | null = null;
const geojsonCache = new Map<string, { data: any; until: number }>();
const LAYER_MS = 24 * 60 * 60_000;
let initPromise: Promise<void> | null = null;
onListChange('r3_target_tracts.json', () => { tractDataCache.delete('r3_target_tracts.json'); });

function loadConfig(): IncentivesConfig {
  if (config) return config;
  const configPath = path.join(__dirname, 'data/incentives-config.json');
  const raw = fs.readFileSync(configPath, 'utf-8');
  config = JSON.parse(raw) as IncentivesConfig;
  return config;
}

interface TractSets { targeted: Set<string>; highNeed: Set<string> }
const tractDataCache = new Map<string, TractSets>();
function loadTractData(filename: string): TractSets {
  if (tractDataCache.has(filename)) return tractDataCache.get(filename)!;
  const filePath = path.join(__dirname, 'data', filename);
  const raw = fs.readFileSync(filePath, 'utf-8');
  const data = JSON.parse(raw) as { targeted_geoids: string[]; high_need_geoids?: string[] };
  const sets: TractSets = {
    targeted: new Set(data.targeted_geoids),
    highNeed: new Set(data.high_need_geoids ?? []),
  };
  tractDataCache.set(filename, sets);
  return sets;
}

function getFeatureProp(props: Record<string, any>, candidates: string[]): string | null {
  for (const key of candidates) {
    const val = props[key];
    if (val != null && val !== '') return String(val);
  }
  const lowerProps: Record<string, any> = {};
  for (const [k, v] of Object.entries(props)) {
    lowerProps[k.toLowerCase()] = v;
  }
  for (const key of candidates) {
    const val = lowerProps[key.toLowerCase()];
    if (val != null && val !== '') return String(val);
  }
  return null;
}

async function fetchAndCacheGeoJSON(key: string, endpoint: string): Promise<any> {
  const saved = geojsonCache.get(key);
  if (saved && saved.until > Date.now()) return saved.data;
  // Support local file paths (relative to server/data/) as well as remote URLs
  const isLocal = !endpoint.startsWith('http://') && !endpoint.startsWith('https://');
  if (isLocal) {
    const filePath = path.join(__dirname, 'data', endpoint.replace(/^\.?\/?data\//, ''));
    console.log(`[incentivesChecker] Loading local GeoJSON for ${key}`);
    const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    geojsonCache.set(key, { data, until: Infinity });
    console.log(`[incentivesChecker] Cached ${data.features?.length ?? 0} features for ${key} (local)`);
    return data;
  }
  console.log(`[incentivesChecker] Fetching GeoJSON for ${key}`);
  try {
    const res = await fetch(endpoint, { signal: AbortSignal.timeout(saved ? 8_000 : 45_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    geojsonCache.set(key, { data, until: Date.now() + LAYER_MS });
    console.log(`[incentivesChecker] Cached ${data.features?.length ?? 0} features for ${key}`);
    return data;
  } catch (err: any) {
    console.warn(`[incentivesChecker] Failed to fetch GeoJSON for ${key}: ${err.message}`);
    // Yesterday's boundaries are still the City's boundaries; try again in an hour.
    if (saved) { saved.until = Date.now() + 60 * 60_000; return saved.data; }
    throw err;
  }
}

export function initIncentivesChecker(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const cfg = loadConfig();
    const polygonPrograms = cfg.programs.filter(
      p => p.method === 'chicago_polygon' && p.implement === 'now' && p.geojsonEndpoint
    );
    await Promise.allSettled(
      polygonPrograms.map(p => fetchAndCacheGeoJSON(p.key, p.geojsonEndpoint!))
    );
    console.log(`[incentivesChecker] Init complete for ${polygonPrograms.length} polygon layer(s)`);
  })();
  return initPromise;
}

/**
 * Check whether a zoning code matches any of the given prefixes.
 * Handles multi-character prefixes like "PMD" before single-char "P".
 */
function zoningMatchesPrefixes(zoningUpper: string, prefixes: string[]): boolean {
  const sorted = [...prefixes].sort((a, b) => b.length - a.length);
  return sorted.some(p => zoningUpper.startsWith(p.toUpperCase()));
}

export async function checkIncentives(input: IncentivesCheckInput, facts: FitFacts = liveFacts(input)): Promise<CheckResult[]> {
  const cfg = loadConfig();
  const results: CheckResult[] = [];
  const pt = turf.point([input.lon, input.lat]);

  const zoningUpper = input.zoningCode?.toUpperCase() ?? '';
  const hasZoning = zoningUpper.length > 0;

  // Place checks start together, so the slowest one sets the wait instead of the sum of them all.
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const fits = new Map(cfg.programs.filter(p => p.method === 'fit' && isVisibleIncentive(p) && !incentivePurposeAdjustment(p.key, input))
    .map(p => [p.key, checkFit(p.key, input, facts, today)] as const));
  const addressPrograms = checkAddressIncentives(input, () =>
    fetchAndCacheGeoJSON("ssa", cfg.programs.find(p => p.key === "ssa")!.geojsonEndpoint!));

  for (const program of cfg.programs) {
    if (!isVisibleIncentive(program)) continue;
    const purpose = incentivePurposeAdjustment(program.key, input);
    // "Needs separate work" still means nothing at a building the City's list says is no landmark.
    const noLandmark = !!program.requiresOfficialLandmark && input.isOfficialLandmark === false;
    if (purpose && !(purpose.state === 1 && noLandmark)) {
      results.push({
        key: program.key, name: program.name, category: program.category,
        status: purpose.state === 3 ? "not_applicable" : "manual_check",
        statement: purpose.note, automatic: false, actionRequired: purpose.state === 1,
        priority: program.priority, isRequirement: program.isRequirement,
      });
      continue;
    }

    // ── Universal gate: max-units cap ─────────────────────────────────────────
    // If a program is limited to a maximum unit count and we know the actual
    // unit count exceeds that cap, suppress as not applicable.
    const screenedUnitCount = input.isCondo ? 1 : input.unitCount;
    if (program.maxUnits != null && screenedUnitCount != null && !isNaN(screenedUnitCount)) {
      if (screenedUnitCount > program.maxUnits) {
        const stmt = (program.resultPhrasing.notApplicableUnits ?? `${program.name} is available for properties with up to {maxUnits} unit(s). This property has {unitCount} unit(s).`)
          .replace('{maxUnits}', String(program.maxUnits))
          .replace('{unitCount}', String(screenedUnitCount));
        results.push({
          key: program.key, name: program.name, category: program.category,
          status: 'not_applicable', statement: stmt,
          automatic: program.automatic, actionRequired: false, priority: program.priority,
        });
        continue;
      }
    }

    // ── Geographic polygon check ──────────────────────────────────────────────
    if (program.method === 'official_homegrown_zone' && program.implement === 'now') {
      const match = await lookupHomegrownZone(input.lat, input.lon);
      const zone = match.status === "matched" ? match.zone : null;
      results.push({
        key: program.key, name: program.name, category: program.category,
        status: zone ? "in_area" : match.status === "outside" ? "not_in_area" : "data_pending",
        statement: zone
          ? (zone === "B" ? program.resultPhrasing.inAreaHighNeed! : program.resultPhrasing.inArea!)
          : match.status === "outside"
            ? "The property location does not intersect a HomeGrown Zone A or B on the City's official map. Confirm the address and eligibility with NLS or TRP."
            : "HomeGrown zone could not be verified against the City's official map. No zone or income cap has been assumed; use the City Zone Lookup or confirm with NLS or TRP.",
        detailColumns: zone ? [
          homegrownIncomeColumn(zone),
          ...(zone === "B" ? program.detailColumnsHighNeed ?? [] : (program.detailColumns ?? []).slice(1)),
          homegrownRecaptureColumn,
        ] : undefined,
        automatic: false, actionRequired: true, priority: program.priority,
      });
    } else if (program.method === 'chicago_polygon' && program.implement === 'now') {
      let geojson: any;
      try {
        geojson = await fetchAndCacheGeoJSON(program.key, program.geojsonEndpoint!);
      } catch {
        results.push({
          key: program.key, name: program.name, category: program.category,
          status: 'data_pending',
          statement: `${program.name} check temporarily unavailable — layer could not be loaded.`,
          automatic: program.automatic, actionRequired: false, priority: program.priority,
        });
        continue;
      }

      let matched = false;
      let matchedProps: Record<string, any> = {};
      for (const feature of geojson.features ?? []) {
        try {
          if (turf.booleanPointInPolygon(pt, feature)) {
            matched = true;
            matchedProps = feature.properties ?? {};
            break;
          }
        } catch { /* skip malformed features */ }
      }

      if (matched) {
        let stmt = program.resultPhrasing.inArea ?? `In a ${program.name} area.`;
        const name = getFeatureProp(matchedProps, program.featureNameProp ?? ['name', 'NAME']) ?? '';
        const number = getFeatureProp(matchedProps, program.featureNumberProp ?? []) ?? '';
        stmt = stmt.replace('{name}', name).replace('{number}', number).replace('{corridorName}', name);
        results.push({
          key: program.key, name: program.name, category: program.category,
          status: 'in_area', statement: stmt,
          automatic: program.automatic, actionRequired: !program.automatic, priority: program.priority,
        });
      } else {
        results.push({
          key: program.key, name: program.name, category: program.category,
          status: 'not_in_area',
          statement: program.resultPhrasing.notInArea ?? `Not in a ${program.name} area.`,
          automatic: program.automatic, actionRequired: false, priority: program.priority,
        });
      }

    // ── Use, buyer and place together ─────────────────────────────────────────
    } else if (program.method === 'fit') {
      const { availability, ...answer } = await fits.get(program.key)!;
      results.push({ key: program.key, name: program.name, category: program.category, ...answer,
        automatic: false, actionRequired: answer.status === 'manual_check', priority: program.priority, applicationAvailability: availability });

    // ── Use-based check (project use + zoning inference + unit count) ──────────
    } else if (program.method === 'use_based' && program.implement === 'now') {

      // Clear mismatches were already ruled out by the shared rulebook above.
      const rule = INCENTIVE_RULES[program.key];
      const kind = propertyKind(input);
      const units = screenedUnitCount != null && screenedUnitCount > 0 ? screenedUnitCount : null;
      const base = {
        key: program.key, name: program.name, category: program.category,
        automatic: program.automatic, priority: program.priority, isRequirement: program.isRequirement,
      };
      const phrase = program.resultPhrasing.potentiallyEligible ?? `Potentially eligible for ${program.name}.`;
      if (!kind) {
        results.push({ ...base, status: 'data_pending', actionRequired: false, awaitingProjectType: true,
          statement: `Choose a planned use to check ${program.name}.` });
      } else if (rule?.minUnits && units == null && kind.kind !== 'commercial' && kind.kind !== 'industrial' && kind.kind !== 'civic') {
        results.push({ ...base, status: 'manual_check', actionRequired: true,
          statement: `The one thing to confirm: the number of units. ${program.name} needs ${rule.minUnits} or more, and no unit count was found for this property.` });
      } else if (rule?.confirm) {
        results.push({ ...base, status: 'manual_check', actionRequired: true, statement: rule.confirm });
      } else {
        results.push({ ...base, status: 'potentially_eligible', actionRequired: !program.automatic, statement: phrase });
      }

    // ── Live HUD map ──────────────────────────────────────────────────────────
    } else if (program.method === 'official_area') {
      const area = input.officialAreas?.dda;
      results.push({
        key: program.key, name: program.name, category: program.category, automatic: program.automatic, priority: program.priority,
        status: area?.status === 'yes' ? 'in_area' : area?.status === 'no' ? 'not_in_area' : 'data_pending',
        statement: area?.status === 'yes' ? [program.resultPhrasing.inArea!.replace('{name}', area.name ?? 'listed'), area.detail].filter(Boolean).join(' ')
          : area?.status === 'no' ? program.resultPhrasing.notInArea! : "HUD's map did not respond, so this could not be checked.",
        source: area ? { label: area.source, url: area.sourceUrl } : undefined, actionRequired: false,
      });

    // ── Conditional (landmark-gated) ──────────────────────────────────────────
    } else if (program.method === 'conditional' && program.implement === 'now') {
      if (program.requiresLandmark) {
        const match = historicMatch(program.key, input);
        results.push({ source: match.source,
          key: program.key, name: program.name, category: program.category, status: match.status,
          statement: match.note ?? program.resultPhrasing.potentiallyEligible ?? `Potentially eligible for ${program.name}.`,
          automatic: program.automatic, actionRequired: match.status !== 'not_applicable', priority: program.priority,
        });
      } else if (program.requiresOfficialLandmark) {
        const isOfficial = !!input.isOfficialLandmark, unchecked = input.isOfficialLandmark === null;
        results.push({
          key: program.key, name: program.name, category: program.category,
          status: isOfficial ? 'potentially_eligible' : unchecked ? 'data_pending' : 'not_applicable',
          statement: unchecked ? "The City's landmark list could not be checked for this address." : isOfficial
            ? (program.resultPhrasing.potentiallyEligible ?? `Potentially eligible for ${program.name}.`)
            : (program.resultPhrasing.notApplicable ?? `Not applicable — official Chicago Landmark designation required.`),
          automatic: program.automatic,
          actionRequired: isOfficial ? !program.automatic : false,
          priority: program.priority,
        });
      }

    // ── Federal tract / ZCTA (needs_data) ────────────────────────────────────
    } else if (
      (program.method === 'federal_tract' || program.method === 'federal_zcta') &&
      program.implement === 'needs_data'
    ) {
      results.push({
        key: program.key, name: program.name, category: program.category,
        status: 'data_pending',
        statement: program.resultPhrasing.pending ?? `${program.name} check pending — dataset not yet loaded.`,
        automatic: program.automatic, actionRequired: false, priority: program.priority,
      });

    // ── Tract lookup (local JSON set) ─────────────────────────────────────────
    } else if (program.method === 'tract_lookup' && program.implement === 'now') {
      const tractFile = program.tractLookupFile;
      if (!tractFile) continue;
      let sets: TractSets;
      try {
        sets = loadTractData(tractFile);
      } catch {
        results.push({
          key: program.key, name: program.name, category: program.category,
          status: 'data_pending',
          statement: `${program.name} check temporarily unavailable — dataset could not be loaded.`,
          automatic: program.automatic, actionRequired: false, priority: program.priority,
        });
        continue;
      }
      const lenders = program.lenders;
      if (!input.tractGeoid) {
        results.push({
          key: program.key, name: program.name, category: program.category,
          status: 'manual_check',
          statement: program.resultPhrasing.manual ?? `${program.name}: census tract not available — manual check required.`,
          automatic: false, actionRequired: true, priority: program.priority,
          ...(lenders ? { lenders } : {}),
        });
      } else if (sets.targeted.has(input.tractGeoid)) {
        const isHighNeed = sets.highNeed.size > 0 && sets.highNeed.has(input.tractGeoid);
        const stmt = isHighNeed && program.resultPhrasing.inAreaHighNeed
          ? program.resultPhrasing.inAreaHighNeed
          : (program.resultPhrasing.inArea ?? `${program.name}: property is in a targeted area.`);
        results.push({
          key: program.key, name: program.name, category: program.category,
          status: 'in_area', statement: stmt,
          detailColumns: isHighNeed ? program.detailColumnsHighNeed : program.detailColumns,
          automatic: program.automatic, actionRequired: !program.automatic, priority: program.priority,
          ...(lenders ? { lenders } : {}),
        });
      } else {
        results.push({
          key: program.key, name: program.name, category: program.category,
          status: 'not_in_area',
          statement: program.resultPhrasing.notInArea ?? `${program.name}: property is not in a targeted area.`,
          automatic: program.automatic, actionRequired: false, priority: program.priority,
          ...(lenders ? { lenders } : {}),
        });
      }

    // ── Open to buyers anywhere in the city ───────────────────────────────────
    } else if (program.method === 'citywide' && program.implement === 'now') {
      const target = program.key === 'taxsmart_mcc' ? taxSmartArea(input.tractGeoid) : null;
      // The first column is for most of Chicago and the second for target areas. Both show when it is not settled.
      const columns = target?.area === "yes" ? program.detailColumns?.slice(1) : target?.area === "no" ? program.detailColumns?.slice(0, 1) : program.detailColumns;
      results.push({
        key: program.key, name: program.name, category: program.category, status: 'potentially_eligible',
        statement: target ? program.resultPhrasing.potentiallyEligible!.replace('{area}', target.statement) : program.resultPhrasing.manual!,
        detailColumns: columns, lenders: program.lenders,
        automatic: program.automatic, actionRequired: true, priority: program.priority,
      });

    // ── Zoning-only check ─────────────────────────────────────────────────────
    } else if (program.method === 'zoning_check' && program.implement === 'now') {
      const prefixes = program.requiresZoningPrefix ?? [];
      if (!hasZoning) {
        results.push({
          key: program.key, name: program.name, category: program.category,
          status: 'manual_check',
          statement: program.resultPhrasing.manual ?? `${program.name}: zoning data unavailable — manual check required.`,
          automatic: false, actionRequired: true, priority: program.priority,
        });
      } else if (zoningMatchesPrefixes(zoningUpper, prefixes)) {
        results.push({
          key: program.key, name: program.name, category: program.category,
          status: 'potentially_eligible',
          statement: (program.resultPhrasing.potentiallyEligible ?? `${program.name}: zoning ${input.zoningCode} qualifies.`)
            .replace('{zoning}', input.zoningCode ?? zoningUpper),
          automatic: program.automatic, actionRequired: !program.automatic, priority: program.priority,
        });
      } else {
        results.push({
          key: program.key, name: program.name, category: program.category,
          status: 'not_applicable',
          statement: (program.resultPhrasing.notApplicable ?? `${program.name}: zoning ${input.zoningCode} is not eligible.`)
            .replace('{zoning}', input.zoningCode ?? zoningUpper),
          automatic: program.automatic, actionRequired: false, priority: program.priority,
        });
      }

    // ── Project use exact match ──────────────────────────────────────────────
    } else if (program.method === 'project_type_check' && program.implement === 'now') {
      const projectType = input.projectType ?? null;
      const allowedTypes = program.requiresProjectType ?? [];
      if (!projectType) {
        results.push({
          key: program.key, name: program.name, category: program.category,
          status: 'data_pending',
          statement: `Select a project use to check ${program.name} eligibility.`,
          automatic: program.automatic, actionRequired: false,
          priority: program.priority, awaitingProjectType: true,
        });
      } else if (allowedTypes.some(t => t.toLowerCase() === projectType.toLowerCase())) {
        const only = INCENTIVE_RULES[program.key]?.onlyFor;
        if (only && !isEntityType(input.entityType)) {
          results.push({
            key: program.key, name: program.name, category: program.category, status: 'manual_check',
            statement: `The one thing to confirm: whether yours is a ${only.entity === "nonprofit" ? "nonprofit" : "for-profit business"}. ${only.why}`,
            automatic: false, actionRequired: true, priority: program.priority,
          });
          continue;
        }
        results.push({
          key: program.key, name: program.name, category: program.category,
          status: 'potentially_eligible',
          statement: program.resultPhrasing.potentiallyEligible ?? `Potentially eligible for ${program.name}.`,
          automatic: program.automatic, actionRequired: !program.automatic,
          priority: program.priority,
        });
      } else {
        results.push({
          key: program.key, name: program.name, category: program.category,
          status: 'not_applicable',
          statement: program.resultPhrasing.notApplicable ?? `Not applicable — project use does not qualify for ${program.name}.`,
          automatic: program.automatic, actionRequired: false,
          priority: program.priority,
        });
      }

    // ── Manual / stub ─────────────────────────────────────────────────────────
    } else if (
      (program.method === 'manual' || program.method === 'derived') &&
      (program.implement === 'stub' || program.implement === 'now')
    ) {
      results.push({
        key: program.key, name: program.name, category: program.category,
        status: 'manual_check',
        statement: [program.resultPhrasing.manual, INCENTIVE_RULES[program.key]?.confirm].filter(Boolean).join(' ') || `Confirm ${program.name} with the program.`,
        automatic: program.automatic, actionRequired: true, priority: program.priority,
      });
    }
  }

  // The SSA map is the same one the general designation card uses. Local programs
  // are added only after an exact official geographic match.
  results.push(...await addressPrograms);

  // Post-process: attach grantType / applicationDates / nextRoundNote from config to each result
  for (const result of results) {
    const source = INCENTIVE_RULES[result.key]?.source;
    if (source) result.source ??= source;
  }
  const programMap = new Map(cfg.programs.map(p => [p.key, p]));
  for (const result of results) {
    const prog = programMap.get(result.key);
    if (prog) {
      if (prog.grantType) result.grantType = prog.grantType;
      if (prog.applicationDates) result.applicationDates = prog.applicationDates;
      if (prog.nextRoundNote) result.nextRoundNote = prog.nextRoundNote;
      const dated = currentNote(prog.dates);
      if (dated) result.nextRoundNote = dated;
      const intake = prog.applicationAvailability ?? result.applicationAvailability;
      delete result.applicationAvailability;
      if (intake && currentNote([{ until: intake.until, text: intake.notice }]) && ["in_area", "potentially_eligible", "manual_check"].includes(result.status)) {
        result.applicationAvailability = intake;
        const relevance = result.status === "in_area" || result.status === "potentially_eligible"
          ? "Likely relevant to your project, but not currently accepting new applications. "
          : "";
        result.statement = `${relevance}${intake.notice} ${result.statement}`;
        result.automatic = false;
        result.actionRequired = false;
      }
      if (prog.learnMoreUrl) result.learnMoreUrl = prog.learnMoreUrl;
      if (prog.additionalLinks) result.additionalLinks = prog.additionalLinks;
      if (prog.method === "official_homegrown_zone") {
        result.additionalLinks = [...(result.additionalLinks ?? []), { label: "City Zone Lookup", href: HOMEGROWN_ZONE_MAP }];
      }
    }
  }

  return results;
}
