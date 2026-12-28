import { COMMUNITY_AREA_NAMES } from "../shared/communityAreaNames";
import { PEOPLE_FILE, rankPermitPeople } from "./architectRankings";
import type { KeptList, ListFile } from "./keptLists";
import {
  SPECIALTY_DISPLAY_NAMES, classifyPermitProjectScope, classifyPermitSpecialty, classifyPermitWorkTypes,
  extractContractorContacts, generateContractorSlug, isRoleRelevantToWorkType,
} from "./utils/contractorClassification";

/** Contractors named on Chicago building permits over the last five years, with the work each was named on. */
const PERMITS = "https://data.cityofchicago.org/resource/ydr8-5enu.json";
export const CONTRACTOR_FILE = "contractor_index.json";
const PAGE = 50_000;

type Permit = Record<string, string | undefined>;
type Counts = Record<string, number>;
export interface IndexedContractor {
  id: string; name: string; totalPermits: number; yearsActive: number; firstPermitDate: string; lastPermitDate: string;
  primarySpecialty: string; specializationScore: number; specialtyBreakdown: Counts; secondarySpecialties: string[];
  topNeighborhoods: { name: string; communityArea: number; count: number }[];
  totalReportedValue: number; avgProjectValue: number; recentActivity: number;
  directWorkTypeCounts: Counts; roleCounts: Counts; rawContactTypeCounts: Counts; projectScopeCounts: Counts; strictProjectScopeCounts: Counts;
  /** One pair per permit: its place in `kinds`, then the reported cost (0 when none was given). */
  work: number[];
  recentProjects: { address: string; date: string; specialty: string; kind: number; types: string; description: string; reportedValue: number }[];
}
/** What a permit was: roles joined with "+", then scope, property, units, and "strict" when it was only a kitchen or only a bathroom. */
export interface ContractorIndex extends ListFile {
  since: string; totalPermits: number; kinds: string[]; contractors: IndexedContractor[]; specialtyCounts: Counts;
}

const add = (counts: Counts, key: string) => { counts[key] = (counts[key] ?? 0) + 1; };
const day = (date: Date) => date.toISOString().slice(0, 10);
/** Lets the server answer other visitors between batches. */
const breathe = () => new Promise<void>((done) => setImmediate(done));

export const fiveYearsBefore = (now = new Date()): string => day(new Date(Date.UTC(now.getUTCFullYear() - 5, now.getUTCMonth(), now.getUTCDate())));

export async function indexContractors(permits: Permit[], now = new Date()): Promise<ContractorIndex> {
  const kinds = new Map<string, number>();
  const named = new Map<string, { permit: Permit; about: ReturnType<typeof describe>; roles: string[]; rawContactTypes: string[]; kind: number }[]>();
  const describe = (permit: Permit) => ({
    specialty: classifyPermitSpecialty(permit), workTypes: classifyPermitWorkTypes(permit), scope: classifyPermitProjectScope(permit),
    cost: Math.max(0, Number(permit.reported_cost) || 0),
  });
  for (let i = 0; i < permits.length; i++) {
    if (i % 1000 === 0) await breathe();
    const contacts = extractContractorContacts(permits[i]).filter((c) => c.name !== "OWNER");
    if (!contacts.length) continue;
    const about = describe(permits[i]);
    const { scope } = about;
    for (const { name, roles, rawContactTypes } of contacts) {
      const label = [roles.join("+"), scope.primary, scope.propertyContext, scope.residentialUnitRange, scope.strictBathroom || scope.strictKitchen ? "strict" : ""].join("|");
      if (!kinds.has(label)) kinds.set(label, kinds.size);
      if (!named.has(name)) named.set(name, []);
      named.get(name)!.push({ permit: permits[i], about, roles, rawContactTypes, kind: kinds.get(label)! });
    }
  }

  const recent = day(new Date(now.getTime() - 90 * 86_400_000));
  const contractors: IndexedContractor[] = [];
  let done = 0;
  for (const [name, jobs] of Array.from(named)) {
    if (++done % 500 === 0) await breathe();
    if (jobs.length < 3) continue;
    jobs.sort((a, b) => (b.permit.issue_date ?? "").localeCompare(a.permit.issue_date ?? ""));
    const specialties: Counts = {}, areas: Counts = {}, direct: Counts = {}, roles: Counts = {}, types: Counts = {}, scopes: Counts = {}, strict: Counts = {};
    const work: number[] = [];
    for (const { permit, about, roles: jobRoles, rawContactTypes, kind } of jobs) {
      jobRoles.forEach((r) => add(roles, r));
      rawContactTypes.forEach((t) => add(types, t));
      about.specialty.all.forEach((s) => add(specialties, s));
      about.workTypes.filter((t) => jobRoles.some((r) => isRoleRelevantToWorkType(r, t))).forEach((t) => add(direct, t));
      add(scopes, about.scope.primary);
      if (about.scope.strictBathroom) add(strict, "bathroom");
      if (about.scope.strictKitchen) add(strict, "kitchen");
      if (Number(permit.community_area)) add(areas, permit.community_area!);
      work.push(kind, about.cost);
    }
    const ranked = Object.entries(specialties).sort((a, b) => b[1] - a[1]);
    const costs = jobs.map((j) => j.about.cost).filter((c) => c > 0).sort((a, b) => a - b);
    const middle = costs.slice(Math.floor(costs.length * 0.05), Math.ceil(costs.length * 0.95));
    const last = jobs[0].permit.issue_date!.slice(0, 10), first = jobs[jobs.length - 1].permit.issue_date!.slice(0, 10);
    contractors.push({
      id: generateContractorSlug(name), name, totalPermits: jobs.length,
      yearsActive: Math.max(0.1, Math.round((Date.parse(last) - Date.parse(first)) / (365.25 * 86_400_000) * 10) / 10),
      firstPermitDate: first, lastPermitDate: last,
      primarySpecialty: ranked[0][0], specializationScore: Math.round((ranked[0][1] / jobs.length) * 100), specialtyBreakdown: specialties,
      secondarySpecialties: ranked.slice(1).filter(([, n]) => n >= 10).map(([s]) => s),
      topNeighborhoods: Object.entries(areas).sort((a, b) => b[1] - a[1]).slice(0, 3)
        .map(([area, count]) => ({ name: COMMUNITY_AREA_NAMES[String(Number(area))] ?? `Area ${area}`, communityArea: Number(area), count })),
      totalReportedValue: Math.round(costs.reduce((sum, c) => sum + c, 0)),
      avgProjectValue: middle.length ? Math.round(middle.reduce((sum, c) => sum + c, 0) / middle.length) : 0,
      recentActivity: jobs.filter((j) => j.permit.issue_date! >= recent).length,
      directWorkTypeCounts: direct, roleCounts: roles, rawContactTypeCounts: types, projectScopeCounts: scopes, strictProjectScopeCounts: strict, work,
      recentProjects: jobs.slice(0, 20).map(({ permit: p, about: { specialty, cost }, rawContactTypes, kind }) => ({
        address: [p.street_number, p.street_direction, p.street_name].filter(Boolean).join(" "), date: p.issue_date!.slice(0, 10),
        specialty: specialty.primary, kind, types: rawContactTypes.join("|"), description: (p.work_description ?? "").slice(0, 100), reportedValue: cost,
      })),
    });
  }
  contractors.sort((a, b) => b.totalPermits - a.totalPermits);
  const specialtyCounts = Object.fromEntries(Object.keys(SPECIALTY_DISPLAY_NAMES).map((s) => [s, contractors.filter((c) => c.specialtyBreakdown[s]).length]));
  return { generatedAt: now.toISOString(), since: fiveYearsBefore(now), totalPermits: permits.length, kinds: Array.from(kinds.keys()), contractors, specialtyCounts };
}

export interface WorkFilter { scope?: string; strict?: boolean; role?: string; property?: string }
/** The permits of each contractor that fit the filter, and their reported costs. */
export function matchingWork(index: Pick<ContractorIndex, "kinds">, filter: WorkFilter): (c: IndexedContractor) => { permits: number; costs: number[] } {
  const fits = index.kinds.map((label) => {
    const [roles, scope, property, units, strict] = label.split("|");
    return (!filter.role || roles.split("+").includes(filter.role)) && (!filter.scope || scope === filter.scope) && (!filter.strict || strict === "strict")
      && (!filter.property
        || (filter.property === "one-unit-residential" ? units === "one-unit"
          : filter.property === "residential-1-4" ? units === "one-unit" || units === "two-four-units"
            : property === filter.property));
  });
  return ({ work }) => {
    const costs: number[] = [];
    let permits = 0;
    for (let i = 0; i < work.length; i += 2) if (fits[work[i]]) { permits++; if (work[i + 1] > 0) costs.push(work[i + 1]); }
    return { permits, costs: costs.sort((a, b) => a - b) };
  };
}

/** A contractor's latest permits with their short codes written out. */
export const recentWork = (index: Pick<ContractorIndex, "kinds">, contractor: IndexedContractor) =>
  contractor.recentProjects.map(({ kind, types, ...project }) => {
    const [roles, projectScope, propertyContext, residentialUnitRange, strict] = index.kinds[kind].split("|");
    return { ...project, projectScope, contractorRoles: roles.split("+"), rawContactTypes: types.split("|"), propertyContext, residentialUnitRange, strictScope: strict === "strict" };
  });

async function ask(params: Record<string, string>): Promise<any[]> {
  const res = await fetch(`${PERMITS}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(180_000) });
  if (!res.ok) throw new Error(`City permits HTTP ${res.status}`);
  return res.json();
}

export const CONTRACTOR_INDEX: KeptList = {
  key: "contractors-v4", files: [CONTRACTOR_FILE, PEOPLE_FILE], days: 14,
  build: async () => {
    const now = new Date();
    const contacts = Array.from({ length: 15 }, (_, i) => [`contact_${i + 1}_type`, `contact_${i + 1}_name`]).flat();
    const $select = ["permit_type", "work_type", "work_description", "issue_date", "reported_cost", "street_number", "street_direction", "street_name", "community_area", ...contacts].join(",");
    const $where = `issue_date >= '${fiveYearsBefore(now)}'`;
    const expected = Number((await ask({ $select: "count(1) as n", $where }))[0].n);
    const pages = Array.from({ length: Math.ceil(expected / PAGE) }, (_, i) => i * PAGE);
    const permits = (await Promise.all(pages.map((offset) => ask({ $select, $where, $order: ":id", $limit: String(PAGE), $offset: String(offset) })))).flat();
    if (permits.length < 100_000 || permits.length < expected) throw new Error(`City permits: ${permits.length} of ${expected} arrived`);
    const index = await indexContractors(permits, now);
    if (index.contractors.length < 1_000) throw new Error(`only ${index.contractors.length} contractors`);
    const people = rankPermitPeople(permits, index.generatedAt);
    if (people.architects.length < 500 || people.contractors.length < 1_500 || people.expediters.length < 100) {
      throw new Error(`only ${people.architects.length} architects, ${people.contractors.length} general contractors, ${people.expediters.length} expediters`);
    }
    return { [CONTRACTOR_FILE]: index, [PEOPLE_FILE]: people };
  },
};
