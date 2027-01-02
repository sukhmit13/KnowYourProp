import { useState, type ReactNode } from "react";
import { MAPPED_YEAR, behindFeet, behindWords, frontFeet, lotSize, mainSize, rearDoubt, rearSize, type LotPicture, type MeasuredLot, type Point, type Side } from "@shared/lotLayout";

const LOT = "#ff2438", BUILDING = "#00e0ff", INK = "#10151a";
const points = (p: Point[]) => p.map((xy) => xy.join(",")).join(" ");
const compass = (x: number, y: number): Side => Math.abs(x) > Math.abs(y) ? (x > 0 ? "East" : "West") : y > 0 ? "North" : "South";

type Props = { layout: MeasuredLot; picture: LotPicture; year: number };

/**
 * The County's aerial photo with the lot lines, buildings, setbacks and street marked on it. Lots are long and narrow, so the
 * street is on the left where there is room and at the top on a phone. The style sheet shows the one that fits.
 */
export function LotPhoto(props: Props) {
  const [failed, setFailed] = useState(false);
  if (failed) return <div className="kyp-status-empty unknown">The aerial photo could not be loaded right now.</div>;
  const doubt = rearDoubt(props.layout), fail = () => setFailed(true);
  return (
    <figure className="lot-photo" data-testid="development-lot-photo">
      <Drawing {...props} sideways onError={fail} />
      <Drawing {...props} onError={fail} />
      <figcaption>
        All distances are approximate. The arrow points north. <b style={{ color: "#c4162a" }}>Red</b>: lot lines{doubt ? `; dashed where the maps differ by about ${doubt} ft` : ""}. <b style={{ color: "#007a94" }}>Blue</b>: buildings on the {MAPPED_YEAR} map.{props.picture.curb != null && <> <b style={{ color: "#7a6000" }}>Yellow</b>: the curb on the City's map.</>} Tall roofs can lean a little in the photo.{(props.layout.moved ?? 0) !== 0 && " The building outline crosses a side lot line here because the maps are about a foot or two apart, so the side distances are the lot's width minus the building's."}
      </figcaption>
    </figure>
  );
}

/** Everything is drawn with the street at the top. Sideways turns the whole drawing a quarter and the words back again. */
function Drawing({ layout, picture, year, sideways, onError }: Props & { sideways?: boolean; onError: () => void }) {
  const [x0, y0, x1, y1] = picture.view, wide = x1 - x0, tall = y1 - y0;
  // Text and lines are sized for a drawing this many pixels across, whatever the size of the lot.
  const px = sideways ? tall / 900 : wide / 440;
  const edge = `lot-photo-edge-${sideways ? "sideways" : "upright"}`;
  const doubt = rearDoubt(layout), bottom = layout.lotDepth + doubt;
  const xs = picture.lot.map((p) => p[0]);
  const left = Math.min(...xs), right = Math.max(...xs), middle = (left + right) / 2;
  // The lines are drawn where the maps put them. The numbers are the ones in the table, from a filed survey when there is one.
  const lot = lotSize(layout), main = mainSize(layout), sides = layout.filed?.sides ?? layout.sides;
  const b = layout.building, curb = picture.curb, under = Math.max(5, 20 * px);

  const size = (words: string, note?: string) => [Math.max(words.length * 10.4, (note?.length ?? 0) * 7.2) + 16, note ? 44 : 27];
  /** White words on a dark tag, so they read over grass, roofs and shadow alike. */
  const tag = (key: string, x: number, y: number, words: string, note?: string, turn = 0): ReactNode => {
    const [w, h] = size(words, note);
    return (
      <g key={key} transform={`translate(${x} ${y}) rotate(${turn + (sideways ? 90 : 0)}) scale(${px})`}>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={5} fill={INK} fillOpacity={0.9} />
        <text textAnchor="middle" y={note ? -2 : 6} fontSize={18} fontWeight={800} fill="#fff">{words}</text>
        {note && <text textAnchor="middle" y={15} fontSize={13} fontWeight={600} fill="#fff">{note}</text>}
      </g>
    );
  };
  /** A tag for a stretch of the lot. Where it does not fit it is turned on its side, then left without its note. */
  const stretch = (key: string, from: number, to: number, words: string, note: string): ReactNode => {
    const room = (to - from) / px, y = (from + to) / 2;
    if (sideways && size(words, note)[0] <= room) return tag(key, middle, y, words, note);
    return tag(key, middle, y, words, size(words, note)[1] <= room ? note : undefined, sideways ? -90 : 0);
  };
  /** A measuring line with a bar at each end. */
  const measure = (key: string, xa: number, ya: number, xb: number, yb: number): ReactNode => {
    const cap = 7 * px, up = xa === xb;
    const d = `M${xa} ${ya}L${xb} ${yb}` + (up ? `M${xa - cap} ${ya}h${2 * cap}M${xa - cap} ${yb}h${2 * cap}` : `M${xa} ${ya - cap}v${2 * cap}M${xb} ${yb - cap}v${2 * cap}`);
    return <g key={key} fill="none"><path d={d} stroke={INK} strokeWidth={6 * px} /><path d={d} stroke="#fff" strokeWidth={3 * px} /></g>;
  };

  /** Where the building's side walls are, that far down the lot. */
  const spread = (y: number): [number | null, number | null] => {
    const cross = picture.buildings.flatMap((ring) => ring.slice(1).flatMap(([bx, by], i) => {
      const [ax, ay] = ring[i];
      return (ay <= y) !== (by <= y) ? [ax + ((y - ay) / (by - ay)) * (bx - ax)] : [];
    }));
    return cross.length ? [Math.min(...cross), Math.max(...cross)] : [null, null];
  };
  const lines: ReactNode[] = [], tags: ReactNode[] = [], said: string[] = [];
  const down = (key: string, from: number, to: number, feet: string, what: string) => {
    said.push(`${feet} feet ${what.toLowerCase()}`);
    if (to - from < 1) return;
    lines.push(measure(key, middle, from, middle, to));
    tags.push(stretch(key, from, to, `~${feet} ft`, what));
  };
  if (b && layout.front != null && layout.behind != null) {
    const start = layout.front, end = layout.lotDepth - layout.behind;
    down("front", 0, start, frontFeet(layout)!, sideways ? "Setback" : "Front setback");
    tags.push(tag("main", middle, start + (end - start) * (sideways ? 0.4 : 0.5), `~${main!.width} × ${main!.depth} ft`, "Main building"));
    said.push(`main building ${main!.width} by ${main!.depth} feet`);
    let at = end;
    layout.rear.forEach((r, i) => {
      const from = end + r.gap;
      if (from < at) return; // Beside the building before it.
      down(`gap${i}`, at, from, `${from - at}`, "Between");
      tags.push(tag(`rear${i}`, middle, from + r.depth / 2, `~${rearSize(layout, i).width} × ${rearSize(layout, i).depth} ft`, "Rear building"));
      said.push(`rear building ${rearSize(layout, i).width} by ${rearSize(layout, i).depth} feet`);
      at = from + r.depth;
    });
    if (!layout.rear.length) down("behind", at, bottom, behindFeet(layout)!, "Behind building");
    // Side setbacks, unless the outline crosses a side line and the maps cannot settle them.
    if (layout.filed?.sides || (layout.over ?? 0) < 3) {
      const [nx, ny] = picture.north, onRight = compass(-ny, nx), beside = sideways ? 5.5 : 7.5, y = start + (end - start) * 0.22;
      for (const side of sides) {
        const isRight = side.side === onRight;
        said.push(`${side.feet} feet ${side.side} side setback`);
        const wall = spread(y)[isRight ? 1 : 0];
        if (side.feet >= 1 && wall != null) lines.push(measure(`side${side.side}`, isRight ? wall : left, y, isRight ? right : wall, y));
        tags.push(tag(side.side, isRight ? right + beside : left - beside, y, `~${side.feet} ft`, side.side));
      }
    }
  }
  const [a, bb, c, d, e, f] = picture.place;
  const [nx, ny] = picture.north, cx = x1 - 24 * px, cy = sideways ? y1 - 26 * px : y0 + 26 * px;

  return (
      <svg className={sideways ? "sideways" : "upright"} viewBox={sideways ? `${y0} ${-x1} ${tall} ${wide}` : `${x0} ${y0} ${wide} ${tall}`} role="img" aria-label={`Aerial photo from ${year} with the lot marked, about ${lot.width} by ${lot.depth} feet. ${said.join(", ")}.`}>
        <defs><clipPath id={edge}><rect x={x0} y={y0} width={wide} height={tall} /></clipPath></defs>
        <g clipPath={`url(#${edge})`} transform={sideways ? "matrix(0 -1 1 0 0 0)" : undefined}>
          <image href={`/api/lot-photo?year=${year}&box=${picture.box.join(",")}`} width={1000} height={1000} preserveAspectRatio="none"
            transform={`matrix(${[a / 1000, bb / 1000, c / 1000, d / 1000, e, f].join(" ")})`} onError={onError} />
          {/* The neighbors are dimmed so the lot stands out. */}
          <path fillRule="evenodd" fill="#0b1014" fillOpacity={0.42} d={`M${x0} 0H${x1}V${y1}H${x0}ZM${(doubt ? [[left, 0], [left, bottom], [right, bottom], [right, 0]] : picture.lot).map((p) => p.join(" ")).join("L")}Z`} />
          {curb != null && <>
            <path d={`M${x0} ${-curb}H${x1}`} stroke={INK} strokeWidth={7 * px} /><path d={`M${x0} ${-curb}H${x1}`} stroke="#ffd60a" strokeWidth={4 * px} />
          </>}
          {picture.buildings.map((ring, i) => <g key={i}>
            <polygon points={points(ring)} fill={BUILDING} fillOpacity={0.14} stroke={INK} strokeWidth={8 * px} strokeLinejoin="miter" />
            <polygon points={points(ring)} fill="none" stroke={BUILDING} strokeWidth={5 * px} strokeLinejoin="miter" />
          </g>)}
          {doubt ? <>
            <path d={`M${left} ${layout.lotDepth}V0H${right}V${layout.lotDepth}`} fill="none" stroke={LOT} strokeWidth={5.5 * px} />
            <path d={`M${left} ${layout.lotDepth}V${bottom}H${right}V${layout.lotDepth}`} fill="none" stroke={LOT} strokeWidth={5.5 * px} strokeDasharray={`${11 * px} ${7 * px}`} />
          </> : <polygon points={points(picture.lot)} fill="none" stroke={LOT} strokeWidth={5.5 * px} strokeLinejoin="miter" />}
          {lines}
          {measure("depth", x0 + 13 * px, 0, x0 + 13 * px, layout.lotDepth)}
          {tag("lot", x0 + 16 * px, layout.lotDepth * (sideways ? 0.5 : 0.62), `Lot ~${lot.depth} ft deep`, undefined, sideways ? 0 : -90)}
          {tags}
          {tag("wide", middle, bottom + under, `Lot ~${lot.width} ft wide`, undefined, sideways ? -90 : 0)}
          {picture.rear && tag("rear", middle, bottom + under + Math.max(8, 34 * px), behindWords(picture.rear), undefined, sideways ? -90 : 0)}
          {curb != null && <>
            {tag("street", middle, -curb - 6, "Street", undefined, sideways ? -90 : 0)}
            {stretch("walk", -curb, 0, `~${curb} ft`, sideways ? "Sidewalk" : "Sidewalk area")}
          </>}
          <circle cx={cx} cy={cy} r={17 * px} fill="#fff" />
          <path d={`M${cx - nx * 11 * px} ${cy - ny * 11 * px}L${cx + nx * 11 * px} ${cy + ny * 11 * px}M${cx + (nx * 4 - ny * 5) * px} ${cy + (ny * 4 + nx * 5) * px}L${cx + nx * 11 * px} ${cy + ny * 11 * px}L${cx + (nx * 4 + ny * 5) * px} ${cy + (ny * 4 - nx * 5) * px}`} stroke={INK} strokeWidth={2.4 * px} fill="none" />
        </g>
      </svg>
  );
}
