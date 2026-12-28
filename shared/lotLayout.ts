/** One building outline on the lot, in feet. Height is the highest point above the ground, chimneys included. */
export interface MappedBuilding { width: number; depth: number; footprint: number; height: number | null }

export type Side = "North" | "South" | "East" | "West";

export type Point = [number, number];
/** An alley, the lot that touches the rear line, or the street that runs there by name. */
export type Behind = { kind: "alley" } | { kind: "lot" } | { kind: "street"; name: string };
export const behindWords = (rear: Behind) => rear.kind === "street" ? rear.name : rear.kind === "alley" ? "Alley" : "No alley behind";
/**
 * What to draw over the County's aerial photo. Points are feet from the front left corner of the lot
 * as seen with the street at the top: x to the right, y toward the rear.
 */
export interface LotPicture {
  /** The photo's west, south, east and north edges in degrees. */
  box: [number, number, number, number];
  /** Places a photo one unit wide and one unit tall into the drawing. */
  place: [number, number, number, number, number, number];
  /** Left, top, right and bottom of the part worth showing. */
  view: [number, number, number, number];
  lot: Point[];
  buildings: Point[][];
  /** Feet from the front lot line out to the curb. Left out when the City's curb map does not show one in front. */
  curb?: number;
  /** What the rear lot line meets. Left out when the maps do not settle it. */
  rear?: Behind;
  /** Which way north points in the drawing. */
  north: Point;
  /** Year of the newest County photo. */
  year?: number;
}
export const photoSource = (year: number) => ({ label: `Cook County aerial photo, ${year}`, url: `https://gis.cookcountyil.gov/imagery/rest/services/CookOrtho${year}/ImageServer` });

/**
 * What stands where on the lot, measured from the City's lot lines and the County's building outlines.
 * "irregular" and "no-lot" mean the lot cannot be measured this way, not that the source was down.
 */
export type LotLayout =
  | { status: "irregular" | "no-lot" }
  | {
      status: "measured";
      lotWidth: number; lotDepth: number;
      /** Set when the County's lot size showed the City's map draws the lot too short, and lotDepth was corrected to it. */
      corrected?: { mapDepth: number };
      /** Square feet inside the City's lot lines, and the lot size the County records. null when the County has no single size. */
      mapSqft?: number; countySqft?: number | null;
      /** null when the map shows no building on the lot. */
      building: MappedBuilding | null;
      /** Front lot line to the building, and the back of the building to the rear lot line. */
      front: number | null; behind: number | null;
      /** The narrowest space between the building and each side lot line. */
      sides: { side: Side; feet: number }[];
      /** How far the main building's outline runs past a side lot line. */
      over?: number;
      /** Separate buildings behind the main one, nearest first. gap is the space between the two. */
      rear: (MappedBuilding & { gap: number })[];
      /** How far an outline runs past the front or rear lot line. The two maps can disagree by at least this much here. */
      past: number;
      /** Which end of the lot that outline crosses. */
      pastEnd: "front" | "rear" | null;
      /** Work permitted after the outlines were made that could have changed them. null when permits did not answer. */
      since: { date: string; what: string }[] | null;
      /** False when the County's map of the lots around this one did not answer, so what is behind is not known. */
      aroundRead?: boolean;
      /** Left out when the County lists no photo, and in reports saved before photos were added. */
      picture?: LotPicture;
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
/**
 * How far the buildings run past the mapped rear lot line, when that is enough to matter. The front line is never moved to
 * make up for it: against the City's curbs and the photo, front lines sit at the sidewalk, so the doubt is at the rear.
 */
export const rearDoubt = (layout: MeasuredLot): number => layout.pastEnd === "rear" && layout.past >= NOTICEABLE ? layout.past : 0;
export const mapsDisagree = (layout: MeasuredLot): string | null => layout.past < NOTICEABLE ? null
  : `A building outline runs about ${layout.past} feet past the mapped ${layout.pastEnd} lot line, so ${layout.pastEnd === "rear" ? "the rear line is not certain here" : "the front distance is not certain here"}.`;
/**
 * A building past the mapped rear line can mean the map draws the lot too short. When the County's recorded lot size
 * says so by about the same distance, two sources agree and the deeper lot is used. Otherwise nothing changes.
 */
export function withCountySize(found: MeasuredLot, sqft: number | null): MeasuredLot {
  const layout = { ...found, countySqft: sqft }, doubt = rearDoubt(layout);
  if (!doubt || !sqft || layout.behind == null) return layout;
  const depth = Math.round(sqft / layout.lotWidth), more = depth - layout.lotDepth;
  if (Math.abs(more - doubt) > 2) return layout;
  const { picture } = layout, middle = layout.lotDepth / 2;
  return {
    ...layout, lotDepth: depth, behind: layout.behind + more, past: Math.max(0, layout.past - more), pastEnd: layout.past > more ? "rear" : null,
    corrected: { mapDepth: layout.lotDepth },
    picture: picture && { ...picture, lot: picture.lot.map(([x, y]): Point => [x, y > middle ? y + more : y]) },
  };
}
/** How far apart the two lot sizes can be and still agree. On 597 homes in ten parts of the city, 93% were this close. */
const SIZES_AGREE = 0.03;
/** What the County's lot size says about the lot lines drawn here. null when the County has no single size. */
export function countySizeNote(layout: MeasuredLot): string | null {
  const { countySqft: county, mapSqft: map, corrected } = layout, feet = (n: number) => `${n.toLocaleString("en-US")} sq ft`;
  if (!county || !map) return null;
  if (corrected) return `The City's map draws it ${corrected.mapDepth} ft deep, but the County records ${feet(county)} and the buildings fit the deeper lot`;
  if (Math.abs(county / map - 1) <= SIZES_AGREE) return `Matches the County's lot size, ${feet(county)}`;
  return `The County records ${feet(county)}, but the City's lot lines enclose about ${feet(map)}, so a lot line may be off here`;
}
/** The side setbacks in words, or that the maps cannot settle them. */
export const sideFeet = (layout: MeasuredLot) => (layout.over ?? 0) >= NOTICEABLE
  ? "Not clear" : layout.sides.map((x) => `${x.side}\u00a0${x.feet}\u00a0ft`).join(" · ");
export const sideNote = (layout: MeasuredLot) => (layout.over ?? 0) >= NOTICEABLE
  ? `The building's outline runs about ${layout.over} feet past a side lot line, so the maps cannot settle these` : "At the narrowest point";

const range = (low: number, high: number) => (low === high ? `${low}` : `${Math.max(0, low)} to ${high}`);
/** The space behind runs to the mapped rear line, or to where the buildings show the lot may really end. */
function ends(layout: MeasuredLot): { front: [number, number]; behind: [number, number] } | null {
  if (layout.front == null || layout.behind == null) return null;
  const { front: f, behind: b } = layout;
  return { front: [f, f], behind: [b, b + rearDoubt(layout)] };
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
    `  Lot: ${layout.lotWidth} ft wide, ${layout.lotDepth} ft deep${countySizeNote(layout) ? `. ${countySizeNote(layout)}` : ""}`,
    ...(b ? [
      `  Main building outline: ${b.width} ft wide, ${b.depth} ft deep, ${b.footprint.toLocaleString("en-US")} sq ft of ground covered. This is the outside outline, not floor area.`,
      `  Front setback: ${frontFeet(layout)} ft. Side setbacks: ${sideFeet(layout).replace(/\u00a0/g, " ")} (${sideNote(layout)}).`,
      `  ${spaceBehind(layout)}`,
      ...layout.rear.map((r) => `  Separate rear building: ${r.width} by ${r.depth} ft${r.height ? `, highest point ${r.height} ft` : ""}. The map does not say what it is.`),
    ] : [`  No building on the ${MAPPED_YEAR} map.`]),
    ...(layout.picture?.rear ? [`  Behind the rear lot line: ${behindWords(layout.picture.rear)}`] : []),
    ...(mapsDisagree(layout) ? [`  ${mapsDisagree(layout)}`] : []),
    ...(layout.since == null ? [`  Permits after ${MAPPED_YEAR} could not be checked.`] : layout.since.map((p) => `  Permitted since the map was made: ${p.what}, ${p.date}`)),
  ];
}
