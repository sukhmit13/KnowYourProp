import { COACH_GAP, behindFeet, behindWords, frontFeet, lotSize, mainSize, rearDoubt, rearSize, type MeasuredLot, type Point, type Side } from "./lotLayout";

/**
 * The simple site plan: the lot from above, to scale, with a labeled measuring line for every distance. Drawn only from what
 * was measured, so every place that draws it shows the same one. Today only the web page does: the downloaded PDF has no Development Potential section yet. Not a survey and never called one.
 */
export interface PlanOptions {
  /** The street in front, by name. */
  street?: string | null;
  /** Whether a coach house is allowed, so the space for one is marked. */
  coachHouse?: boolean;
  /** Feet an addition could go to one side by right. */
  sideAddition?: { side: Side; feet: number } | null;
  /** The side a driveway runs along. Left out unless one was found. */
  driveway?: Side | null;
  /** Street at the top, for a phone. Otherwise the street is on the left. */
  upright?: boolean;
}

const INK = "#14181c", YARD = "#e4ebe2", HOUSE = "#5c666d", PAVED = "#cfd3d6", BRICK = "#a63f28", WALK = "#eceef0";
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const n1 = (n: number) => Number(n.toFixed(2));
const compass = (x: number, y: number): Side => Math.abs(x) > Math.abs(y) ? (x > 0 ? "East" : "West") : y > 0 ? "North" : "South";

/** Which edge of the drawing each side of the lot is on. In the picture's own feet, x runs left to right as seen with the street at the top. */
export function planSides(layout: MeasuredLot): { left: Side; right: Side } | null {
  const north = layout.picture?.north;
  if (!north) return null;
  const right = compass(-north[1], north[0]);
  return { right, left: ({ North: "South", South: "North", East: "West", West: "East" } as const)[right] };
}

export function lotPlanSvg(layout: MeasuredLot, o: PlanOptions = {}): string | null {
  const picture = layout.picture, at = planSides(layout);
  if (!picture || !at) return null;
  const up = !!o.upright, lot = lotSize(layout), main = mainSize(layout), depth = layout.lotDepth + rearDoubt(layout);
  const xs = picture.lot.map((p) => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs), wide = x1 - x0;
  const walk = Math.min(picture.curb ?? 10, 22), back = 9;
  // a runs from the street to the rear, c across the lot. The sideways drawing puts a along the page; its top edge is the lot's right side.
  const px = up ? (wide + 52) / 400 : (walk + depth + back + 12) / 1000;
  const put = (a: number, c: number): Point => up ? [c, a] : [a, wide - c];
  const text = (a: number, c: number, words: string[], o: { fill?: string; size?: number; weight?: number; turn?: number; halo?: boolean; back?: string } = {}) => {
    const [x, y] = put(a, c), size = o.size ?? 15, halo = o.halo === false || o.back ? "" : ` stroke="#fff" stroke-width="4" paint-order="stroke" stroke-linejoin="round"`;
    // A label on a measuring line covers the line behind it, so the number stays easy to read.
    const w = Math.max(...words.map((t) => t.length)) * size * 0.56 + 8, h = words.length * size * 1.15 + 4;
    const behind = o.back ? `<rect x="${n1(-w / 2)}" y="${n1(-h / 2)}" width="${n1(w)}" height="${n1(h)}" fill="${o.back}"/>` : "";
    return `<g transform="translate(${n1(x)} ${n1(y)}) rotate(${o.turn ?? 0}) scale(${px.toFixed(4)})">${behind}${words.map((w, i) => `<text text-anchor="middle" y="${n1((i - (words.length - 1) / 2) * size * 1.15 + size * 0.35)}" font-size="${size}" font-weight="${o.weight ?? 650}" fill="${o.fill ?? INK}"${halo}>${esc(w)}</text>`).join("")}</g>`;
  };
  const rect = (a0: number, c0: number, a1: number, c1: number, style: string) => {
    const [p, q] = [put(a0, c0), put(a1, c1)];
    return `<rect x="${n1(Math.min(p[0], q[0]))}" y="${n1(Math.min(p[1], q[1]))}" width="${n1(Math.abs(p[0] - q[0]))}" height="${n1(Math.abs(p[1] - q[1]))}" ${style}/>`;
  };
  /** A measuring line with a bar at each end. */
  const line = (a0: number, c0: number, a1: number, c1: number) => {
    const [p, q] = [put(a0, c0), put(a1, c1)], cap = 7 * px, level = Math.abs(p[1] - q[1]) < 0.01;
    const bar = ([x, y]: Point) => level ? `M${n1(x)} ${n1(y - cap)}v${n1(2 * cap)}` : `M${n1(x - cap)} ${n1(y)}h${n1(2 * cap)}`;
    return `<path d="M${n1(p[0])} ${n1(p[1])}L${n1(q[0])} ${n1(q[1])}${bar(p)}${bar(q)}" stroke="${INK}" stroke-width="${n1(2.2 * px)}" fill="none"/>`;
  };
  const room = (feet: number) => feet / px;
  const outlineWidth = `stroke-width="${n1(3 * px)}"`;
  const shapes: string[] = [], lines: string[] = [], words: string[] = [], said: string[] = [];

  shapes.push(rect(-walk, 0, 0, wide, `fill="${WALK}"`), rect(0, 0, depth, wide, `fill="${YARD}"`));
  const drive = o.driveway && (layout.filed?.sides ?? layout.sides).find((s) => s.side === o.driveway)?.feet;
  const walkMid = drive && drive >= 7 ? (o.driveway === at.left ? (drive + wide) / 2 : (wide - drive) / 2) : wide / 2;
  words.push(text(-walk / 2, walkMid, ["Sidewalk"], { size: 13, turn: up ? 0 : room(walk) > 80 ? 0 : -90, weight: 600 }));

  const b = layout.building;
  if (b && main && layout.front != null && layout.behind != null) {
    const front = layout.front, end = layout.lotDepth - layout.behind, clear = !!layout.filed?.sides || (layout.over ?? 0) < 3;
    const sides = layout.filed?.sides ?? layout.sides.map((s) => ({ side: s.side, feet: s.feet }));
    const gap = (side: Side) => sides.find((s) => s.side === side)?.feet ?? 0;
    const left = clear ? gap(at.left) : 0, right = clear ? gap(at.right) : 0, c0 = Math.min(left, wide / 2), c1 = wide - Math.min(right, wide / 2), mid = (c0 + c1) / 2;
    // The side that holds a driveway or the addition, as a strip of the drawing.
    const strip = (side: Side): [number, number] => side === at.left ? [0, left] : [wide - right, wide];

    if (o.driveway && gap(o.driveway) >= 7) {
      const [s0, s1] = strip(o.driveway), stop = layout.rear[0] ? end + layout.rear[0].gap : end;
      shapes.push(rect(-walk, s0, stop, s1, `fill="${PAVED}"`));
    }
    for (const ring of picture.buildings) {
      const shift = Math.min(...ring.map((p) => p[1])) < end ? layout.moved ?? 0 : 0;
      shapes.push(`<polygon points="${ring.map(([x, y]) => put(y, x - x0 + shift).map(n1).join(",")).join(" ")}" fill="${HOUSE}" stroke="${INK}" stroke-width="${n1(1.5 * px)}"/>`);
    }
    words.push(text(front + (end - front) / 2, mid, ["Building", `~${main.width} × ${main.depth} ft`], { fill: "#fff", halo: false }));
    said.push(`building ${main.width} by ${main.depth} feet`);

    let addition: [number, number] | null = null;
    if (o.sideAddition && o.sideAddition.feet >= 3 && clear) {
      const { side, feet } = o.sideAddition;
      addition = side === at.left ? [left - feet, left] : [wide - right, wide - right + feet];
      shapes.push(rect(front, addition[0], end, addition[1], `fill="#fff" stroke="${BRICK}" stroke-width="${n1(2.5 * px)}" stroke-dasharray="${n1(7 * px)} ${n1(5 * px)}"`));
      const label = `Room to add: ~${feet} ft`, fits = room(end - front) > label.length * 7.6;
      words.push(text((front + end) / 2, (addition[0] + addition[1]) / 2, [fits ? label : `Add ~${feet} ft`], { size: 13, turn: up ? -90 : 0, halo: false, fill: BRICK }));
      said.push(`room for an addition ${feet} feet wide on the ${side.toLowerCase()} side`);
    }
    if (o.driveway && gap(o.driveway) >= 7) {
      const [s0, s1] = strip(o.driveway), free: [number, number] = addition && o.sideAddition!.side === o.driveway ? (o.driveway === at.left ? [s0, addition[0]] : [addition[1], s1]) : [s0, s1];
      words.push(text(front + (end - front) * 0.5, (free[0] + free[1]) / 2, ["Driveway"], { size: 13, turn: up ? -90 : 0, halo: false }));
      said.push(`driveway on the ${o.driveway.toLowerCase()} side`);
    }

    const along = (a0: number, a1: number, feet: string, what: string, c = mid) => {
      if (a1 - a0 < 1) return;
      lines.push(line(a0, c, a1, c));
      const label = [`~${feet} ft`, what];
      // Sideways, a gap too short for its name gets the number alone; the name is still read aloud and in the table.
      words.push(text((a0 + a1) / 2, c, up && room(c1 - c0) > 175 && !o.driveway ? [`~${feet} ft ${what}`] : up ? label : room(a1 - a0) > what.length * 7.6 + 34 ? label : [`~${feet} ft`], { size: up ? 14 : 13.5, back: YARD }));
      said.push(`${feet} feet ${what}`);
    };
    along(0, front, frontFeet(layout)!, "front setback");
    // Side setbacks, each with its own line across the yard. At zero the wall is on the line and there is nothing to measure.
    if (clear) for (const { side, feet } of sides) {
      const isLeft = side === at.left, a = front + (end - front) * (o.driveway || addition ? 0.06 : 0.25);
      said.push(`${feet} feet on the ${side.toLowerCase()} side`);
      if (feet >= 1) lines.push(isLeft ? line(a, 0, a, left) : line(a, wide - right, a, wide));
      const outside = isLeft ? -11 * px : wide + 11 * px;
      words.push(up ? text(front + (end - front) * 0.06, isLeft ? outside - 12 * px : outside + 12 * px, [`~${feet} ft`, side], { size: 13 })
        : text(Math.max(a, 46 * px), outside, [`${side} side: ~${feet} ft`], { size: 13.5 }));
    }

    let from = end;
    layout.rear.forEach((r, i) => {
      const a = end + r.gap, size = rearSize(layout, i);
      if (a < from) return;
      along(from, a, `${a - from}`, "between");
      words.push(text(a + r.depth / 2, wide / 2, ["Rear building", `~${size.width} × ${size.depth} ft`], { size: 13, fill: "#fff", halo: false }));
      said.push(`rear building ${size.width} by ${size.depth} feet`);
      from = a + r.depth;
    });
    if (layout.rear.length) { const left = Math.round(layout.lotDepth - from); if (left >= 4 && !rearDoubt(layout)) along(from, layout.lotDepth, `${left}`, "to rear line", wide / 2); }
    else if (o.coachHouse && layout.behind > COACH_GAP + 10 && !rearDoubt(layout)) {
      const start = end + COACH_GAP;
      along(end, start, `${COACH_GAP}`, "gap");
      shapes.push(rect(start, wide * 0.06, layout.lotDepth - 2, wide * 0.94, `fill="#fff" stroke="${BRICK}" stroke-width="${n1(2.5 * px)}" stroke-dasharray="${n1(7 * px)} ${n1(5 * px)}"`));
      words.push(text((start + layout.lotDepth - 2) / 2, wide / 2, ["Space for a", "coach house"], { fill: BRICK, halo: false }));
      lines.push(line(end, wide * (up ? 0.97 : 0.02), layout.lotDepth, wide * (up ? 0.97 : 0.02)));
      words.push(up ? text((end + layout.lotDepth) / 2, wide + 28 * px, [`~${behindFeet(layout)} ft`, "behind"], { size: 13 }) : text((end + layout.lotDepth) / 2, -11 * px, [`~${behindFeet(layout)} ft behind the building`], { size: 13.5 }));
      said.push(`${behindFeet(layout)} feet behind the building, with space for a coach house after a ${COACH_GAP}-foot gap`);
    } else along(end, depth, behindFeet(layout)!, "behind the building");
  }

  shapes.push(rect(0, 0, depth, wide, `fill="none" stroke="${INK}" ${outlineWidth}`));
  // The whole lot, outside its edges.
  const edge = up ? -58 * px : wide + 34 * px;
  lines.push(line(0, edge, depth, edge), line(depth + 5 * (up ? px * 1.5 : 0.4), 0, depth + 5 * (up ? px * 1.5 : 0.4), wide));
  words.push(text(depth / 2, edge, [`Lot ~${lot.depth} ft deep`], { size: 13.5, back: "#fff", turn: up ? -90 : 0 }), text(depth + (up ? 22 * px : 2), wide / 2, [`~${lot.width} ft wide`], { size: 13.5, back: up ? undefined : "#fff", turn: up ? 0 : -90 }));
  words.push(text(up ? -walk - 11 * px : -walk - 1, up ? wide / 2 : wide / 2, [o.street || "Street"], { size: 14, weight: 750, turn: up ? 0 : -90 }));
  if (picture.rear) words.push(text(depth + (up ? 42 * px : 6.5), wide / 2, [behindWords(picture.rear)], { size: 14, weight: 750, turn: up ? 0 : -90 }));

  const view = up ? [-72 * px, -walk - 24 * px, wide + 124 * px, depth + walk + 80 * px] : [-walk - 3, -48 * px, depth + walk + back + 3, wide + 72 * px];
  const label = `Simple site plan to scale. All distances are approximate. About ${lot.width} by ${lot.depth} feet. ${said.join(", ")}.`;
  return `<svg class="lot-plan ${up ? "upright" : "sideways"}" viewBox="${view.map(n1).join(" ")}" role="img" aria-label="${esc(label)}" font-family="Archivo,Inter,sans-serif" xmlns="http://www.w3.org/2000/svg">${shapes.join("")}${lines.join("")}${words.join("")}</svg>`;
}
