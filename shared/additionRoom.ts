import { isMeasured, lotSize, rearDoubt, type LotLayout, type MeasuredLot, type Side } from "./lotLayout";

/**
 * How far a house could grow up, back or to the side. Distances are measured from maps, so every answer is "about".
 * Municipal Code 17-2-0306 (rear), 17-2-0309 (sides), 17-2-0311 (height), 17-13-1003-I and -L (what City staff can approve),
 * 17-15-0403-A (building up over a wall that is too close to a lot line).
 */
export interface SideRule { share: number; least: number; leastShare: number; most: number | null }
/** Only R districts with a side setback for homes. Business districts and planned developments follow other rules. */
export function sideRule(zoning: string | null | undefined): SideRule | null {
  const code = String(zoning ?? "").toUpperCase().replace(/\s/g, "");
  if (code === "RS-1") return { share: 0.3, least: 5, leastShare: 0.1, most: null };
  if (code === "RS-2") return { share: 0.3, least: 4, leastShare: 0.1, most: null };
  if (code === "RS-3") return { share: 0.2, least: 2, leastShare: 0.08, most: null };
  if (/^(RT-(3\.5|4|4A)|RM-(4\.5|5|5\.5))$/.test(code)) return { share: 0.2, least: 2, leastShare: 0.08, most: 5 };
  return null;
}

/** Narrower than this is not worth building. */
const USEFUL = 3;
/** About what one more floor needs, ceiling and structure together. */
const ONE_FLOOR = 9;
const tenth = (n: number) => Math.round(n * 10) / 10;
const whole = (n: number) => Math.max(0, Math.floor(n + 0.25));

export interface AdditionRoom {
  /** What the sides must add up to, and the least either one can be. */
  sides: { together: number; least: number };
  /** The side with the most room, or null when neither can take a useful width by right. */
  side: { side: Side; open: number; byRight: number; withStaff: number; length: number } | null;
  sideUnclear: boolean;
  back: { open: number; needed: number; byRight: number } | null;
  up: { now: number; limit: number; withStaff: number } | null;
  /** A wall closer to its lot line than today's rule. Building up over it is not by right. */
  tight: { side: Side; feet: number } | null;
}

export function additionRoom(layout: LotLayout | null | undefined, zoning: string | null | undefined, maxHeight: string | null | undefined, oneHome: boolean): AdditionRoom | null {
  const rule = sideRule(zoning);
  if (!rule || !isMeasured(layout) || !layout.building) return null;
  const { width, depth } = lotSize(layout), least = Math.max(rule.least, width * rule.leastShare);
  const together = Math.min(width * rule.share, rule.most ? rule.most * 2 : Infinity);
  const gaps = sideGaps(layout), sideUnclear = gaps.length !== 2 || (!layout.filed?.sides && (layout.over ?? 0) >= 3);
  const length = layout.filed?.building?.depth ?? layout.building.depth;
  const options = sideUnclear ? [] : gaps.map((g, i) => {
    const other = gaps[1 - i].feet;
    return { side: g.side, open: tenth(g.feet), length,
      byRight: whole(g.feet - Math.max(least, together - other)), withStaff: whole(g.feet - Math.max(least, together - other) / 2) };
  }).sort((a, b) => b.byRight - a.byRight);
  const needed = Math.min(depth * (oneHome ? 0.28 : 0.3), 50), open = layout.filed?.behind ?? layout.behind;
  const limit = Number(/^(\d+) feet$/.exec(maxHeight ?? "")?.[1]) || null, now = layout.building.height;
  const tight = sideUnclear ? undefined : gaps.filter((g) => g.feet < least - 0.5).sort((a, b) => a.feet - b.feet)[0];
  return {
    sides: { together: tenth(together), least: tenth(least) }, sideUnclear,
    side: options[0] && options[0].withStaff >= USEFUL ? options[0] : null,
    // When the maps disagree about the rear line, no distance to it is worth acting on.
    back: open == null || rearDoubt(layout) ? null : { open, needed: Math.round(needed), byRight: whole(open - needed) },
    up: limit && now ? { now, limit, withStaff: Math.round(limit * 1.1) } : null,
    tight: tight ? { side: tight.side, feet: tenth(tight.feet) } : null,
  };
}
const sideGaps = (l: MeasuredLot) => l.filed?.sides ?? l.sides.map((s) => ({ side: s.side, feet: s.exact ?? s.feet }));

export interface RoomRow { way: string; byRight: string; approval: string; why: string }
/** The same three rows for the page, the PDF and the Insight Report. */
export function roomRows(r: AdditionRoom): RoomRow[] {
  const rows: RoomRow[] = [];
  if (r.up) {
    const left = r.up.limit - r.up.now;
    rows.push({
      way: "Up", byRight: left >= ONE_FLOOR ? `Possibly one more floor: about ${left} ft left` : left > 0 ? `Not a full floor: about ${left} ft left` : "Probably not",
      approval: `City staff can allow up to ${r.up.withStaff} ft`,
      why: `About ${r.up.now} ft now at the highest point, and the limit is ${r.up.limit} ft.${r.tight ? ` The ${r.tight.side.toLowerCase()} wall is about ${r.tight.feet} ft from the lot line, closer than today's ${r.sides.least} ft, so a new floor there has to step in or get City staff approval.` : ""}`,
    });
  }
  if (r.back) rows.push({
    way: "Back", byRight: r.back.byRight >= USEFUL ? `About ${r.back.byRight} ft deeper` : "None", approval: "Less rear yard, if it matches most yards on the block",
    why: `About ${r.back.open} ft open behind the building, and ${r.back.needed} ft has to stay open. A garage, parking or a coach house uses the same space.`,
  });
  rows.push(r.side ? {
    way: "To the side", byRight: r.side.byRight >= USEFUL ? `About ${r.side.byRight} ft wider, on the ${r.side.side.toLowerCase()}` : "None",
    approval: `Up to about ${r.side.withStaff} ft, if it matches most yards on the block`,
    why: `About ${r.side.open} ft open on the ${r.side.side.toLowerCase()} at the narrowest point. The two side yards have to add up to ${r.sides.together} ft, with at least ${r.sides.least} ft on each side.${r.side.byRight >= USEFUL ? ` Along the whole building, that is about ${(r.side.byRight * r.side.length).toLocaleString("en-US")} sq ft on each floor.` : ""}`,
  } : {
    way: "To the side", byRight: r.sideUnclear ? "Not clear" : "None", approval: r.sideUnclear ? "Not clear" : "Needs a zoning hearing",
    why: r.sideUnclear ? "The maps don't settle where the side lot lines meet the building." : `The two side yards have to add up to ${r.sides.together} ft, with at least ${r.sides.least} ft on each side.`,
  });
  return rows;
}
export const ROOM_NOTE = "Measured from maps, so a survey has to confirm it. Corner lots can follow a different side rule. Anything beyond what City staff can approve needs a Zoning Board of Appeals hearing.";

export const roomLines = (r: AdditionRoom | null): string[] => r ? [
  "\nWHICH WAY AN ADDITION COULD GO (measured from maps, about; the unused floor area is still the most that can be added in all):",
  ...roomRows(r).map((x) => `  ${x.way}. By right: ${x.byRight}. With City approval: ${x.approval}. ${x.why}`),
  `  ${ROOM_NOTE}`,
  ...(r.side && r.side.byRight >= USEFUL ? ["  Room to the side is worth saying, since it is not there on a standard 25-foot lot. If a driveway runs there, say the addition would take it."] : []),
] : [];
