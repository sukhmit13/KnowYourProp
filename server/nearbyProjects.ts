import { milesBetween } from "./zoningCases/store";
import { MAJOR_RENOVATION, type NewConstructionPermit } from "./chicagoPermits";
import type { DpdApplication, DpdCoverage } from "./dpdApplications";
import type { ZbaActivitySnapshot } from "./zbaApprovals";
import type { ZoningCase } from "./zoningCases/sources";
import { titleCase } from "../shared/professionalRollUp";
import { homesBeforeAfter, homesIn, isSingleHome, kindIn, plannedHomes, statedTotal, storiesIn, type BuildingKind } from "../shared/projectText";
import { parseAddresses, pointInRings, sameAddress, type RecordAddress } from "../shared/recordAddress";
import type { NearbyProject, NearbyProjects, PermitState, ProjectRecord, ProjectStage, SourceState } from "../shared/nearbyProjects";
import { mainStreetAt } from "./mainStreets";

interface Item {
  record: ProjectRecord; address: string; lat: number; lon: number; at: RecordAddress[];
  /** The day it began, for telling a plan from a permit that came before it. */
  began: string; permit?: NewConstructionPermit; stage?: ProjectStage; closed?: boolean;
  kind: BuildingKind | null; units: number | null; ambiguous: boolean; stories: number | null; single: boolean;
  /** Homes in a building the filing keeps, and homes of a large plan that already have permits. */
  standing?: number | null; permitted?: number;
  /** The City's drawn outline of the lots a rezoning covers. */
  shape?: number[][][] | null;
  homes?: NearbyProject["homes"]; zoning?: string | null; applicant?: string | null; sponsored?: boolean;
}
const clip = (text: string | null | undefined, max: number) => {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  return !t ? null : t.length <= max ? t : `${t.slice(0, max).replace(/\s+\S*$/, "")}…`;
};
/** A planned development can cover blocks. Joining by such a range would pull in every building on the way. */
const parts = (address: string) => parseAddresses(address).filter((a) => a.hi - a.lo <= 100);
const reads = (text: string | null | undefined) => {
  const homes = homesIn(text);
  return { kind: kindIn(text), units: homes.units, ambiguous: homes.ambiguous, stories: storiesIn(text), single: isSingleHome(text) };
};
/** A filing for a change describes what stands as well as what is planned, so only the new homes are read as units. */
const readsPlan = (text: string | null | undefined) => { const { units, ambiguous, standing } = plannedHomes(text); return { ...reads(text), units, ambiguous, standing }; };

export function permitStatus(p: Pick<NewConstructionPermit, "state" | "milestone" | "work">): string {
  const m = p.milestone.toUpperCase();
  if (p.state === "canceled") return "Permit canceled";
  if (p.state === "stalled") return "Permit suspended or expired";
  if (p.state === "complete") return /OCCUPANCY ISSUED/.test(m) ? "Finished, occupancy certificate issued" : p.work === "demolition" ? "Demolition finished" : "Finished";
  if (/OCCUPANCY PENDING/.test(m)) return "Occupancy certificate pending";
  if (/FEE DUE/.test(m)) return "Permit approved, fee due";
  if (/INSPECTIONS/.test(m)) return "Permit active, in inspections";
  return p.state === "active" ? "Permit active" : "Permit issued";
}

/** Homes before and after a conversion. The wording is used only when it agrees with the City's own net change, or when the City has not entered one. */
export function homesChanged(p: Pick<NewConstructionPermit, "work" | "homesChange" | "workDescription">): NearbyProject["homes"] {
  if (p.work !== "renovation") return null;
  const said = homesBeforeAfter(p.workDescription), change = p.homesChange;
  if (change == null) return said ? { ...said, change: said.after - said.before } : null;
  if (!change) return null;
  // "Convert multi-dwelling building to single family" with a change of -1 can only be two homes becoming one.
  if (change < 0 && /\b(?:IN)?TO\b[^.;]{0,40}(?:SINGLE[- ]FAMILY|\bS\.?F\.?R\b)/i.test(p.workDescription)) return { before: 1 - change, after: 1, change };
  return said && said.after - said.before === change ? { ...said, change } : { before: null, after: null, change };
}

export function permitItem(p: NewConstructionPermit): Item | null {
  if (p.latitude == null || p.longitude == null) return null;
  const seen = reads(p.workDescription);
  const homes = homesChanged(p), added = homes && homes.change > 0 ? homes.change : null;
  // Read only because its wording mentions a conversion, and it turned out to be neither about homes nor a large job.
  if (p.work === "renovation" && !homes && p.reportedCost < MAJOR_RENOVATION) return null;
  const units = p.work === "new" ? p.units ?? null : p.work === "renovation" ? added : null;
  const kind = units || homes ? (seen.kind === "mixed" || seen.kind === "commercial" ? "mixed" : "residential") : seen.kind;
  return {
    record: {
      source: "Building permit", id: p.permitNumber, date: p.issueDate || null, status: permitStatus(p), url: null, text: clip(p.workDescription, 420),
    },
    address: p.address, lat: p.latitude, lon: p.longitude, at: parts(p.address), began: p.issueDate, permit: p,
    kind, units, ambiguous: units != null && !added && !!p.unitsAmbiguous, stories: p.stories ?? null,
    homes, single: p.work === "new" && (units === 1 || (units === null && seen.single)),
  };
}

export function councilItem(c: ZoningCase, since: string): Item | null {
  if (c.kind !== "rezoning" || c.lat == null || c.lon == null || !c.address || !c.filed || c.filed < since) return null;
  const stage: ProjectStage | null = c.outcome === "passed" ? "approved" : c.outcome === "pending" ? "requested" : null;
  const plan = [c.statement?.proposedUse, c.statement?.reason].filter(Boolean).join(" ");
  const planned = readsPlan(c.statement?.proposedUse), why = readsPlan(c.statement?.reason), said = planned.units != null || planned.standing != null ? planned : why;
  return {
    record: {
      source: "City Council", id: c.record, url: c.url, date: stage === "approved" ? c.decided ?? c.filed : c.filed,
      status: stage === "approved" ? "Zoning change approved" : stage ? "Zoning change requested" : `Zoning change ${c.outcome}`, text: clip(plan, 420),
    },
    address: c.address, lat: c.lat, lon: c.lon, at: parts(c.address), began: c.filed, stage: stage ?? undefined, closed: !stage,
    kind: planned.kind ?? why.kind, units: said.units, ambiguous: said.ambiguous, standing: said.standing, shape: c.shape,
    stories: planned.stories ?? why.stories, single: false,
    zoning: c.toZone ? (c.fromZone && c.fromZone !== c.toZone ? `${c.fromZone} to ${c.toZone}` : c.toZone) : null,
    applicant: c.applicant, sponsored: c.nameStatus === "alderman",
  };
}

function planItem(a: DpdApplication, today: string): Item | null {
  if (a.latitude == null || a.longitude == null) return null;
  const seen = readsPlan(a.proposal), coming = !!a.hearingDate && a.hearingDate.slice(0, 10) >= today;
  return {
    record: { source: "Plan Commission", id: null, date: a.hearingDate?.slice(0, 10) ?? null, url: a.hearingUrl || a.applicationUrl, text: clip(a.proposal, 420),
      status: coming ? "Plan Commission hearing scheduled" : "On a Plan Commission agenda" },
    address: a.address, lat: a.latitude, lon: a.longitude, at: parts(a.address), began: a.hearingDate?.slice(0, 10) ?? "", stage: "hearing",
    ...seen, units: seen.standing != null ? null : seen.units ?? a.units, ambiguous: seen.units != null ? seen.ambiguous : a.unitsAmbiguous, stories: a.stories ?? seen.stories, single: false, applicant: a.applicant,
  };
}

/** Two copies of the Board's work: hearing agendas and decisions with their full wording, and the longer docket with short titles. */
function boardItems(snapshot: ZbaActivitySnapshot | null, docket: ZoningCase[], today: string, approvedSince: string): Item[] {
  const items = new Map<string, Item>();
  const add = (id: string, address: string, lat: number | null | undefined, lon: number | null | undefined, stage: ProjectStage | undefined, status: string, date: string | null, text: string | null, url: string | null, applicant: string | null) => {
    if (lat == null || lon == null || !address) return;
    items.set(id, { record: { source: "Zoning Board", id, date, status, text: clip(text, 420), url }, address, lat, lon, at: parts(address), began: date ?? "", stage, closed: !stage, applicant, ...readsPlan(text), single: false });
  };
  for (const c of docket) {
    if (c.kind !== "zba" || c.outcome !== "granted" || !c.decided || c.decided < approvedSince) continue;
    add(c.record, c.address ?? "", c.lat, c.lon, "approved", "Zoning Board approved", c.decided, c.description ? titleCase(c.description) : null, c.docUrl ?? c.url, c.applicant);
  }
  for (const a of snapshot?.recentApprovals ?? []) {
    const decision = String(a.decision).toLowerCase();
    if (decision === "continued") continue;
    add(a.caseNumber, a.address, a.lat, a.lon, decision === "approved" ? "approved" : undefined, decision === "approved" ? "Zoning Board approved" : `Zoning Board: ${decision}`, a.meetingDate?.slice(0, 10) || null, a.subject, a.sourceUrl ?? null, a.applicant);
  }
  for (const u of snapshot?.upcomingCases ?? []) {
    if (u.hearingDate && u.hearingDate.slice(0, 10) < today) continue;
    add(u.caseNumber, u.address, u.lat, u.lon, "hearing", "Zoning Board hearing scheduled", u.hearingDate?.slice(0, 10) || null, u.subject, u.sourceUrl ?? null, u.applicant);
  }
  return Array.from(items.values());
}

const same = (a: Item, b: Item) => a.at.some((x) => b.at.some((y) => sameAddress(x, y)));

const FEET_PER_DEGREE = 364_000;
/** Square feet inside a drawn outline. */
export const outlineArea = (rings: number[][][]) => Math.abs(rings.reduce((sum, r) => sum + r.reduce((a, [x, y], i) => { const [nx, ny] = r[(i + 1) % r.length]; return a + x * ny - nx * y; }, 0) / 2, 0)) * FEET_PER_DEGREE ** 2 * Math.cos(41.88 * Math.PI / 180);
/** Up to an acre is one project's site. Anything larger can hold several. */
const ONE_SITE = 43_560;
/** A filing made while its own building is going up changes that building: an active permit for about as many homes. */
const amends = (plan: Item, p: Item) => !!plan.units && !!p.units && p.permit?.state === "active" && plan.units >= 5 && Math.abs(plan.units - p.units) <= Math.max(1, p.units * 0.1);
/** Twenty homes do not fit on a lot 40 feet from the next one, so two such permits are one building that changed its number. */
const sameTower = (a: Item, b: Item) => !!a.units && a.units >= 20 && a.units === b.units && milesBetween(a.lat, a.lon, b.lat, b.lon) <= 40 / 5280;
const homesPermitted = (permits: Item[]) => { const best = new Map<string, number>(); for (const p of permits) if (p.units) best.set(p.address, Math.max(best.get(p.address) ?? 0, p.units)); return Array.from(best.values()).reduce((a, b) => a + b, 0); };

/**
 * One group per project, by address and by the outline the City drew. The outline matters because a new building often gets
 * another number than the zoning case: 526 N Western became 536. A plan joins a permit only when the permit came later: an
 * older permit says nothing about a new plan.
 */
export function groupItems(items: Item[]): Item[][] {
  const parent = items.map((_, i) => i);
  const root = (i: number): number => parent[i] === i ? i : (parent[i] = root(parent[i]));
  const join = (a: number, b: number) => { parent[root(a)] = root(b); };
  const streets = new Map<string, number[]>();
  items.forEach((item, i) => new Set(item.at.map((a) => a.name)).forEach((name) => streets.set(name, [...(streets.get(name) ?? []), i])));
  const each = (test: (a: Item, b: Item, ai: number, bi: number) => boolean) => {
    for (const list of Array.from(streets.values())) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [items[list[i]], items[list[j]]];
      if (test(a, b, list[i], list[j]) && same(a, b)) join(list[i], list[j]);
    }
  };
  const built = new Set<number>(), outlined = new Set<number>();
  each((a, b) => !!a.permit && !!b.permit);
  items.forEach((a, i) => { if (a.permit && (a.units ?? 0) >= 20) items.forEach((b, j) => { if (j > i && b.permit && sameTower(a, b)) join(i, j); }); });
  const later = (plan: Item, p: Item) => !!p.permit && p.permit.state !== "canceled" && ((p.permit.work === "new" && p.began >= plan.began) || amends(plan, p));
  const inside = (plan: Item, i: Item) => !!plan.shape && pointInRings([i.lon, i.lat], plan.shape);
  const permitsIn = (plan: Item) => items.flatMap((p, j) => later(plan, p) && inside(plan, p) ? [j] : []);
  /**
   * Homes of a large plan already permitted, when it is going up in parts: permits at several addresses, or a first building
   * far smaller than the plan. A single permit for somewhat fewer homes is the same project after it shrank.
   */
  const inParts = (plan: Item): number => {
    if (plan.permit || !plan.stage || plan.sponsored || !plan.units || !plan.shape || outlineArea(plan.shape) <= ONE_SITE) return 0;
    const hits = permitsIn(plan).map((j) => items[j]).filter((p) => p.units), permitted = homesPermitted(hits);
    return permitted && permitted < plan.units && (new Set(hits.map((p) => p.address)).size > 1 || permitted < plan.units * 0.4) ? permitted : 0;
  };
  const parts = new Map(items.flatMap((plan, i) => { const n = inParts(plan); return n ? [[i, n] as const] : []; }));
  for (const list of Array.from(streets.values())) for (const i of list) for (const j of list) {
    const [plan, permit] = [items[i], items[j]];
    if (plan.permit || !permit.permit || permit.permit.work === "demolition" || (permit.began < plan.began && !amends(plan, permit)) || parts.has(i) || !same(plan, permit)) continue;
    join(i, j); built.add(i);
  }
  items.forEach((plan, i) => {
    if (plan.permit || !plan.stage || plan.sponsored || built.has(i)) return;
    const take = (j: number) => { join(i, j); built.add(i); outlined.add(i); };
    if (!plan.shape) {
      // No outline yet. A later permit for the same large number of homes a few doors away is the same building.
      const j = plan.units != null && plan.units >= 10 ? items.findIndex((p) => later(plan, p) && p.units === plan.units && milesBetween(plan.lat, plan.lon, p.lat, p.lon) <= 0.05) : -1;
      if (j >= 0) take(j);
      return;
    }
    const hits = permitsIn(plan);
    if (!hits.length) return;
    const permitted = parts.get(i);
    if (permitted) { plan.units! -= permitted; plan.permitted = permitted; return; }
    if (outlineArea(plan.shape) <= ONE_SITE) return hits.forEach(take);
    if (plan.units == null) return;
    const first = hits.find((j) => items[j].units);
    if (first != null) take(first);
  });
  each((a, b, i, j) => !a.permit && !b.permit && !built.has(i) && !built.has(j));
  // Two filings for one site under different numbers.
  items.forEach((a, i) => { if (a.shape && !a.permit && !a.sponsored && !built.has(i) && outlineArea(a.shape) <= ONE_SITE) items.forEach((b, j) => { if (j !== i && !b.permit && !b.sponsored && !built.has(j) && !!a.stage === !!b.stage && inside(a, b)) join(i, j); }); });
  // A teardown belongs with the plan for the same lot, unless a permit already took it.
  items.forEach((item, i) => {
    if (item.permit?.work !== "demolition" || items.some((o, j) => j !== i && root(j) === root(i) && o.permit?.work !== "demolition")) return;
    const plan = items.findIndex((o, j) => !o.permit && (!built.has(j) || outlined.has(j)) && !!o.stage && (same(o, item) || (!!o.shape && !o.sponsored && outlineArea(o.shape) <= ONE_SITE && inside(o, item))));
    if (plan >= 0) join(i, plan);
  });
  const groups = new Map<number, Item[]>();
  items.forEach((item, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), item]));
  return Array.from(groups.values());
}

const ORDER: Record<PermitState, number> = { active: 0, unknown: 1, stalled: 2, complete: 3, canceled: 4 };
const newest = <T extends { record: ProjectRecord }>(items: T[]) => [...items].sort((a, b) => (b.record.date ?? "").localeCompare(a.record.date ?? ""));
const STAGES: ProjectStage[] = ["approved", "hearing", "requested"];

/** Work on one stage of a building, or a change to its plans. Its wording often names only the few homes it touches. */
const PART = (text: string) => !/FULL BUILDING PERMIT/i.test(text) && /\bREVIS(?:ION|E)\b|\b(?:FOUNDATION|CAISSON|SUPERSTRUCTURE|EXCAVATION|SHORING)S?\b[^.]{0,30}\b(?:ONLY|PERMIT)\b/i.test(text);
/** The permits that say how many homes each building has: the full permit, unless a later revision states a new total. */
function buildings(live: Item[]): Item[] {
  const words = (i: Item) => i.permit?.workDescription ?? "", stated = live.filter((i) => i.units != null), full = stated.filter((i) => !PART(words(i)));
  const byAddress = new Map<string, Item[]>();
  for (const i of full.length ? full : stated) byAddress.set(i.address, [...(byAddress.get(i.address) ?? []), i]);
  return Array.from(byAddress.values()).map((same) => {
    const open = Math.min(...same.map((i) => ORDER[i.permit!.state])), best = same.filter((i) => ORDER[i.permit!.state] === open).sort((a, b) => b.units! - a.units!)[0];
    // `live` is newest first.
    const revised = live.find((i) => i.address === best.address && PART(words(i)) && i.began > best.began && statedTotal(words(i)) != null);
    return revised ? { ...best, units: statedTotal(words(revised)), ambiguous: false } : best;
  }).filter((b, i, all) => !all.slice(0, i).some((a) => sameTower(a, b)));
}

export function toProject(group: Item[], lat: number, lon: number): NearbyProject | null {
  const permits = newest(group.filter((i) => i.permit && i.permit.work !== "demolition"));
  const live = permits.filter((i) => i.permit!.state !== "canceled");
  const plans = newest(group.filter((i) => !i.permit));
  const teardown = newest(group.filter((i) => i.permit?.work === "demolition"));
  // Revisions close while the main permit runs, so the furthest-open permit speaks for the building. A revision alone does not finish it either.
  const lead = [...live].sort((a, b) => ORDER[a.permit!.state] - ORDER[b.permit!.state])[0];
  const open = plans.filter((p) => p.stage).sort((a, b) => STAGES.indexOf(a.stage!) - STAGES.indexOf(b.stage!));
  const face = lead ?? open.find((p) => p.stage !== "approved") ?? open[0] ?? plans[0] ?? teardown[0];
  if (!face || (permits.length && !live.length && !open.length)) return null;
  const from = live.length ? live : plans;
  // Neighboring buildings under one approval each count once; repeat permits for one building do not add up.
  const counted = live.length ? buildings(live) : plans.filter((i) => i.units != null).sort((a, b) => b.units! - a.units!).slice(0, 1);
  const work = lead ? (live.some((i) => i.permit!.work === "new") ? "new" : "renovation") : teardown.length && !plans.length ? "demolition" : "plan";
  // The newest permit that states a change speaks: a revision can undo an earlier one.
  const homes = work === "renovation" ? live.find((i) => i.homes)?.homes ?? null : null;
  const units = work === "renovation" ? (homes && homes.change > 0 ? homes.change : null) : counted.length ? counted.reduce((sum, i) => sum + i.units!, 0) : null;
  const nameOf = (i: Item) => i.permit || i.address === i.address.toUpperCase() ? titleCase(i.address.replace(/\./g, "").trim()) : i.address, address = nameOf(face);
  const kinds = new Set([...from, ...(live.length ? plans : [])].map((i) => i.kind).filter(Boolean));
  const kind: BuildingKind | null = kinds.has("mixed") || (kinds.has("residential") && kinds.has("commercial")) ? "mixed" : kinds.has("residential") || units ? "residential" : kinds.has("commercial") ? "commercial" : null;
  const all = newest(group);
  const people = live.map((i) => i.permit!);
  const costs = people.map((p) => p.reportedCost).filter((c) => c > 0);
  const stage: ProjectStage = lead ? "permit" : face.stage ?? "requested";
  return {
    id: String(face.record.id ?? face.address), address, alsoAt: Array.from(new Set(all.map(nameOf))).filter((a) => a.toUpperCase() !== address.toUpperCase()),
    distanceMi: Math.round(Math.min(...group.map((i) => milesBetween(lat, lon, i.lat, i.lon))) * 100) / 100,
    mainStreet: mainStreetAt(face.address, face.lat, face.lon),
    work,
    kind, singleHome: work === "new" && (units === 1 || (units === null && live.some((i) => i.single))),
    units, unitsAmbiguous: counted.some((i) => i.ambiguous), stories: Math.max(0, ...from.map((i) => i.stories ?? 0)) || null,
    stage, permitState: (lead ?? (face.permit ? face : undefined))?.permit?.state ?? null, standingHomes: units == null && !live.length ? plans.find((p) => p.standing)?.standing ?? null : null, permittedHomes: live.length ? 0 : plans.find((p) => p.permitted)?.permitted ?? 0,
    turnedDown: !face.permit && !face.stage, sponsored: !face.permit && !!face.sponsored,
    status: face.record.status, date: face.record.date,
    homes,
    firstPermit: live.map((i) => i.began).filter(Boolean).sort()[0] ?? null, teardown: teardown[0]?.record.date ?? null,
    zoning: plans.find((p) => p.zoning)?.zoning ?? null, applicant: plans.find((p) => p.applicant)?.applicant?.replace(/^[\s.,:;_-]+/, "") || null,
    cost: costs.length ? Math.max(...costs) : null,
    contractor: people.find((p) => p.contractorName)?.contractorName ?? null, architect: people.find((p) => p.architectName)?.architectName ?? null,
    records: all.map((i, n) => n < 6 ? i.record : { ...i.record, text: null }),
  };
}

const yearsAgo = (n: number, now: Date) => { const d = new Date(now); d.setFullYear(d.getFullYear() - n); return d.toISOString().slice(0, 10); };

export interface ProjectSources {
  permits: NewConstructionPermit[] | null; cases: ZoningCase[] | null; board: ZbaActivitySnapshot | null;
  plan: { applications: DpdApplication[]; coverage: DpdCoverage } | null; councilCheckedAt: string | null;
}
export function buildNearbyProjects(lat: number, lon: number, radiusMi: number, s: ProjectSources, now = new Date()): NearbyProjects {
  const today = now.toISOString().slice(0, 10);
  const nearby = (la: number | null, lo: number | null) => la != null && lo != null && milesBetween(lat, lon, la, lo) <= radiusMi;
  const near = (i: Item | null): i is Item => !!i && milesBetween(lat, lon, i.lat, i.lon) <= radiusMi;
  const items = [
    ...(s.permits ?? []).filter((p) => nearby(p.latitude, p.longitude)).map(permitItem),
    // Two years covers the time a Type 1 rezoning has to pull a permit. Older requests that were never voted on are not news.
    ...(s.cases ?? []).map((c) => councilItem(c, yearsAgo(2, now))),
    ...(s.plan?.applications ?? []).map((a) => planItem(a, today)),
    // A Board approval lasts a year.
    ...boardItems(s.board, s.cases ?? [], today, yearsAgo(1, now)),
  ].filter(near);
  const boardUnplaced = [...(s.board?.recentApprovals ?? []), ...(s.board?.upcomingCases ?? [])].some((c) => c.lat == null || c.lon == null);
  const plan = s.plan?.coverage;
  return {
    radiusMi, checkedAt: now.toISOString(), councilCheckedAt: s.councilCheckedAt,
    projects: groupItems(items).map((g) => toProject(g, lat, lon)).filter((p): p is NearbyProject => !!p).sort((a, b) => a.distanceMi - b.distanceMi),
    sources: {
      permits: s.permits ? "ok" : "failed",
      council: s.cases ? "ok" : "failed",
      plan: !plan || !plan.successfulPageCount ? "failed" : plan.successfulPageCount < plan.pageCount || plan.geocodedCount < s.plan!.applications.length ? "partial" : "ok",
      board: !s.board || s.board.coverage.status === "unavailable" ? (s.cases ? "partial" : "failed") : s.board.coverage.status === "partial" || boardUnplaced ? "partial" : "ok",
    },
  };
}

export async function getNearbyProjects(lat: number, lon: number, radiusMi = 1): Promise<NearbyProjects> {
  const failed = (name: string) => (e: Error) => { console.error(`[nearby-projects] ${name}:`, e.message); return null; };
  const [permits, cases, board, plan, checked] = await Promise.all([
    import("./chicagoPermits").then((m) => m.getConstructionPermits()).catch(failed("permits")),
    import("./zoningCases/store").then((m) => m.casesNear(lat, lon, radiusMi, new Date().getFullYear() - 2)).catch(failed("zoning cases")),
    import("./zbaApprovals").then((m) => m.getAllZbaActivitySnapshot()).catch(failed("Zoning Board")),
    import("./dpdApplications").then((m) => m.getDpdApplications()).catch(failed("Plan Commission")),
    import("./sharedCache").then((m) => m.getShared("zoning-filings", "checked", 60)),
  ]);
  return buildNearbyProjects(lat, lon, radiusMi, { permits, cases, board, plan, councilCheckedAt: checked?.fetchedAt ?? null });
}
