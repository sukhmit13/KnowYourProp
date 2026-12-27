import React, { useState } from "react";
import { beforeAndAfter, OPENING_LABEL, openingCounts, typesArriving, type AreaOfBusinesses, type NewBusiness, type NewBusinesses, type OpeningKind } from "@shared/newBusinesses";
import { KypSubhead } from "@/components/report/AccordionSection";
import { Long } from "@/components/report/Long";
import { CorridorFilter, CorridorTag, corridorWords, CORRIDOR_SOURCE, isOn, type CorridorPick } from "@/components/report/CorridorFilter";
import { REPORT_SECTION_TITLES } from "@/components/report/sectionRegistry";

type Props = { data?: NewBusinesses; isLoading: boolean; isError: boolean };

const day = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const n = (value: number) => value.toLocaleString("en-US");
const gmaps = (name: string, address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${address}, Chicago, IL`)}`;
const cell = (value: number | null) => value === null ? "—" : n(value);
const KINDS: OpeningKind[] = ["newLocation", "replaced", "unclear"];

function Business({ b }: { b: NewBusiness }) {
  return <article className="kyp-biz-card" data-testid="new-business">
    <div><a className="nm" href={gmaps(b.name, b.address)} target="_blank" rel="noopener noreferrer"><b>{b.name}</b><span className="ext" aria-hidden="true">↗</span></a><span>{b.address}</span></div>
    <span className="kyp-biz-distance">{b.distanceMi.toFixed(2)} mi</span>
    <div className="kyp-biz-cardmeta">
      <span className="kyp-pill ind">{OPENING_LABEL[b.kind]}</span><span>Licensed {day(b.licensed)}</span>
      {b.before && <span>Before: {b.before.name}{b.before.ended ? `, license ended ${day(b.before.ended)}` : ", license not yet expired"}</span>}
      {b.sharedWith > 0 && <span>{n(b.sharedWith)} other{b.sharedWith === 1 ? "" : "s"} licensed at this address</span>}
      {b.movedHere && <span>Moved here</span>}
      <CorridorTag street={b.mainStreet} />
      <span>{b.does.join(", ") || b.licenses.join(", ")}</span>
      <a className="kyp-bbb-search" href={`https://www.bbb.org/search?${new URLSearchParams({ find_text: b.name, find_loc: `${b.address}, Chicago, IL` })}`} target="_blank" rel="noopener noreferrer"
        aria-label={`Search BBB for ${b.name} near ${b.address}; verify the result independently`}>Search BBB ↗</a>
    </div>
  </article>;
}

/** Areas side by side: how many businesses are licensed there, what has opened lately and what kind. */
function Areas({ areas, thisYear }: { areas: AreaOfBusinesses[]; thisYear: number }) {
  const recent = [thisYear - 2, thisYear - 1, thisYear], head = { paddingLeft: 10 };
  const settled = areas[0]?.years.filter((y) => y.licensed !== null).pop()?.year ?? thisYear - 1;
  return <div style={{ overflowX: "auto" }}><table className="kyp-dtab" data-testid="new-businesses-by-area">
    <thead><tr><th>Area</th><th style={head}>Licensed 2019</th><th style={head}>Licensed {settled}</th><th style={head}>Change</th>{recent.map((y) => <th key={y} style={head}>New {y}</th>)}<th style={{ ...head, textAlign: "left" }}>Most common new types since {recent[0]}</th></tr></thead>
    <tbody>{areas.map((a) => {
      const change = beforeAndAfter(a.years), lately = a.years.filter((y) => recent.includes(y.year));
      return <tr key={a.name}><td>{a.name}</td><td>{cell(change?.before ?? null)}</td><td>{cell(change?.after ?? null)}</td><td>{change ? `${change.changePct > 0 ? "+" : ""}${change.changePct}%` : "—"}</td>
        {lately.map((y) => <td key={y.year}>{n(y.newLocation)}</td>)}
        <td style={{ textAlign: "left", paddingLeft: 10, minWidth: 210 }}>{typesArriving(lately).slice(0, 3).map(([type, count]) => `${type} ${n(count)}`).join(", ") || "None"}</td></tr>;
    })}</tbody></table></div>;
}

export function NewBusinessLicensesSection({ data, isLoading, isError }: Props) {
  const [radius, setRadius] = useState<0.5 | 1>(1);
  const [kind, setKind] = useState<OpeningKind | null>(null);
  const [type, setType] = useState<string | null>(null);
  const [corridor, setCorridor] = useState<CorridorPick>(null);

  if (isLoading) return <div className="kyp-biz-loading" aria-live="polite" aria-label={REPORT_SECTION_TITLES.newBusinessLicenses}><span /><span /><span /></div>;
  if (isError || !data) return <p className="kyp-status-empty unknown" role="alert">Business licenses could not be checked.</p>;

  const scope = radius === 1 ? "1 mile" : "½ mile";
  const within = data.businesses.filter((b) => b.distanceMi <= radius);
  const near = within.filter((b) => isOn(b, corridor));
  const listed = `${scope}${corridorWords(corridor)}`;
  const counts = openingCounts(near);
  const ofKind = near.filter((b) => !kind || b.kind === kind);
  const shown = ofKind.filter((b) => !type || b.category === type);
  const types = Array.from(ofKind.reduce((all, b) => all.set(b.category, (all.get(b.category) ?? 0) + 1), new Map<string, number>())).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const existing = data.existing.filter((b) => b.distanceMi <= radius);
  const years = radius === 1 ? data.years.mile : data.years.half;
  const thisYear = Number(data.to.slice(0, 4));
  const most = Math.max(1, ...years.map((y) => y.newLocation));
  const streets = radius === 1 ? data.streets.mile : data.streets.half;
  const hoods = data.neighborhoods, nearby = (hoods?.nearby ?? []).filter((a) => radius === 1 || a.half);
  const arriving = typesArriving(years);
  const last = near.length > 0 ? 3 : 2;

  return <div id="print-section-new-business-licenses" aria-label={REPORT_SECTION_TITLES.newBusinessLicenses}>
    <div className="kyp-segrow"><div className="kyp-seg" role="group" aria-label="Distance from this property">
      {([0.5, 1] as const).map((r) => <button key={r} type="button" className={radius === r ? "on" : ""} aria-pressed={radius === r} onClick={() => setRadius(r)}>{r === 1 ? "1 mile" : "½ mile"}</button>)}
    </div></div>
    <CorridorFilter items={within} pick={corridor} onPick={(pick) => { setCorridor(pick); setKind(null); setType(null); }} />
    <div className="kyp-blocks" data-testid="new-business-counts" aria-live="polite">
      <div className="kyp-block ind"><div className="bv">{n(counts.newLocation)}</div><div><div className="bl">New locations</div><div className="bd">no other business licensed there in the two years before</div></div></div>
      <div className="kyp-block slate"><div className="bv">{n(counts.replaced)}</div><div><div className="bl">Replaced another business</div><div className="bd">took over from one licensed there before</div></div></div>
      <div className="kyp-block slate"><div className="bv">{n(counts.unclear)}</div><div><div className="bl">Shared address</div><div className="bd">others still licensed there, so new or replacement can't be told</div></div></div>
    </div>

    <section aria-label="New businesses">
      <KypSubhead subsection={1}><span className="lbl">New Businesses</span><span className="ct">{shown.length === near.length ? n(near.length) : `${n(shown.length)} of ${n(near.length)}`} in the past 12 months · {listed}</span></KypSubhead>
      {near.length === 0 ? <p className="kyp-emptypanel">None found within {listed}.</p> : <div className="kyp-biz">
        <div className="kyp-biz-filter-row no-print" role="group" aria-label="Filter by what was there before">
          {([null, ...KINDS]).map((k) => <button key={k ?? "all"} type="button" className={`kyp-biz-filter${kind === k ? " active" : ""}`} aria-pressed={kind === k} onClick={() => { setKind(k); setType(null); }}>
            <span>{k ? OPENING_LABEL[k] : "All"}</span><b>{n(k ? counts[k] : counts.total)}</b></button>)}
          {type && <button type="button" className="kyp-biz-filter active" onClick={() => setType(null)}><span>{type}</span><b aria-label="Clear type">×</b></button>}
        </div>
        {shown.length ? <div className="kyp-biz-list"><Long key={`${radius}${kind}${type}${corridor}`} items={shown} noun="businesses">{(b, i) => <Business b={b} key={`${b.name}-${b.address}-${i}`} />}</Long></div> : <p className="kyp-emptypanel">None of this kind within {scope}.</p>}
      </div>}
      {existing.length > 0 && <details className="kyp-disclose"><summary><span className="lbl">Already here, added a license ({n(existing.length)})</span><span className="chv" aria-hidden="true">▾</span></summary>
        <div className="kyp-biz-list"><Long items={existing} noun="businesses">{(b, i) => <article className="kyp-biz-card" key={`${b.name}-${i}`}>
          <div><a className="nm" href={gmaps(b.name, b.address)} target="_blank" rel="noopener noreferrer"><b>{b.name}</b><span className="ext" aria-hidden="true">↗</span></a><span>{b.address}</span></div>
          <span className="kyp-biz-distance">{b.distanceMi.toFixed(2)} mi</span>
          <div className="kyp-biz-cardmeta"><span>Licensed {day(b.licensed)}</span><span>{b.licenses.join(", ")}</span></div>
        </article>}</Long></div></details>}
    </section>

    {near.length > 0 && <section aria-label="By type">
      <KypSubhead subsection={2}><span className="lbl">By Type</span><span className="ct">{kind ? OPENING_LABEL[kind].toLowerCase() : "all new businesses"} · select to filter the list{corridorWords(corridor)}</span></KypSubhead>
      <div className="kyp-biz-mix">{types.map(([label, count]) => <button key={label} type="button" className={`kyp-hbar${type === label ? " active" : ""}`} aria-pressed={type === label} onClick={() => setType(type === label ? null : label)}>
        <span className="hl">{label}</span><span className="htrack"><i className="ind" style={{ width: `${count / types[0][1] * 100}%` }}><b className="hbar-count">{n(count)}</b></i></span></button>)}</div>
      <div style={{ overflowX: "auto" }}><table className="kyp-dtab" data-testid="new-business-types-by-year">
        <thead><tr><th>All newly licensed within {scope}, by year</th>{years.map((y) => <th key={y.year} style={{ paddingLeft: 10 }}>{y.year}</th>)}</tr></thead>
        <tbody>{arriving.map(([label]) => <tr key={label}><td>{label}</td>{years.map((y) => <td key={y.year}>{n(y.types[label] ?? 0)}</td>)}</tr>)}</tbody>
      </table></div>
    </section>}

    <section aria-label="By year">
      <KypSubhead subsection={last}><span className="lbl">By Year</span><span className="ct">{years[0].year} to {thisYear} · {scope}</span></KypSubhead>
      <div className="kyp-charttitle">New locations</div>
      <div className="kyp-biz-mix">{years.map((y) => <div className="kyp-hbar yr" key={y.year}><span className="hl">{y.year}</span><span className="htrack"><i className="ind" style={{ width: `${y.newLocation / most * 100}%` }}><b className="hbar-count">{n(y.newLocation)}</b></i></span></div>)}</div>
      <div style={{ overflowX: "auto" }}><table className="kyp-dtab" data-testid="new-businesses-by-year">
        <thead><tr><th>What</th>{years.map((y) => <th key={y.year} style={{ paddingLeft: 10 }}>{y.year}</th>)}</tr></thead>
        <tbody>
          {KINDS.map((k) => <tr key={k}><td>{OPENING_LABEL[k]}</td>{years.map((y) => <td key={y.year}>{n(y[k])}</td>)}</tr>)}
          <tr><td>Licenses ended, not renewed</td>{years.map((y) => <td key={y.year}>{cell(y.ended)}</td>)}</tr>
          <tr><td>Businesses licensed at year end</td>{years.map((y) => <td key={y.year}>{cell(y.licensed)}</td>)}</tr>
        </tbody>
      </table></div>
    </section>

    <section aria-label="Neighborhood and main streets">
      <KypSubhead subsection={last + 1}><span className="lbl">Neighborhood & Major Corridors</span><span className="ct">2019 to {thisYear} · new = new locations</span></KypSubhead>
      {!hoods ? <><div className="kyp-charttitle">Neighborhood</div><p className="kyp-status-empty unknown">Neighborhood counts could not be loaded.</p></> : <>
        <div className="kyp-charttitle">{hoods.community.name}{hoods.parts.length > 0 ? " and the neighborhoods in it" : ""}</div>
        <Areas areas={[{ name: hoods.parts.length > 0 ? `All of ${hoods.community.name}` : hoods.community.name, years: hoods.community.years }, ...hoods.parts.map((a) => ({ name: a.here ? `${a.name} · this address` : a.name, years: a.years }))]} thisYear={thisYear} />
        {nearby.length > 0 && <details className="kyp-disclose"><summary><span className="lbl">Outside {hoods.community.name}, within {scope} ({n(nearby.length)})</span><span className="chv" aria-hidden="true">▾</span></summary><Areas areas={nearby} thisYear={thisYear} /></details>}
      </>}
      <div className="kyp-charttitle">Major corridors, the part within {scope}</div>
      {streets.length === 0 ? <p className="kyp-emptypanel">No major corridor with 10 or more licensed businesses within {scope}.</p> : <>
        <Areas areas={streets.slice(0, 5)} thisYear={thisYear} />
        {streets.length > 5 && <details className="kyp-disclose"><summary><span className="lbl">Other major corridors within {scope} ({n(streets.length - 5)})</span><span className="chv" aria-hidden="true">▾</span></summary><Areas areas={streets.slice(5)} thisYear={thisYear} /></details>}
      </>}
    </section>

    <div className="kyp-src">
      <p>Describes businesses within {scope}, not this address. A business is new on the day its first City license at that address starts, which is not always the day it opens. Renewals, and a business changing its license account, never count as new. {thisYear} runs through {day(data.to)}.</p>
      <p>A replacement is one that took over the same suite, followed a business whose license had ended, or is the same type as the only other business there, which has taken out no license since. Renewals are often late, so endings are counted once a license is six months past due; — means that year is not settled yet.</p>
      <p>Neighborhoods and community areas follow the City's two maps and are counted whole, not only the part within {scope}. The City calls its neighborhood lines approximate and the names unofficial. "Rest of" is what is left of a community area outside its named neighborhoods.{data.neighborhoods ? ` They are recounted weekly, last on ${day(data.neighborhoods.checkedAt.slice(0, 10))}.` : ""} Licensed counts are at the end of the year. Types count every newly licensed business, replacements included.</p>
      <p>Left out: home businesses, pop-ups, event and street vendors, vehicle licenses and shared-kitchen users. Businesses that need no City license do not appear. Google and BBB links are searches, not verified matches.</p>
      <p>Sources: City of Chicago Business Licenses, neighborhood, community area and street maps, checked {day(data.checkedAt.slice(0, 10))}. {CORRIDOR_SOURCE}</p>
    </div>
  </div>;
}
