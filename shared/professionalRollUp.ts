import type { ProfessionalEntry, ProfessionalJob, ProfessionalRecord, ProfessionKey } from "./professionalRecord";
import { normalizeProName } from "./normalizeProName";
import { assessorOutcome, type AssessorAppeal } from "./assessorAppeals";
import { permitStatus } from "./buildingRecords";
import type { FiledDrawing } from "./filedPlan";
import type { Closing } from "./titleCompany";
import { permitRole, sentenceCase, type ContactKind } from "./permitContacts";

type Row = Record<string, any>;
type Coverage = ProfessionalRecord["sourceCoverage"];
export interface RollUpInput {
  city?: string;
  /** Records are taken as given: each source has already matched them to the property by parcel, address or map. */
  permitData?: Row | null;
  zoningHistoryData?: { items?: Row[]; coverage?: Row } | null;
  /** Cook County Board of Review. */
  taxAppealData?: Row[] | null;
  /** Cook County Assessor, the stage before it. */
  assessorAppeals?: AssessorAppeal[] | null;
  /** Surveys inside zoning filings at this address. Left out where the site does not look for them. */
  surveys?: { status: "available" | "unavailable" | "pending"; drawings: FiledDrawing[] } | null;
  lienData?: Row | null;
  debtSnapshot?: Row | null;
  /** The parcel's recorded sales, which say who held the deed when a permit was issued. */
  sales?: Array<{ saleDate: string; buyerName: string; closing?: Closing; recordUrl?: string }> | null;
  /** Sources the page is still waiting for. */
  pending?: string[];
  /** Names the state's attorney register has confirmed. */
  verifiedAttorneys?: string[];
  /** Only names whose membership in the relevant Discovery index is known. */
  directory?: Partial<Record<ProfessionKey, string[]>>;
}
const GROUPS: Array<{ key: ProfessionKey; label: string; note?: string }> = [
  { key: "contractors", label: "Contractors" },
  { key: "design", label: "Architects & Engineers" },
  { key: "surveyors", label: "Land Surveyors", note: "from surveys filed with the City" },
  { key: "expediters", label: "Permit Expediters" },
  { key: "zoningAttorneys", label: "Zoning Attorneys", note: "result of each case" },
  { key: "taxAttorneys", label: "Tax Appeal Attorneys", note: "results on this property only" },
  { key: "titleCompanies", label: "Title Companies", note: "from past sales" },
  { key: "lenders", label: "Lenders", note: "parties with a claim, not hired work" },
];
const VIEWS: Partial<Record<ProfessionKey, string>> = {
  contractors: "gc-rankings", design: "architect-rankings", expediters: "expeditor-rankings",
  zoningAttorneys: "attorneys", taxAttorneys: "tax-appeal-attorneys", lenders: "lender-rankings",
};
function dateOf(raw: unknown): Pick<ProfessionalJob, "date" | "datePrecision"> {
  const value = typeof raw === "string" ? raw.trim() : raw instanceof Date ? raw.toISOString() : "";
  if (/^\d{4}$/.test(value)) return { date: value, datePrecision: "year" };
  if (/^\d{4}-\d{2}$/.test(value)) return { date: value, datePrecision: "month" };
  const date = value ? new Date(value) : null;
  return { date: date && Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : "", datePrecision: "day" };
}
export const titleCase = (text: string) => text.toLowerCase().replace(/(?<!['’])\b[a-z]/g, c => c.toUpperCase());
/** "CHICAGO, IL" → "Chicago, IL" */
const placeName = (city?: string) => city?.replace(/^[^,]+/, titleCase);
const newestFirst = (a: { date: string }, b: { date: string }) => b.date.localeCompare(a.date);

const nameWords = (name: unknown) => normalizeProName(String(name ?? "")).split(" ").filter(word => word.length > 1).sort().join(" ");
/** County deeds put the last name first and permits put it last. Every word must match, so an owner's company is not taken for the owner. */
function heldDeed(sales: RollUpInput["sales"], name: string, date: unknown): { since: string } | null {
  const day = String(date ?? "").slice(0, 10), words = nameWords(name);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !words.includes(" ")) return null;
  const last = (sales ?? []).filter(sale => sale.saleDate && sale.saleDate.slice(0, 10) <= day).sort((a, b) => b.saleDate.localeCompare(a.saleDate))[0];
  return last?.buyerName && [last.buyerName, ...last.buyerName.split(/&|;|,|\band\b/i)].some(buyer => nameWords(buyer) === words) ? { since: last.saleDate.slice(0, 4) } : null;
}
/** The City's permit types, in words of our own. Anything else is just a building permit. */
const PERMIT_KINDS: Array<[RegExp, string]> = [
  [/NEW CONSTRUCTION/i, "New construction"], [/RENOVATION|ALTERATION/i, "Renovation or alteration"], [/WRECKING|DEMOLITION/i, "Demolition"],
  [/ELECTRIC/i, "Electrical work"], [/ELEVATOR/i, "Elevator work"], [/SIGN/i, "Sign"], [/SCAFFOLD/i, "Scaffolding"], [/PORCH/i, "Porch work"],
  [/EXPRESS/i, "Express permit"], [/EASY/i, "Easy permit"],
];

/**
 * Everyone who worked on each permit. Permits & Violations and the Professional Record both read this,
 * so a name in one is always in the other.
 */
export function permitPeople(permits: any[], sales?: RollUpInput["sales"]): Array<Array<{ kind: ContactKind; key: string; name: string; role: string; city?: string }>> {
  const all = permits.map(p => {
    // Reports saved before December 2026 kept separate fields and no full contact list.
    const contacts: any[] = p.contacts ?? [...(p.contractors ?? []), p.architectName && { name: p.architectName, type: "ARCHITECT" },
      p.expediterName && { name: p.expediterName, type: "EXPEDITOR" }].filter(Boolean);
    return contacts.flatMap(c => {
      const found = permitRole(c.type), key = normalizeProName(c.name);
      if (!found || !key) return [];
      const own = found.role === "General Contractor" && (p.ownerName && key === normalizeProName(p.ownerName) || heldDeed(sales, c.name, p.issueDate));
      return [{ kind: found.kind, key, name: c.name as string, role: own ? "Owner as General Contractor" : found.role, city: c.city as string | undefined }];
    });
  });
  // An applicant who turns out to be the owner did not work here for hire.
  const applicant = (role: string) => role.startsWith("Permit Applicant");
  const owners = new Set(permits.map(p => normalizeProName(p.ownerName)));
  const worked = new Set(all.flat().filter(person => person.kind === "contractors" && !applicant(person.role)).map(person => person.key));
  return all.map(people => people.filter(person => !(applicant(person.role) && owners.has(person.key) && !worked.has(person.key))));
}

/** The latest contractor in each trade, then everyone else, each part newest first. Owners who did it themselves, and applicants with no trade given, go last. */
function tradesFirst(entries: ProfessionalEntry[]): ProfessionalEntry[] {
  const seen = new Set<string>();
  const rank = new Map(entries.map(e => {
    const trades = e.role.split(" · "), last = /^(Owner|Permit Applicant|Contractor's Lien)/.test(e.role);
    const first = !last && trades.some(trade => !seen.has(trade));
    if (!last) trades.forEach(trade => seen.add(trade));
    return [e, last ? 2 : first ? 0 : 1];
  }));
  return entries.slice().sort((a, b) => rank.get(a)! - rank.get(b)!);
}

/** Runs in the browser as each source answers, and once on the server to add the register check, title status and directory links.
 * Property-scoped facts, never person rankings, inferred wins, or current balances. */
export function rollUp(input: RollUpInput): ProfessionalRecord {
  const maps = new Map<ProfessionKey, Map<string, ProfessionalEntry>>();
  const jobs = new Map<ProfessionalEntry, Map<string, ProfessionalJob>>();
  /** Every trade each person was listed under here, with its latest date. */
  const roles = new Map<ProfessionalEntry, Map<string, string>>();
  const years: number[] = [];
  const permitData = input.permitData, zoning = input.zoningHistoryData;
  const waiting = new Set(input.pending ?? []);
  const status = (key: string, found: "available" | "partial" | "unavailable") => ({ status: waiting.has(key) ? "pending" as const : found });
  const coverage: Coverage = {
    permits: status("permits", !permitData?.permits || permitData.apiError || permitData.parseError ? "unavailable"
      : permitData.missedAddresses?.length || permitData.olderPermitsSummary?.count > 0 && !permitData.olderPermits?.length ? "partial" : "available"),
    // An empty, successfully retrieved list is a valid no-records result.
    // City Council's incomplete-search flag is distinct from the Zoning Board archive's
    // ordinary historical date bounds, which do not indicate retrieval failure.
    zoning: status("zoning", !Array.isArray(zoning?.items) ? "unavailable"
      : zoning.coverage?.cityCouncil?.complete !== false ? "available" : zoning.items.length > 0 ? "partial" : "unavailable"),
    zba: status("zoning", !Array.isArray(zoning?.items) ? "unavailable"
      : zoning.coverage?.zba?.checked !== false ? "available" : zoning.items.some(item => item.type === "zba") ? "partial" : "unavailable"),
    taxAppeals: status("taxAppeals", Array.isArray(input.taxAppealData) ? "available" : "unavailable"),
    assessorAppeals: status("taxAppeals", Array.isArray(input.assessorAppeals) ? "available" : "unavailable"),
    recorder: status("recorder", input.lienData && !input.lienData.searchFailed ? "available" : "unavailable"),
    ...(input.surveys ? { surveys: { status: input.surveys.status } } : {}),
  };
  const add = (group: ProfessionKey, name: unknown, role: string, date: unknown, id: string, job: Omit<ProfessionalJob, "date" | "datePrecision"> | null, extra: Partial<ProfessionalEntry> = {}) => {
    if (typeof name !== "string" || !normalizeProName(name)) return;
    const key = normalizeProName(name), when = dateOf(date);
    if (when.date) years.push(Number(when.date.slice(0, 4)));
    if (!maps.has(group)) maps.set(group, new Map());
    const map = maps.get(group)!;
    let entry = map.get(key);
    if (!entry) {
      entry = { name: name.trim(), key, role, lastSeen: when.date, lastSeenPrecision: when.datePrecision, recordCount: 0, jobs: [], facts: [], ...extra };
      map.set(key, entry); jobs.set(entry, new Map()); roles.set(entry, new Map());
    } else {
      const newer = when.date > entry.lastSeen;
      // A newer record that leaves the firm or city out does not erase the one on file.
      const firm = newer ? extra.firm ?? entry.firm : entry.firm ?? extra.firm, city = newer ? extra.city ?? entry.city : entry.city ?? extra.city;
      if (newer) Object.assign(entry, { name: name.trim(), role, lastSeen: when.date, lastSeenPrecision: when.datePrecision, position: undefined, facts: [], ...extra });
      Object.assign(entry, { firm, city });
    }
    const held = roles.get(entry)!;
    if (when.date >= (held.get(role) ?? "")) held.set(role, when.date);
    const mine = jobs.get(entry)!, before = mine.get(id);
    // A case heard on several days is one matter: keep its latest result.
    if (!before || when.date >= before.date) mine.set(id, { ...when, what: "", ...job });
    entry.recordCount = mine.size;
    return entry;
  };
  const permits = [...(permitData?.permits ?? []), ...(permitData?.olderPermits ?? [])];
  const people = permitPeople(permits, input.sales);
  permits.forEach((p, index) => {
    const id = `permit:${p.permitNumber || p.id || index}`;
    const result = permitStatus(p);
    const job = {
      kind: PERMIT_KINDS.find(([type]) => type.test(String(p.permitType ?? "")))?.[1] ?? "Building permit",
      what: sentenceCase(p.workDescription) || titleCase(String(p.permitType ?? "").replace(/^PERMIT\s*[-–]\s*/i, "")) || "Work not described",
      ref: [p.permitNumber && `Permit ${p.permitNumber}`, p.filedAt && `filed at ${titleCase(p.filedAt)}`,
        p.otherParcel && `lists parcel ${p.otherParcel.pin}, ${titleCase(p.otherParcel.address)}`].filter(Boolean).join(" · ") || undefined,
      // Only a permit that stopped needs a word here: the name on it may not have done the work.
      result: result.tone === "stopped" ? `Permit ${result.label.toLowerCase()}` : undefined,
    };
    for (const person of people[index]) {
      // An owner who ran the job is the one to ask about it, and about the trades they hired.
      const deed = person.role.startsWith("Owner") ? heldDeed(input.sales, person.name, p.issueDate) : null;
      const trades = person.role === "Owner as General Contractor" ? people[index].filter(other => other.key !== person.key && !other.role.startsWith("Permit Applicant")).map(other => `${other.name} (${other.role})`) : [];
      const note = [deed && `On the deed at the time, from a ${deed.since} sale`, trades.length > 0 && `Also on this permit: ${Array.from(new Set(trades)).join(", ")}`].filter(Boolean).join(". ") || undefined;
      add(person.kind, person.name, person.role, p.issueDate, id, note ? { ...job, note } : job, { city: placeName(person.city) });
    }
  });
  const verified = new Set((input.verifiedAttorneys ?? []).map(normalizeProName));
  (zoning?.items ?? []).forEach((item, index) => {
    const zba = item.type === "zba";
    const id = `zoning:${item.ordinanceId ?? item.attachmentUrl ?? index}`;
    const job = {
      kind: zba ? "Zoning Board case" : item.toZone ? "Rezoning" : "Zoning filing",
      what: zba ? item.description || item.title || "Zoning Board case" : item.toZone ? `Rezoning${item.fromZone && item.fromZone !== item.toZone ? ` from ${item.fromZone}` : ""} to ${item.toZone}` : item.title || "Zoning filing",
      ref: item.ordinanceId ? `${zba ? "Case" : "Record"} ${item.ordinanceId}` : undefined,
      result: zba ? item.decision && `${item.decision} by the Zoning Board` : item.status && (item.status === "Passed" ? "Passed by City Council" : item.status),
      url: item.recordUrl ?? item.attachmentUrl,
    };
    if (item.architect) add("design", item.architect.name, "Architect", item.date, id, job, { firm: item.architect.firm });
    if (item.zoningAttorney) add("zoningAttorneys", item.zoningAttorney.name, "Zoning attorney", item.date, id, job,
      { firm: item.zoningAttorney.firm, tag: verified.has(normalizeProName(item.zoningAttorney.name)) ? "ARDC verified" : undefined });
  });
  const taxResults = new Map<string, { board: Map<string, string>; assessor: Map<string, string> }>();
  const addAppeal = (body: "board" | "assessor", name: unknown, role: string, year: string, id: string, result: string, job: Omit<ProfessionalJob, "date" | "datePrecision">, firm?: string) => {
    const entry = add("taxAttorneys", name, role, year, `${body}:${id}`, job, { firm });
    if (!entry) return;
    if (!taxResults.has(entry.key)) taxResults.set(entry.key, { board: new Map(), assessor: new Map() });
    taxResults.get(entry.key)![body].set(id, result);
  };
  for (const a of input.taxAppealData ?? []) {
    const person = [a.attorneyFirstName, a.attorneyLastName].filter(Boolean).join(" "), firm = a.attorneyFirmName;
    const year = String(a.taxYear ?? ""), result = String(a.result ?? "").trim();
    addAppeal("board", person || firm, person ? "Tax appeal attorney" : "Tax appeal firm", year,
      `${year}|${a.appealType ?? ""}|${a.appealReason ?? ""}|${a.appellant ?? ""}`, result.toLowerCase(),
      { kind: "Property tax appeal", what: "Board of Review appeal", ref: a.appealReason || undefined, result: result ? sentenceCase(result.toUpperCase()) : "Result not recorded" }, person ? firm : undefined);
  }
  for (const a of input.assessorAppeals ?? []) {
    const outcome = assessorOutcome(a);
    // Dollar amounts stay in Property Taxes.
    const result = { reduced: "Reduced", increase: "Increased" }[outcome.kind as string] ?? outcome.label;
    // The county lists whoever filed, with no firm. It says "agent", which is usually but not always an attorney.
    addAppeal("assessor", a.filedBy, "Tax appeal representative", String(a.taxYear), a.caseNumber, outcome.kind,
      { kind: "Property tax appeal", what: "Assessor appeal", ref: a.caseNumber ? `Case ${a.caseNumber}` : undefined, result });
  }
  for (const sale of input.sales ?? []) {
    const { company, byNumber, escrow } = sale.closing ?? {};
    if (company) add("titleCompanies", company, "Title company", sale.saleDate, `sale:${sale.saleDate}`, { kind: "Sale closing", what: "Handled a sale of this property",
      ref: escrow && `Escrow number ${escrow}`, url: sale.recordUrl, note: byNumber ? "Recognized by the format of its escrow number. The filing itself does not name the company" : undefined });
  }
  for (const d of input.surveys?.drawings ?? []) {
    const { person, company, license } = d.surveyor ?? {};
    if (d.kind === "survey") add("surveyors", person ?? company, "Land Surveyor", d.dated ?? d.filed, `survey:${d.record}:${d.page}`, { kind: "Survey", what: "Survey in a zoning filing that shows this property",
      ref: `Page ${d.page} of record ${d.record}`, url: `${d.file}#page=${d.page}`, note: license ? `Illinois land surveyor license ${license}, as printed on the survey` : undefined }, { firm: person ? company ?? undefined : undefined });
  }
  const snap = input.debtSnapshot?.schema_version === 4 ? input.debtSnapshot : null;
  // A contractor's lien is a recorded claim of unpaid work here. The claimant is read from the document itself.
  const recorded = new Set((input.lienData?.documents ?? []).map((d: Row) => String(d.documentNumber)));
  for (const lien of snap?.liens ?? []) {
    if (lien.doc_type !== "mechanics_lien" || !recorded.has(String(lien.doc_number))) continue;
    const basis = lien.filing_details?.basis;
    add("contractors", lien.filing_details?.creditor, "Contractor's Lien Claimant", lien.recording_date, `lien:${lien.doc_number}`,
      { kind: "Contractor's lien", what: `Recorded a contractor's lien${basis ? `: ${basis}` : ""}`, ref: `Document ${lien.doc_number}`, result: lien.released_by ? "Release on record" : undefined });
  }
  const active = new Set((snap?.active ?? []).map((m: Row) => m.doc_number));
  const prior = new Set([...(snap?.satisfied ?? []), ...(snap?.cleared_by_sale ?? [])].map((m: Row) => m.doc_number));
  const mortgages = (input.lienData?.documents ?? input.lienData?.mortgages ?? []).filter((m: Row) => m.category === "mortgage" || (!m.category && input.lienData?.mortgages));
  const currentLenders = new Set<string>(), unresolvedLenders = new Set<string>();
  for (let index = 0; index < mortgages.length; index++) {
    const m = mortgages[index];
    const resolved = [...(snap?.active ?? []), ...(snap?.satisfied ?? []), ...(snap?.cleared_by_sale ?? [])].find((s: Row) => s.doc_number === m.documentNumber);
    const indexAmount = Number(m.amount);
    const amount = indexAmount > 0 && Number.isFinite(indexAmount) ? indexAmount : Number(resolved?.original_amount);
    const money = amount > 0 && Number.isFinite(amount) ? `$${Math.round(amount).toLocaleString("en-US")} ${resolved?.is_credit_line ? "maximum indebtedness" : "original recorded principal"}` : "amount unavailable";
    const entry = add("lenders", m.grantee, "Recorded mortgagee", m.recordedDate, `mortgage:${m.documentNumber ?? index}`, null, {
      position: m.isReleased || prior.has(m.documentNumber) ? "Prior" : active.has(m.documentNumber) ? "Current" : undefined,
      facts: [money, m.isReleased ? "release on record" : prior.has(m.documentNumber) ? "historical / cleared in title snapshot" : "no release identified in available records"],
    });
    if (entry && !m.isReleased && active.has(m.documentNumber)) currentLenders.add(entry.key);
    else if (entry && !m.isReleased && !prior.has(m.documentNumber)) unresolvedLenders.add(entry.key);
  }
  const tally = (results: Map<string, string>, body: string, good: string, all: RegExp) => {
    const list = Array.from(results.values());
    // An open or unrecorded case is never counted as a loss.
    return list.length && list.every(r => all.test(r)) ? [`${body}: ${list.filter(r => r === good).length} of ${list.length} ${good === "decrease" ? "decreased" : "reduced"}`] : [];
  };
  const groups = GROUPS.flatMap(g => {
    const newest = Array.from(maps.get(g.key)?.values() ?? []).sort((a, b) => b.lastSeen.localeCompare(a.lastSeen) || a.name.localeCompare(b.name));
    for (const e of newest) {
      const held = Array.from(roles.get(e)!).sort((a, b) => b[1].localeCompare(a[1])).map(([role]) => role);
      const named = held.filter(role => !/^(Permit Applicant|Contractor's Lien)/.test(role) && !(role === "Architect" && held.includes("Self-Certified Architect")));
      if (g.key !== "taxAttorneys") e.role = (named.length ? named : held.slice(0, 1)).join(" · ");
    }
    const entries = g.key === "contractors" ? tradesFirst(newest) : newest;
    for (const e of entries) {
      if (g.key === "lenders") {
        if (currentLenders.has(e.key)) e.position = "Current";
        else if (unresolvedLenders.has(e.key)) e.position = undefined;
      } else e.jobs = Array.from(jobs.get(e)!.values()).sort(newestFirst);
      const results = g.key === "taxAttorneys" ? taxResults.get(e.key) : undefined;
      if (results) {
        // The Board's file calls the person an attorney; that stands even when the Assessor's is newer.
        if (results.board.size) e.role = "Tax appeal attorney";
        e.outcome = [...tally(results.board, "Board of Review", "decrease", /^(decrease|increase|no[ -]?change)$/), ...tally(results.assessor, "Assessor", "reduced", /^(reduced|increase|none)$/)].join(" · ") || undefined;
      }
      const matches = (input.directory?.[g.key] ?? []).filter(n => normalizeProName(n) === e.key);
      // A missing/ambiguous index match is plain text, never an invented directory claim.
      if (matches.length === 1 && (g.key !== "contractors" || e.role.split(" · ").includes("General Contractor"))) {
        e.discoveryUrl = `/discovery?view=${VIEWS[g.key]}&search=${encodeURIComponent(matches[0])}`;
      }
      e.facts = e.facts.slice(0, 2);
    }
    return entries.length ? [{ ...g, entries }] : [];
  });
  const lastSale = (input.sales ?? []).slice().sort((x, y) => String(y.saleDate).localeCompare(String(x.saleDate)))[0];
  return {
    ...(lastSale?.closing && !lastSale.closing.company ? { unnamedClosing: { date: String(lastSale.saleDate).slice(0, 10), escrow: lastSale.closing.escrow } } : {}),
    groups, totalNames: new Set(groups.flatMap(g => g.entries.map(e => e.key))).size,
    groupCount: groups.length, firstYear: years.length ? Math.min(...years) : null,
    lastYear: years.length ? Math.max(...years) : null, sourceCoverage: coverage,
  };
}