import { RuleNotice } from "./RuleNotice";
import { useMemo, useState } from "react";
import type { ZoningInfo } from "@shared/schema";
import { parkingTileFor, type OfficialAreas } from "@shared/officialAreas";
import type { RuleRow } from "@shared/lotRules";
import { groupUses, prohibitedBySpecialDistrict, type ZoningAnswer } from "@shared/specialDistricts";
import { heightTile } from "@/lib/wardZoningDisplay";
import { KypSubhead } from "./AccordionSection";

const CITY_MAP = "https://gisapps.chicago.gov/ZoningMapWeb/?liab=1&config=zoning";
export const CODE = "https://codelibrary.amlegal.com/codes/chicago/latest/chicagozoning_il/0-0-0-48750";
const PARKING_LAW = "https://chicityclerkelms.chicago.gov/Matter/?matterId=06383958-E5EE-EF11-BE20-001DD83045C9";
export const Out = ({ href, children }: { href: string; children: React.ReactNode }) =>
  <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { dateStyle: "long" });

export function ZoningLimits({ subsection, zoning, info, areas }: {
  subsection?: number; zoning: string; info: ZoningInfo; areas?: OfficialAreas | null;
}) {
  const height = info.maxHeight === "By frontage"
    ? { n: "By frontage", sub: /^RM/i.test(zoning) ? "set by lot width, § 17-2-0311" : "set by lot width and ground-floor commercial space, § 17-3-0408" }
    : info.maxHeight ? heightTile(info.maxHeight) : null;
  const parking = parkingTileFor(zoning, areas?.transit);
  const tiles = [
    ["", "Max FAR", info.maxFAR ?? "—", info.maxFAR ? "floor-area ratio" : "check the zoning code"],
    ["dark", "Max height", height?.n ?? "—", height ? height.sub ?? "base limit" : "check the zoning code"],
    ["slate", "Parking", parking?.n ?? "—", parking?.s ?? "check the zoning code"],
    ["slate", "Lot area per unit", info.minLotAreaPerUnit?.toLocaleString() ?? "—", info.minLotAreaPerUnit != null ? "sq ft per standard unit" : "check the zoning code"],
  ];
  return (
    <>
      <KypSubhead subsection={subsection}><span className="lbl">What you can build</span><span className="ct">base limits, {zoning}</span></KypSubhead>
      <div className="kyp-cxtiles" data-testid="zoning-limits">
        {tiles.map(([tone, label, value, note]) => (
          <div key={label} className={`kyp-cxtile ${tone}`}><div className="l">{label}</div><div className="n">{value}</div><div className="s">{note}</div></div>
        ))}
      </div>
    </>
  );
}

export function ZoningLotRules({ subsection, zoning, areas }: { subsection?: number; zoning: string; areas?: OfficialAreas | null }) {
  const lot = areas?.lot?.status === "yes" ? areas.lot : null;
  const transit = areas?.transit;
  const missing = "Not available";
  const served = [
    transit?.cta && "a CTA station area",
    transit?.metra && "a Metra station area",
    transit?.bus.length ? `the ${transit.bus.join(" and ")} bus ${transit.bus.length > 1 ? "corridors" : "corridor"}` : null,
  ].filter(Boolean).join(", ");
  // Each row says what the rule is, whether or not it applies here.
  const rows: [string, React.ReactNode, React.ReactNode][] = [
    ["Pedestrian street", lot ? (lot.pedestrianStreet ? "Yes" : "No") : missing,
      <>A shopping street the City keeps friendly to walkers. New buildings must sit up at the sidewalk with windows and doors facing it, and new driveways and drive-throughs are limited. <Out href={CODE}>City code § 17-3-0500 ↗</Out></>],
    ["Special district", !lot ? missing : lot.specialDistricts.length
      ? lot.specialDistricts.map((d, i) => <span key={d.name}>{i > 0 && ", "}{d.link ? <Out href={d.link}>{d.name} ↗</Out> : d.name}</span>) : "None", "Extra rules City Council passed for one area, on top of the zoning district. They can limit what is built or torn down."],
    ["Transit-served location", !transit || transit.status === "unknown" ? missing : transit.cta || transit.bus.length ? "Yes" : transit.metra ? "Metra station area" : "No",
      <>Close enough to a train station or busy bus route that new construction can have less parking.{served && ` Inside ${served}.`} <Out href={PARKING_LAW}>SO2025-0015577 ↗</Out></>],
    ["Planned Development", /^PD/i.test(zoning) ? zoning : "No", "A site with its own custom ordinance in place of the standard rules."],
  ];
  if (lot?.rezoned) rows.push(["Last rezoning", lot.rezoned.url
    ? <Out href={lot.rezoned.url}>{day(lot.rezoned.date)} · {lot.rezoned.record} ↗</Out> : `${day(lot.rezoned.date)} · ${lot.rezoned.record}`, ""]);
  return (
    <>
      <KypSubhead subsection={subsection}><span className="lbl">Extra rules on this lot</span><span className="ct">live city zoning map</span></KypSubhead>
      <div><table className="kyp-dtab" data-testid="zoning-lot-rules">
        <thead><tr><th>Rule</th><th>This lot</th></tr></thead>
        <tbody>{rows.map(([rule, answer, why]) => (
          <tr key={rule}><td>{rule}{why && <span className="why">{why}</span>}</td><td>{answer}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}

/** One rule per row: the answer for this lot, why, and the official page it was read on. */
export function RuleTable({ rows, testId }: { rows: RuleRow[]; testId: string }) {
  return (
    <table className="kyp-dtab" data-testid={testId}>
      <thead><tr><th>Rule</th><th>This lot</th></tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={r.key}><td>{r.rule}<span className="why">{r.why} <Out href={r.source.url}>{r.source.label} ↗</Out>{r.also && <> <Out href={r.also.url}>{r.also.label} ↗</Out></>}</span></td><td>{r.answer}</td></tr>
      ))}</tbody>
    </table>
  );
}

/** What the special district on this lot allows, forbids and costs. */
export function SpecialDistrictRules({ subsection, rows, checking, intro }: { subsection?: number; rows: RuleRow[]; checking?: boolean; /** What the district is and why it exists. */ intro?: string | null }) {
  return (
    <>
      <KypSubhead subsection={subsection}><span className="lbl">Special district rules</span><span className="ct">{checking ? "counting the lots on this block" : "worked out for this lot"}</span></KypSubhead>
      <div>{intro && <p className="kyp-note" data-testid="special-district-intro">{intro}</p>}<RuleTable rows={rows} testId="special-district-rules" /></div>
    </>
  );
}

function UseChips({ label, uses, first }: { label: string; uses: string[]; first?: number }) {
  const [all, setAll] = useState(false);
  if (!uses.length) return null;
  const cut = first ?? uses.length;
  return (
    <>
      <div className="kyp-cxlbl">{label}</div>
      <div className="kyp-cxuses">
        {uses.map((use, i) => <span key={use} className={`kyp-cxuse${!all && i >= cut ? " print-only hidden" : ""}`}>{use}</span>)}
      </div>
      {uses.length > cut && (
        <button type="button" className="kyp-zba-toggle no-print mt-2.5" aria-expanded={all} onClick={() => setAll(!all)}>
          <span>{all ? "Show fewer" : `Show all ${uses.length}`}</span><span aria-hidden="true">{all ? "▾" : "▸"}</span>
        </button>
      )}
    </>
  );
}

export function ZoningUses({ subsection, zoning, areas, settled }: {
  subsection?: number; zoning: string; areas?: OfficialAreas | null;
  /** The use picked, when the lot itself settled its answer. The list must not say otherwise. */
  settled?: { use: string; answer: ZoningAnswer } | null;
}) {
  const lot = areas?.lot;
  const groups = useMemo(() => groupUses(zoning, lot, settled), [zoning, lot, settled?.use, settled?.answer.permission]);
  if (!groups) return null;
  const banned = prohibitedBySpecialDistrict(lot);
  return (
    <>
      <KypSubhead subsection={subsection}><span className="lbl">Allowed uses</span><span className="ct">city use table, {zoning}</span></KypSubhead>
      <div data-testid="zoning-uses">
        <UseChips label={`By right · ${groups.byRight.length}`} uses={groups.byRight} first={18} />
        <UseChips label={`Needs special use · ${groups.specialUse.length}`} uses={groups.specialUse} />
        <UseChips label={`Depends on a condition · ${groups.conditional.length}`} uses={groups.conditional} first={9} />
        {banned.map((b) => <UseChips key={b.district} label="Prohibited by the special district" uses={b.listed} />)}
      </div>
    </>
  );
}

export function ZoningSource({ zoning, areas, searchBy, children }: {
  zoning: string; areas?: OfficialAreas | null; searchBy?: string | null; children?: React.ReactNode;
}) {
  const banned = prohibitedBySpecialDistrict(areas?.lot);
  return (
    <><RuleNotice rules={/^(uses|heights|parking|block-606|pilsen|milwaukee|tod-streets|pedestrian|demolition-fee)/} />
    <p className="kyp-src">
      District and lot rules: <Out href={CITY_MAP}>City of Chicago zoning map</Out>{searchBy && <> (search by {searchBy})</>}.{" "}
      {!/^PD/i.test(zoning) && <>
        Uses and limits: <Out href={CODE}>Chicago Zoning Ordinance, Title 17</Out>. Heights: <Out href="https://secondcityzoning.org">Second City Zoning</Out>, which cites the ordinance. Bonuses and overlays can change the base limits.{" "}
        Parking: <Out href={PARKING_LAW}>SO2025-0015577</Out>.{" "}
      </>}
      {banned.map((b) => <span key={b.district}>Prohibited uses: <Out href={b.source}>City Clerk, {b.district}</Out>. </span>)}
      {children}
    </p></>
  );
}
