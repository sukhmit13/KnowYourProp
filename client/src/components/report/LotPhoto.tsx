import { useState } from "react";
import { MAPPED_YEAR, behindFeet, frontFeet, shift, type LotPicture, type MeasuredLot, type Point } from "@shared/lotLayout";

const LOT = "#ff2d3d", BUILDING = "#00dcff";
const points = (p: Point[]) => p.map((xy) => xy.join(",")).join(" ");

/** The County's aerial photo with the lot lines, building outlines and distances marked on it. The street is at the top. */
export function LotPhoto({ layout, picture, year }: { layout: MeasuredLot; picture: LotPicture; year: number }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <div className="kyp-status-empty unknown">The aerial photo could not be loaded right now.</div>;
  const [x0, y0, x1, y1] = picture.view;
  // Text is sized for a drawing 360 pixels wide, with 118 of them for the distances beside the photo.
  const px = (x1 - x0) / 242, wide = 360 * px, tall = y1 - y0;
  // Where an outline crosses the front or rear line, the lines are moved by that much, as the buildings are where the photo shows them.
  const moved = layout.pastEnd === "rear" ? shift(layout) : -shift(layout);
  const top = moved, bottom = layout.lotDepth + moved;
  const b = layout.building;
  const marks: { from: number; to: number; feet: string; what: string }[] = [];
  if (b && layout.front != null && layout.behind != null) {
    const start = layout.front, end = layout.lotDepth - layout.behind;
    marks.push({ from: top, to: start, feet: frontFeet(layout)!, what: "front setback" }, { from: start, to: end, feet: `${b.depth}`, what: "main building" });
    let at = end;
    for (const r of layout.rear) {
      if (end + r.gap < at) continue; // Beside the building before it.
      marks.push({ from: at, to: end + r.gap, feet: `${end + r.gap - at}`, what: "gap between" }, { from: end + r.gap, to: end + r.gap + r.depth, feet: `${r.depth}`, what: "rear building" });
      at = end + r.gap + r.depth;
    }
    if (!layout.rear.length) marks.push({ from: at, to: bottom, feet: behindFeet(layout)!, what: "to the rear line" });
  }
  const line = x1 + 12 * px, text = x1 + 22 * px;
  const [a, bb, c, d, e, f] = picture.place;
  const [nx, ny] = picture.north, cx = x1 - 18 * px, cy = y0 + 20 * px;
  return (
    <figure className="lot-photo" data-testid="development-lot-photo">
      <svg viewBox={`${x0} ${y0} ${wide} ${tall}`} role="img" aria-label={`Aerial photo from ${year} with the lot marked, about ${layout.lotWidth} by ${layout.lotDepth} feet. ${marks.map((m) => `${m.feet} feet ${m.what}`).join(", ")}.`}>
        <defs><clipPath id="lot-photo-edge"><rect x={x0} y={y0} width={x1 - x0} height={tall} /></clipPath></defs>
        <g clipPath="url(#lot-photo-edge)">
          <image href={`/api/lot-photo?year=${year}&box=${picture.box.join(",")}`} width={1000} height={1000} preserveAspectRatio="none"
            transform={`matrix(${[a / 1000, bb / 1000, c / 1000, d / 1000, e, f].join(" ")})`} onError={() => setFailed(true)} />
          {picture.buildings.map((ring, i) => <polygon key={i} points={points(ring)} fill="none" stroke={BUILDING} strokeWidth={2.2 * px} strokeLinejoin="miter" />)}
          <polygon points={points(picture.lot)} transform={`translate(0 ${moved})`} fill="none" stroke={LOT} strokeWidth={2.4 * px} strokeDasharray={`${8 * px} ${5 * px}`} />
          <circle cx={cx} cy={cy} r={13 * px} fill="#fff" />
          <path d={`M${cx - nx * 8 * px} ${cy - ny * 8 * px}L${cx + nx * 8 * px} ${cy + ny * 8 * px}M${cx + (nx * 3 - ny * 4) * px} ${cy + (ny * 3 + nx * 4) * px}L${cx + nx * 8 * px} ${cy + ny * 8 * px}L${cx + (nx * 3 + ny * 4) * px} ${cy + (ny * 3 - nx * 4) * px}`} stroke="#14181c" strokeWidth={1.8 * px} fill="none" />
        </g>
        {marks.map((m, i) => (
          <g key={i}>
            <path d={`M${line - 4 * px} ${m.from}h${8 * px}M${line - 4 * px} ${m.to}h${8 * px}M${line} ${m.from}V${m.to}`} stroke="#14181c" strokeWidth={1.4 * px} fill="none" />
            <text x={text} y={(m.from + m.to) / 2} fontSize={15 * px} fontWeight={700} fill="#14181c">{m.feet} ft</text>
            <text x={text} y={(m.from + m.to) / 2 + 15 * px} fontSize={12 * px} fill="#4d565d">{m.what}</text>
          </g>
        ))}
      </svg>
      <figcaption>
        Street at the top; the arrow points north. <b style={{ color: "#c4162a" }}>Red</b>: lot lines{moved ? `, moved ${layout.past} ft to fit the buildings` : ""}. <b style={{ color: "#007a94" }}>Blue</b>: buildings on the {MAPPED_YEAR} map, corners squared. Tall roofs can lean a little in the photo.
      </figcaption>
    </figure>
  );
}
