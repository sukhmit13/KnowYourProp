/** One building outline on the lot, in feet. Height is the highest point above the ground, chimneys included. */
export interface MappedBuilding { width: number; depth: number; footprint: number; height: number | null }

export type Side = "North" | "South" | "East" | "West";

/**
 * What stands where on the lot, measured from the City's lot lines and the County's building outlines.
 * "irregular" and "no-lot" mean the lot cannot be measured this way, not that the source was down.
 */
export type LotLayout =
  | { status: "irregular" | "no-lot" }
  | {
      status: "measured";
      lotWidth: number; lotDepth: number;
      /** null when the map shows no building on the lot. */
      building: MappedBuilding | null;
      /** Front lot line to the building, and the back of the building to the rear lot line. */
      front: number | null; behind: number | null;
      /** The narrowest space between the building and each side lot line. */
      sides: { side: Side; feet: number }[];
      /** Separate buildings behind the main one, nearest first. gap is the space between the two. */
      rear: (MappedBuilding & { gap: number })[];
      /** How far an outline runs past the front or rear lot line. The two maps can disagree by at least this much here. */
      past: number;
      /** Which end of the lot that outline crosses. */
      pastEnd: "front" | "rear" | null;
      /** Work permitted after the outlines were made that could have changed them. null when permits did not answer. */
      since: { date: string; what: string }[] | null;
    };
export type MeasuredLot = Extract<LotLayout, { status: "measured" }>;

/** The County drew its outlines from laser scans and photos taken in spring 2022. */
export const MAPPED_YEAR = 2022;
export const BUILDING_MAP = { label: "Cook County building footprints, 2022", url: "https://www.arcgis.com/home/item.html?id=7c4f47a3b32944e58c5f18652880fc05" };

export const isMeasured = (layout: LotLayout | null | undefined): layout is MeasuredLot => layout?.status === "measured";

/** The gap a coach house must leave: 15 feet, or 10 with City approval on a lot under 125 feet deep. */
export const COACH_GAP = 15;

/** Outlines this far past a lot line mean the lines and the buildings do not sit together well. */
const NOTICEABLE = 3;
export const mapsDisagree = (layout: MeasuredLot): string | null => layout.past >= NOTICEABLE
  ? `A building outline runs about ${layout.past} feet past the ${layout.pastEnd} lot line here. The two maps likely do not line up, so front and rear distances are ranges.` : null;

const range = (low: number, high: number) => (low === high ? `${low}` : `${Math.max(0, low)} to ${high}`);
/** Moving the buildings back inside the lot lengthens the space at one end and shortens it at the other. */
function ends(layout: MeasuredLot): { front: [number, number]; behind: [number, number] } | null {
  if (layout.front == null || layout.behind == null) return null;
  const { front: f, behind: b } = layout, off = layout.past >= NOTICEABLE ? layout.past : 0;
  return layout.pastEnd === "front" ? { front: [f, f + off], behind: [b - off, b] } : { front: [f - off, f], behind: [b, b + off] };
}
export const frontFeet = (layout: MeasuredLot) => { const e = ends(layout); return e && range(...e.front); };
export const behindFeet = (layout: MeasuredLot) => { const e = ends(layout); return e && range(...e.behind); };

/** The measured part of the coach house answer, in one or two sentences. */
export function spaceBehind(layout: LotLayout | null | undefined): string {
  if (!isMeasured(layout)) return "The space behind the building could not be measured.";
  const changed = layout.since?.length ? " A later permit may have changed this." : "";
  const at = ends(layout);
  if (!at) return `The County's ${MAPPED_YEAR} map shows no building on this lot.${changed}`;
  const [low, high] = at.behind;
  const left = high <= COACH_GAP ? `, no more than the ${COACH_GAP}-foot gap` : `, so about ${range(Math.max(0, low - COACH_GAP), high - COACH_GAP)} feet after a ${COACH_GAP}-foot gap`;
  const rear = !layout.rear.length ? "" : layout.rear.length === 1 ? " Another building already stands there." : ` ${layout.rear.length} other buildings already stand there.`;
  return `About ${range(low, high)} feet from the back of the building to the rear lot line in ${MAPPED_YEAR}${left}.${rear}${changed}`;
}

/** The same facts for the Insight Report. */
export function layoutLines(layout: LotLayout | null | undefined): string[] {
  if (!isMeasured(layout)) return [];
  const b = layout.building;
  return [
    `\nLOT AND BUILDING MEASURED FROM MAPS (City lot lines; ${BUILDING_MAP.label}; about, not a survey):`,
    `  Lot: ${layout.lotWidth} ft wide, ${layout.lotDepth} ft deep`,
    ...(b ? [
      `  Main building outline: ${b.width} ft wide, ${b.depth} ft deep, ${b.footprint.toLocaleString("en-US")} sq ft of ground covered. This is the outside outline, not floor area.`,
      `  Front setback: ${frontFeet(layout)} ft. Side setbacks: ${layout.sides.map((x) => `${x.side.toLowerCase()} ${x.feet} ft`).join(", ")}.`,
      `  ${spaceBehind(layout)}`,
      ...layout.rear.map((r) => `  Separate rear building: ${r.width} by ${r.depth} ft${r.height ? `, highest point ${r.height} ft` : ""}. The map does not say what it is.`),
    ] : [`  No building on the ${MAPPED_YEAR} map.`]),
    ...(mapsDisagree(layout) ? [`  ${mapsDisagree(layout)}`] : []),
    ...(layout.since == null ? [`  Permits after ${MAPPED_YEAR} could not be checked.`] : layout.since.map((p) => `  Permitted since the map was made: ${p.what}, ${p.date}`)),
  ];
}
