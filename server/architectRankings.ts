import fs from "fs";
import path from "path";
import { isSingleHome } from "../shared/projectText";
import { DATA_DIR, onListChange, type ListFile } from "./keptLists";

/**
 * Architects, general contractors and permit expediters named on Chicago building permits over five years.
 *
 * Built from the same download as the contractor index, so it costs no extra calls. Three things about the City's file:
 *  - A permit has 15 places for names and no fixed order. Reading only the first found 44% of architects' permits,
 *    23% of general contractors' and 3% of expediters'.
 *  - The permit system the City moved to around 2024 uses other labels: "GENERAL CONTRACTOR" beside
 *    "CONTRACTOR-GENERAL CONTRACTOR", "EXPEDITER" beside "EXPEDITOR", "REGISTERED DESIGN PROFESSIONAL" for
 *    architects and engineers alike.
 *  - That system writes "Pat Q Sample" where the old one wrote "SAMPLE, PAT Q".
 */
export const PEOPLE_FILE = "permit_people.json";

type Permit = Record<string, string | undefined>;
interface Ranked {
  name: string; totalProjects: number; totalValue: number; newConstructionCount: number; renovationCount: number;
  /** New single-family houses: a new-construction permit whose own words describe one home. */
  newHouseCount: number;
  singleFamilyCount: number; multiFamilyCount: number; mixedUseCommercialCount: number; industrialCount: number; lastPermitDate: string | null;
}
export interface ArchitectEntry extends Ranked { hasSelfCert: boolean; selfCertCount: number }
export type ExpeditorEntry = Ranked;
export type GeneralContractorEntry = Ranked;
export interface PermitPeople extends ListFile { architects: ArchitectEntry[]; contractors: GeneralContractorEntry[]; expediters: ExpeditorEntry[] }

const words = (raw: string) => raw.toUpperCase().replace(/['’.]/g, "").replace(/[^A-Z0-9]+/g, " ").trim().split(" ").filter(Boolean);
/** The same person in either order of names, with the middle initial kept apart. */
export const person = (raw: string) => {
  const all = words(raw);
  return { base: all.filter((w) => w.length > 1).sort().join(" "), initial: all.filter((w) => w.length === 1).join("") };
};
const ENDINGS = new Set(["INC", "LLC", "LTD", "CO", "CORP", "CORPORATION", "COMPANY", "INCORPORATED", "PC", "PLLC", "LP", "LLP", "NFP"]);
/** One company however its ending or punctuation was typed. */
const firm = (raw: string) => {
  const all = words(raw);
  while (all.length > 1 && ENDINGS.has(all[all.length - 1])) all.pop();
  return all.join(" ");
};

const ARCHITECT = /^(SELF CERT )?ARCHITECT$/, ENGINEER = /^(STRUCTURAL|PROFESSIONAL) ENGINEER$/, DESIGN = "REGISTERED DESIGN PROFESSIONAL";
const GENERAL = /^(CONTRACTOR-)?GENERAL CONTRACTOR$/, EXPEDITER = /^EXPEDIT[EO]R$/;

type Tally = Ranked & { selfCertCount: number; spellings: Map<string, number> };

export function rankPermitPeople(permits: Permit[], generatedAt: string): PermitPeople {
  const named = permits.map((permit) => {
    const people: Array<{ type: string; name: string }> = [];
    for (let i = 1; i <= 15; i++) {
      const type = (permit[`contact_${i}_type`] ?? "").toUpperCase().trim(), name = (permit[`contact_${i}_name`] ?? "").replace(/\s+/g, " ").trim();
      if (type && name && name.toUpperCase() !== "OWNER") people.push({ type, name });
    }
    return people;
  });

  // Two middle initials under one first and last name are two people, so those names stay apart.
  const initials = new Map<string, Set<string>>(), architects = new Set<string>(), engineers = new Set<string>();
  for (const people of named) for (const { type, name } of people) {
    if (!ARCHITECT.test(type) && !ENGINEER.test(type) && type !== DESIGN) continue;
    const { base, initial } = person(name);
    if (!initials.has(base)) initials.set(base, new Set());
    if (initial) initials.get(base)!.add(initial);
  }
  const who = (name: string) => { const { base, initial } = person(name); return initials.get(base)!.size > 1 ? `${base}|${initial}` : base; };
  for (const people of named) for (const { type, name } of people) {
    if (ARCHITECT.test(type)) architects.add(who(name));
    if (ENGINEER.test(type)) engineers.add(who(name));
  }

  const lists = { architects: new Map<string, Tally>(), contractors: new Map<string, Tally>(), expediters: new Map<string, Tally>() };
  permits.forEach((permit, at) => {
    // One permit counts once for a name, however many places it fills.
    const seen = new Map<string, { list: Map<string, Tally>; key: string; name: string; self: boolean }>();
    for (const { type, name } of named[at]) {
      let list: Map<string, Tally>, key: string;
      if (GENERAL.test(type)) { list = lists.contractors; key = firm(name); }
      else if (EXPEDITER.test(type)) { list = lists.expediters; key = firm(name); }
      else if (ARCHITECT.test(type)) { list = lists.architects; key = who(name); }
      // The label covers engineers too: counted only for someone the City elsewhere calls an architect and never an engineer.
      else if (type === DESIGN && architects.has(who(name)) && !engineers.has(who(name))) { list = lists.architects; key = who(name); }
      else continue;
      if (!key) continue;
      const id = `${list === lists.contractors ? "c" : list === lists.expediters ? "e" : "a"}|${key}`;
      const self = type.startsWith("SELF"), before = seen.get(id);
      if (before) before.self ||= self; else seen.set(id, { list, key, name, self });
    }
    if (!seen.size) return;
    const text = (permit.work_description ?? "").toUpperCase(), isNew = permit.permit_type === "PERMIT - NEW CONSTRUCTION";
    const cost = Math.max(0, Number(permit.reported_cost) || 0), date = permit.issue_date?.slice(0, 10) ?? null;
    seen.forEach(({ list, key, name, self }) => {
      const one: Tally = list.get(key) ?? {
        name, totalProjects: 0, totalValue: 0, newConstructionCount: 0, renovationCount: 0, newHouseCount: 0, singleFamilyCount: 0,
        multiFamilyCount: 0, mixedUseCommercialCount: 0, industrialCount: 0, lastPermitDate: null, selfCertCount: 0, spellings: new Map(),
      };
      one.totalProjects++;
      one.totalValue += cost;
      if (isNew) { one.newConstructionCount++; if (isSingleHome(text)) one.newHouseCount++; }
      if (permit.permit_type === "PERMIT - RENOVATION/ALTERATION") one.renovationCount++;
      if (/SINGLE FAMILY| SFR|S\.F\.R/.test(text)) one.singleFamilyCount++;
      if (/APARTMENT|MULTI-?FAMILY| D\.U\.|DWELLING UNIT/.test(text)) one.multiFamilyCount++;
      if (/COMMERCIAL|MIXED[ -]USE|RETAIL|OFFICE/.test(text)) one.mixedUseCommercialCount++;
      if (/INDUSTRIAL|WAREHOUSE|MANUFACTURING/.test(text)) one.industrialCount++;
      if (self) one.selfCertCount++;
      if (date && (!one.lastPermitDate || date > one.lastPermitDate)) one.lastPermitDate = date;
      one.spellings.set(name, (one.spellings.get(name) ?? 0) + 1);
      list.set(key, one);
    });
  });

  const listed = (list: Map<string, Tally>, fewest: number) => Array.from(list.values()).filter((one) => one.totalProjects >= fewest)
    .map(({ spellings, ...one }) => ({ ...one, name: Array.from(spellings).sort((a, b) => b[1] - a[1])[0][0] }))
    .sort((a, b) => b.totalProjects - a.totalProjects || a.name.localeCompare(b.name));
  const plain = ({ selfCertCount, ...one }: Omit<Tally, "spellings">): Ranked => one;
  return {
    generatedAt,
    architects: listed(lists.architects, 3).map((one) => ({ ...one, hasSelfCert: one.selfCertCount > 0 })),
    contractors: listed(lists.contractors, 3).map(plain),
    expediters: listed(lists.expediters, 2).map(plain),
  };
}

let kept: PermitPeople | null = null;
onListChange(PEOPLE_FILE, () => { kept = null; });
function people(): PermitPeople {
  try { return kept ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, PEOPLE_FILE), "utf8")); }
  catch { throw new Error("The list of names on City permits has not been collected yet"); }
}

export const getArchitectRankings = async (): Promise<ArchitectEntry[]> => people().architects;
export const getExpeditorRankings = async (): Promise<ExpeditorEntry[]> => people().expediters;
export const getGeneralContractorRankings = async (): Promise<GeneralContractorEntry[]> => people().contractors;

/** Who is on the lists, for links to them. Empty before the first collection. */
export function cachedProfessionalDirectory() {
  const names = (list: Array<{ name: string }>) => list.map((one) => one.name);
  try { const { architects, contractors, expediters } = people(); return { contractors: names(contractors), design: names(architects), expediters: names(expediters) }; }
  catch { return { contractors: [], design: [], expediters: [] }; }
}
