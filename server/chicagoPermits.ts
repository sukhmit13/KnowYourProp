import { gunzipSync, gzipSync } from "zlib";
import { homesIn, isSingleHome, kindIn, storiesIn } from "../shared/projectText";
import type { PermitState } from "../shared/nearbyProjects";

/** Shared Chicago construction permit client: new buildings, conversions that add or remove homes, major renovations and teardowns.
 *
 * This module intentionally owns the Socrata query, normalization, permit
 * categorization, and accessory exclusion. Consumers must not reimplement
 * any of those rules from raw permit records.
 */
export type ConstructionCategory = "singleFamily" | "multifamily" | "commercial";

interface RawPermit {
  permit_?: string;
  permit_type?: string;
  permit_status?: string;
  permit_milestone?: string;
  residential_unit_change?: string;
  application_start_date?: string;
  work_description?: string;
  issue_date?: string;
  reported_cost?: string;
  community_area?: string;
  latitude?: string;
  longitude?: string;
  street_number?: string;
  street_direction?: string;
  street_name?: string;
  contact_1_name?: string;
  contact_1_type?: string;
  contact_2_name?: string;
  contact_2_type?: string;
  contact_3_name?: string;
  contact_3_type?: string;
  contact_4_name?: string;
  contact_4_type?: string;
}

export type PermitWork = "new" | "renovation" | "demolition";
/** A renovation with no change in homes is listed only from this reported cost up. */
export const MAJOR_RENOVATION = 1_000_000;

export interface NewConstructionPermit {
  work: PermitWork;
  permitNumber: string;
  address: string;
  category: ConstructionCategory;
  workDescription: string;
  issueDate: string;
  status: string;
  milestone: string;
  state: PermitState;
  /** The City's own net change in homes. Null where it has not filled it in: before 2024 and in the newest months. */
  homesChange: number | null;
  reportedCost: number;
  communityArea: string;
  latitude: number | null;
  longitude: number | null;
  ownerName?: string;
  architectName?: string;
  contractorName?: string;
  stories?: number;
  units?: number;
  unitsAmbiguous?: boolean;
  parkingSpaces?: number;
  buildingUse?: string;
}

/** What the City's own status says about the permit today. */
export function permitState(status = ""): PermitState {
  if (/^(ACTIVE|PHASED)/i.test(status)) return "active";
  if (/^COMPLETE/i.test(status)) return "complete";
  if (/^(SUSPENDED|EXPIRED|REVOKED|STOP)/i.test(status)) return "stalled";
  if (/^CANCEL/i.test(status)) return "canceled";
  return "unknown";
}

export function categorizePermit(workDescription = ""): ConstructionCategory {
  if (/\b(TENT|STAGE|ERECTION STARTS)\b/i.test(workDescription)) return "commercial";
  const kind = kindIn(workDescription);
  if (kind !== "residential" && kind !== "mixed") return "commercial";
  return isSingleHome(workDescription) ? "singleFamily" : "multifamily";
}

export function isAccessoryStructure(workDescription = ""): boolean {
  const description = workDescription.toUpperCase();
  if (description.includes("ERECTION STARTS:")) return true;
  // A garage, porch or solar array on its own. "1-story garage" is still a garage, so its stories do not make it a building.
  const alone = description.replace(/\b(ON|AT|SERVING|WITHIN|FOR|OF|TO)\s+(AN?\s+|THE\s+)?EXISTING[^.]*/g, "").replace(/\bBUILDING PERMIT\b/g, "");
  if (!/\b(RESIDENCE|RESIDENTIAL|DWELLING|HOME|HOUSE|FLAT|UNITS?|D\.?U\.?S?\b|APARTMENTS?|SFR|TOWNHOMES?|TOWNHOUSES?|CONDOS?|BUILDING|RETAIL|OFFICE|MIXED[- ]?USE|SCHOOL|WAREHOUSE|HOTEL|RESTAURANT|STORE|MART|FACILITY)\b/.test(alone)
    && /\b(DETACHED|PRIVATE|CAR|FRAME|MASONRY)\b[^.]{0,40}\bGARAGE\b|\bGARAGE\b[^.]{0,30}\bDETACHED\b|\bREAR\b[^.]{0,20}\b(PORCH|DECK)\b|\bSOLAR\b/.test(alone)) return true;
  const core = description
    .replace(/\b(ON|AT|SERVING|CONTAINING|WITHIN)\s+(AN?\s+|THE\s+)?EXISTING[^.]*/g, "")
    .replace(/\bEXISTING\b[^.]*/g, "");
  if (/\b(STORY|STORIES|RESIDENCE|DWELLING|D\.?U\.?S?\b|APARTMENT|SFR|TOWNHOME|TOWNHOUSE|CONDO|RETAIL|OFFICE|MIXED[- ]?USE|SCHOOL|WAREHOUSE|HOTEL|RESTAURANT)\b/.test(core)) return false;
  return /\b(GARAGE|MOBILE STAGE|STAGE|TENT|CANOPY|CANOPIES|SCAFFOLD|FENCE|SHED|CARPORT|PERGOLA|GAZEBO)\b/.test(core);
}

function parseDetails(workDescription: string) {
  const description = workDescription.toUpperCase();
  const homes = homesIn(workDescription);
  const parkingSpaces = description.match(/\b(\d+)[\s-](?:PARKING\s*SPACES?|CAR\s*GARAGE|CAR\s*PARKING|STALLS?)\b/)?.[1];
  let buildingUse: string | undefined;
  if (/\bMIXED[- ]USE\b/.test(description)) buildingUse = "Mixed Use";
  else if (/\bRETAIL\b/.test(description)) buildingUse = "Retail";
  else if (/\bOFFICE\b/.test(description)) buildingUse = "Office";
  else if (/\bRESTAURANT\b/.test(description)) buildingUse = "Restaurant";
  else if (/\bHOTEL|MOTEL\b/.test(description)) buildingUse = "Hotel";
  else if (/\bWAREHOUSE\b/.test(description)) buildingUse = "Warehouse";
  else if (/\bAPARTMENT\b/.test(description)) buildingUse = "Apartment";
  else if (/\bCONDOMINIUM|CONDO\b/.test(description)) buildingUse = "Condominium";
  else if (/\bTOWN ?HOME|TOWNHOUSE\b/.test(description)) buildingUse = "Townhome";
  else if (/\bSINGLE[- ]FAMILY|S\.?F\.?R\.?|RESIDENCE\b/.test(description)) buildingUse = "Single Family";
  return {
    stories: storiesIn(workDescription) ?? undefined,
    units: homes.units ?? undefined,
    unitsAmbiguous: homes.ambiguous,
    parkingSpaces: parkingSpaces ? Number(parkingSpaces) : undefined,
    buildingUse,
  };
}

function contacts(raw: RawPermit) {
  const entries = [1, 2, 3, 4].map((n) => ({
    name: raw[`contact_${n}_name` as keyof RawPermit] as string | undefined,
    type: raw[`contact_${n}_type` as keyof RawPermit] as string | undefined,
  }));
  return {
    ownerName: entries.find((entry) => entry.name && /OWNER/i.test(entry.type || ""))?.name,
    architectName: entries.find((entry) => entry.name && /ARCHITECT/i.test(entry.type || ""))?.name,
    contractorName: entries.find((entry) => entry.name && /GENERAL CONTRACTOR/i.test(entry.type || ""))?.name,
  };
}

function normalize(raw: RawPermit): NewConstructionPermit {
  const workDescription = raw.work_description || "";
  // Chicago's current Building Permits schema includes the suffix in
  // street_name (for example, "WABASH AVE"); there is no separate suffix field.
  const address = [raw.street_number, raw.street_direction, raw.street_name].filter(Boolean).join(" ") || "Address unavailable";
  const latitude = Number(raw.latitude);
  const longitude = Number(raw.longitude);
  const homesChange = raw.residential_unit_change == null || raw.residential_unit_change === "" ? null : Number(raw.residential_unit_change);
  const work: PermitWork = /WRECKING|DEMOLITION/i.test(raw.permit_type || "") ? "demolition" : /RENOVATION/i.test(raw.permit_type || "") ? "renovation" : "new";
  const details = parseDetails(workDescription);
  // The City's count beats one read from the wording. It enters zero for work on a building that stands, and for one phase of a new one.
  if (work === "new" && homesChange && homesChange > 0) Object.assign(details, { units: homesChange, unitsAmbiguous: false });
  if (homesChange === 0 && !/REVISION|FOUNDATION|CAISSON|PILES?\b|EXCAVAT|SHORING|SUPERSTRUCTURE|CORE AND SHELL/i.test(workDescription)) details.units = undefined;
  return {
    work,
    permitNumber: raw.permit_ || `${address}-${raw.issue_date || ""}`,
    address,
    category: homesChange === 1 && work === "new" ? "singleFamily" : homesChange && homesChange > 1 && work === "new" ? "multifamily" : categorizePermit(workDescription),
    workDescription,
    issueDate: (raw.issue_date || "").slice(0, 10),
    status: raw.permit_status || "",
    milestone: raw.permit_milestone || "",
    state: permitState(raw.permit_status),
    homesChange,
    reportedCost: Number(raw.reported_cost) || 0,
    communityArea: raw.community_area || "",
    latitude: Number.isFinite(latitude) ? latitude : null,
    longitude: Number.isFinite(longitude) ? longitude : null,
    ...contacts(raw),
    ...details,
  };
}

type Saved = { packed: string };
let cached: { permits: NewConstructionPermit[]; fetchedAt: number } | null = null;
let inFlight: Promise<NewConstructionPermit[]> | null = null;
const CACHE_MS = 24 * 60 * 60 * 1000;
// Change the name when the rules above change, so a copy built by older rules is not used.
const STORE = ["construction-permits", "v3"] as const;

async function download(): Promise<NewConstructionPermit[]> {
  const startDate = `${new Date().getFullYear() - 3}-01-01`;
  const select = "permit_,permit_type,permit_status,permit_milestone,residential_unit_change,work_description,issue_date,reported_cost,community_area,latitude,longitude,street_number,street_direction,street_name,contact_1_name,contact_1_type,contact_2_name,contact_2_type,contact_3_name,contact_3_type,contact_4_name,contact_4_type";
  const where = `issue_date >= '${startDate}' AND (permit_type in('PERMIT - NEW CONSTRUCTION','PERMIT - WRECKING/DEMOLITION') OR (permit_type='PERMIT - RENOVATION/ALTERATION' AND (residential_unit_change::number != 0 OR reported_cost::number >= ${MAJOR_RENOVATION} OR (residential_unit_change IS NULL AND upper(work_description) like '%CONVER%'))))`;
  const limit = 5000;
  const page = async (offset: number): Promise<RawPermit[]> => {
    const query = new URLSearchParams({ "$select": select, "$where": where, "$order": "issue_date DESC, permit_", "$limit": String(limit), "$offset": String(offset) });
    const response = await fetch(`https://data.cityofchicago.org/resource/ydr8-5enu.json?${query}`, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`Chicago permits API ${response.status}: ${(await response.text()).slice(0, 500)}`);
    return await response.json() as RawPermit[];
  };
  const results: RawPermit[] = [];
  for (let offset = 0; ; offset += 3 * limit) {
    const pages = await Promise.all([page(offset), page(offset + limit), page(offset + 2 * limit)]);
    results.push(...pages.flat());
    if (pages[2].length < limit) break;
  }
  const byPermit = new Map<string, RawPermit>();
  for (const raw of results) {
    const key = raw.permit_ || `${raw.street_number}|${raw.street_name}|${raw.issue_date}`;
    if (!byPermit.has(key)) byPermit.set(key, raw);
  }
  const permits = Array.from(byPermit.values()).map(normalize).filter((p) => p.work !== "new" || !isAccessoryStructure(p.workDescription));
  console.log(`[CONSTRUCTION PERMITS] ${permits.length} kept from ${results.length} records`);
  return permits;
}

/** One copy for everyone. A copy up to a week old answers at once while a newer one is collected behind it. */
export async function getConstructionPermits(): Promise<NewConstructionPermit[]> {
  if (!cached) {
    const { getShared } = await import("./sharedCache");
    const saved = await getShared<Saved>(STORE[0], STORE[1], 7);
    if (saved && !cached) cached = { permits: JSON.parse(gunzipSync(Buffer.from(saved.body.packed, "base64")).toString()), fetchedAt: Date.parse(saved.fetchedAt) };
  }
  if (cached && Date.now() - cached.fetchedAt < CACHE_MS) return cached.permits;
  inFlight ??= (async () => {
    const permits = await download();
    cached = { permits, fetchedAt: Date.now() };
    const { putShared } = await import("./sharedCache");
    await putShared(STORE[0], STORE[1], { packed: gzipSync(JSON.stringify(permits)).toString("base64") } satisfies Saved);
    return permits;
  })().finally(() => { inFlight = null; });
  if (cached && Date.now() - cached.fetchedAt < 7 * CACHE_MS) {
    inFlight.catch((e) => console.error("[CONSTRUCTION PERMITS] refresh:", e.message));
    return cached.permits;
  }
  return inFlight;
}

/** New buildings only. */
export async function getChicagoNewConstructionPermits(): Promise<NewConstructionPermit[]> {
  return (await getConstructionPermits()).filter((p) => p.work === "new");
}
