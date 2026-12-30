import { inWords, workDone } from "./buildingRecords";
import { MAPPED_YEAR, type MeasuredLot, type Side } from "./lotLayout";

/**
 * A survey or site plan filed with the City for a rezoning. Its printed numbers are the default for this lot, because they
 * were measured on the ground or drawn by an architect. Measuring from the aerial maps is what the site falls back to.
 */
export interface FiledBuilding { place: "main" | "rear"; status: "existing" | "proposed"; stories: string | null; width: number | null; depth: number | null }
export interface FiledPlan {
  kind: "survey" | "site plan";
  record: string; url: string;
  /** The file, and the page in it. */
  file: string; page: number;
  /** When the City received the filing, and the date printed on the drawing. */
  filed: string | null; dated: string | null;
  lotWidth: number | null; lotDepth: number | null; lotArea: number | null;
  /** Front lot line to the main building, and the main building to each side lot line. */
  front: number | null; behind: number | null; sides: { side: Side; feet: number }[];
  buildings: FiledBuilding[];
}
/** A drawing of this lot in the City's own file, for the reader to open, whether or not its numbers could be read. */
export type FiledDrawing = Pick<FiledPlan, "kind" | "record" | "file" | "page" | "filed" | "dated"> & { surveyor?: Surveyor };
/** Who made a survey, as it is printed on the drawing. Never the owner or whoever ordered it. */
export interface Surveyor { person: string | null; company: string | null; license: string | null }
/** plans is empty when nothing was filed, or nothing in the filing could be read the same way twice. */
export interface FiledPlans {
  /** False when the filings or the reader did not answer, so nothing can be said about them. */
  checked: boolean;
  filings: { record: string; url: string; filed: string | null }[];
  plans: FiledPlan[];
  drawings: FiledDrawing[];
}

/** 20.86', 20'-10 1/2", 128.75 FT, 2,966 SQ. FT. Anything else is not a length. */
export function printedFeet(text: string | null | undefined): number | null {
  const t = String(text ?? "").replace(/[’‘′]/g, "'").replace(/[”“″]|''/g, '"').replace(/,(?=\d{3}\b)/g, "").replace(/[±+/-]*$/, "").trim();
  const split = /^(\d+)\s*'\s*-?\s*(\d{1,2})(?:\s*-?\s*(\d)\s*\/\s*(\d{1,2}))?\s*"?$/.exec(t);
  if (split) {
    const inches = Number(split[2]) + (split[3] ? Number(split[3]) / Number(split[4]) : 0);
    return inches < 12 ? round(Number(split[1]) + inches / 12) : null;
  }
  const inches = /^(\d{1,2})\s*"$/.exec(t);
  if (inches) return round(Number(inches[1]) / 12);
  const plain = /^(\d+(?:\.\d+)?)\s*(?:'|f(?:ee|oo)?t\.?|s(?:q|quare)?\.?\s*f(?:ee|oo)?t?\.?)?$/i.exec(t);
  return plain ? round(Number(plain[1])) : null;
}
const round = (n: number) => Math.round(n * 100) / 100;

/** What the table shows once the filed numbers have passed. Anything the plan does not print stays as measured from the maps. */
export interface FiledMeasures {
  kind: FiledPlan["kind"]; url: string; file: string; record: string; page: number; year: string;
  lotWidth?: number; lotDepth?: number;
  building?: { width: number; depth: number }; front?: number; behind?: number; sides?: { side: Side; feet: number }[];
  rear?: { width: number; depth: number };
  /** Set when the drawing showed these as plans and the City has since marked the work complete. */
  built?: true;
}
const LOT_FEET = 1.5, LOT_SHARE = 0.03;
/** Surveys measure the wall. The County's outline takes in the roof edge and porches, so the two are rarely the same foot. */
const WALL_FEET = 5;
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(LOT_FEET, b * LOT_SHARE);

/**
 * Whether a filed plan is about the lot and the buildings standing there now. The lot has to match the City's map or the
 * County's recorded size. A building has to match the County's outline, which shows it was still there after the survey.
 */
export function settlePlan(plan: FiledPlan, layout: MeasuredLot, permits: any[] | null | undefined, violations: any[] | null | undefined): { use: FiledMeasures | null; note: string | null } {
  const year = (plan.dated ?? plan.filed ?? "").slice(0, 4), name = `${plan.kind} filed with the City${plan.filed ? ` in ${plan.filed.slice(0, 4)}` : ""}`;
  const { lotWidth: w, lotDepth: d } = plan;
  const sized = w != null && d != null && near(w, layout.lotWidth) && (near(d, layout.lotDepth) || (!!layout.countySqft && Math.abs(w * d / layout.countySqft - 1) <= LOT_SHARE));
  if (!sized) return { use: null, note: `A ${name} covers this address, but its lot size doesn't match this lot, so the sizes here are measured from the maps.` };
  const use: FiledMeasures = { kind: plan.kind, url: plan.url, file: plan.file, record: plan.record, page: plan.page, year, lotWidth: w!, lotDepth: d! };
  const fits = (b: FiledBuilding | undefined, map: { width: number; depth: number } | null | undefined): b is FiledBuilding & { width: number; depth: number } =>
    !!b && !!map && b.width != null && b.depth != null && Math.abs(b.width - map.width) <= WALL_FEET && Math.abs(b.depth - map.depth) <= WALL_FEET;
  const planned = plan.buildings.filter(b => b.status === "proposed"), standing = plan.buildings.filter(b => b.status === "existing");
  const on = (list: FiledBuilding[], place: FiledBuilding["place"]) => list.find(b => b.place === place);
  const take = (list: FiledBuilding[], anyway = false) => {
    const main = on(list, "main"), rear = on(list, "rear");
    if (fits(main, layout.building) || (anyway && main?.width != null && main.depth != null)) {
      use.building = { width: main!.width!, depth: main!.depth! };
      if (plan.front != null) use.front = plan.front;
      const left = plan.behind ?? (plan.front != null ? round(d! - plan.front - main!.depth!) : null);
      if (left != null && left >= 0) use.behind = left;
      if (plan.sides.length) use.sides = plan.sides;
    }
    if (layout.rear.length === 1 && fits(rear, layout.rear[0])) use.rear = { width: rear.width, depth: rear.depth };
    return !!use.building;
  };
  if (!planned.length) {
    if (take(standing) || !on(standing, "main")) return { use, note: null };
    if (!layout.building) return { use, note: `The ${name} shows a building that is not on the County's ${MAPPED_YEAR} map, so it has likely been torn down.` };
    return { use, note: `The building on the ${name} doesn't match the County's newer outline, so the building is measured from the maps.` };
  }
  // A plan is not a building. Only the City's record of the finished work makes it one.
  const since = (permits ?? []).filter(p => /NEW CONSTRUCTION|RENOVATION/i.test(p.permitType ?? "") && String(p.issueDate ?? "") >= (plan.filed ?? plan.dated ?? "9"))
    .sort((a, b) => String(b.issueDate).localeCompare(String(a.issueDate)));
  const built = since.find(p => workDone(p, permits, violations).stage === "finished");
  if (built && layout.building && take(planned, String(built.issueDate) >= "2020")) return { use: { ...use, built: true }, note: null };
  const what = on(planned, "main") ?? planned[0], size = [what.width != null && what.depth != null && `${what.width} × ${what.depth} ft`, what.stories && `${what.stories}-story`].filter(Boolean).join(", ");
  if (!built) take(standing);
  const state = permits == null ? "City permits could not be checked, so it isn't known whether it was built."
    : built && !layout.building ? `The City marks later permitted work complete, but the County's ${MAPPED_YEAR} map shows no building yet.`
    : built ? "The City marks later permitted work complete, but the building on the map is a different size."
    : since[0] ? `${inWords(String(since[0].issueDate).slice(0, 10))}: ${workDone(since[0], permits, violations).note ?? "a permit was issued, and construction is not confirmed."}`
    : "No permit to build it has been found since, so this is a plan, not a building.";
  return { use, note: `The ${name} shows a planned ${size ? `${size} ` : ""}${what.place === "rear" ? "rear building" : "building"}. ${state}` };
}

/** The layout with the filed numbers in front. The map's own numbers stay underneath, for the photo and for everything the plan leaves out. */
export function withFiled(layout: MeasuredLot, found: FiledPlans | null | undefined, permits: any[] | null | undefined, violations: any[] | null | undefined): MeasuredLot {
  const settled = (found?.plans ?? []).map(plan => settlePlan(plan, layout, permits, violations));
  // A survey was measured on the ground, so it comes before a site plan. The server lists surveys first.
  const best = settled.find(s => s.use?.building) ?? settled.find(s => s.use), notes = Array.from(new Set(settled.flatMap(s => s.note && (s === best || !best?.use) ? [s.note] : [])));
  const plans = settled.flatMap(s => s.note?.includes("shows a planned") && s !== best ? [s.note] : []);
  return best?.use || notes.length ? { ...layout, filed: best?.use ?? null, filedNotes: [...notes, ...plans] } : layout;
}
