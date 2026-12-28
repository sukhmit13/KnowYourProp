import React from "react";
import { expresswayName, milesText, PLACE_LABEL, railroadName, stadiumName, trailName, type LTracks, type RailTracks, type ParcelSurroundings, type PlacesNearby, type VacantAddress, type VacantBuildings } from "@shared/whatsNearby";
import { comparedWithHomes, reportedHere, surgeLine, topicLabel, type NearbyRequests } from "@shared/serviceRequests";
import { KypSubhead } from "@/components/report/AccordionSection";
import { Long } from "@/components/report/Long";
import { REPORT_SECTION_TITLES } from "@/components/report/sectionRegistry";

interface Lookup<T> { data?: T | null; isLoading: boolean; isError: boolean }
type Props = { places: Lookup<PlacesNearby>; vacant: Lookup<VacantBuildings>; requests: Lookup<NearbyRequests>; surroundings: Lookup<ParcelSurroundings>; hasPin: boolean;
  /** Restaurants, murals, landmarks and galleries: five numbered parts, given how many come before them. */
  culture?: (before: number) => React.ReactNode };

const n = (value: number) => value.toLocaleString("en-US");
const day = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const gmaps = (...words: (string | null)[]) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([...words.filter(Boolean), "Chicago, IL"].join(", "))}`;
const addressCase = (address: string) => address.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const Loading = () => <div className="kyp-biz-loading" aria-live="polite" aria-label="Loading"><span /><span /></div>;
const left = { textAlign: "left", paddingLeft: 10 } as const, pad = { paddingLeft: 10 };

function Places({ data }: { data: PlacesNearby }) {
  return <>
    <div className="kyp-biz kyp-biz-list">{data.places.map((p) => <article className="kyp-biz-card" key={p.kind} data-testid={`nearest-${p.kind}`}>
      <div><a className="nm" href={p.kind === "bikeRoute" ? gmaps(p.address) : gmaps(p.name, p.address)} target="_blank" rel="noopener noreferrer"><b>{p.kind === "bikeRoute" ? `${p.address ?? ""} ${p.name.toLowerCase()}`.trim() : p.name}</b><span className="ext" aria-hidden="true">↗</span></a>{p.address && p.kind !== "bikeRoute" && <span>{p.address}</span>}</div>
      <span className="kyp-biz-distance">{p.miles === 0 ? "Here" : milesText(p.miles)}</span>
      <div className="kyp-biz-cardmeta"><span className="kyp-pill ind">{PLACE_LABEL[p.kind]}</span>{p.detail && <span>{p.detail}</span>}</div>
    </article>)}</div>
    {data.unread.length > 0 && <p className="kyp-status-empty unknown">Could not be checked: {data.unread.map((kind) => PLACE_LABEL[kind].toLowerCase()).join(", ")}.</p>}
  </>;
}

/** What the Assessor records around the parcel. Each line keeps its own year, because the County does not update them together. */
function Surroundings({ d, tracks, rail }: { d: ParcelSurroundings | null; tracks?: LTracks | null; rail?: RailTracks | null }) {
  const far = (feet: number) => milesText(feet / 5280), trail = d?.bikeTrail && trailName(...d.bikeTrail.names);
  const rows: [string, string, string, string][] = [];
  if (tracks?.above) rows.push(["“L” tracks above ground", tracks.above.lines, far(tracks.above.distanceFt), tracks.dataYear]);
  if (tracks?.subway) rows.push(["“L” subway tunnel", tracks.subway.lines, far(tracks.subway.distanceFt), tracks.dataYear]);
  if (rail?.commuter) rows.push([rail.commuter.lines.join() === "South Shore Line" ? "Commuter train tracks" : "Metra tracks", rail.commuter.lines.join(", "), far(rail.commuter.distanceFt), rail.dataYear]);
  if (rail?.other) rows.push(["Other railroad tracks", [rail.other.owner, rail.other.kind].filter(Boolean).join(", "), far(rail.other.distanceFt), rail.dataYear]);
  // The County's single closest railroad, which can be the same "L" tracks again, is only for when the railroad map is missing.
  if (!rail && d?.railroad && !(tracks && d.railroad.name === "CTA")) rows.push(["Railroad tracks", railroadName(d.railroad.name) ?? "Owner not on file", far(d.railroad.distanceFt), d.railroad.dataYear]);
  if (d?.highway) rows.push(["Expressway or ramp", `${expresswayName(d.highway.name)}${d.highway.dailyTraffic > 0 ? ` · ${n(Math.round(d.highway.dailyTraffic))} vehicles a day` : ""}`, far(d.highway.distanceFt), d.highway.dataYear]);
  if (d?.lakeMichigan) rows.push(["Lake Michigan", "", far(d.lakeMichigan.distanceFt), d.lakeMichigan.dataYear]);
  if (d?.bikeTrail) rows.push(["Off-street bike trail", trail ?? "", far(d.bikeTrail.distanceFt), d.bikeTrail.dataYear]);
  if (d?.stadium) rows.push(["Stadium or arena", stadiumName(d.stadium.name), far(d.stadium.distanceFt), d.stadium.dataYear]);
  if (d?.vacantLand) rows.push(["Vacant lot", `PIN ${d.vacantLand.nearestPin.replace(/^(\d{2})(\d{2})(\d{3})(\d{3}).*$/, "$1-$2-$3-$4")}`, far(d.vacantLand.distanceFt), d.vacantLand.dataYear]);
  if (d?.foreclosures) rows.push(["Foreclosures within ½ mile, five years", d.foreclosures.per1000Pins == null ? "" : `${d.foreclosures.per1000Pins.toFixed(1)} for every 1,000 parcels`, n(d.foreclosures.count), d.foreclosures.dataYear]);
  if (d?.airportNoise != null) rows.push(["Airport noise, modeled", "average day and night level", `${d.airportNoise.toFixed(0)} decibels`, d.dataYear]);
  return <div style={{ overflowX: "auto" }}><table className="kyp-dtab" data-testid="surroundings">
    <thead><tr><th>What</th><th style={left}>Detail</th><th style={pad}>Distance or amount</th><th style={pad}>Data from</th></tr></thead>
    <tbody>{rows.map(([what, detail, amount, year]) => <tr key={what}><td>{what}</td><td style={left}>{detail || "—"}</td><td style={pad}>{amount}</td><td style={pad}>{year}</td></tr>)}</tbody>
  </table></div>;
}

const NOTICE: Record<string, string> = { OPEN: "open", COMPLIED: "complied", "NO ENTRY": "inspector could not get in" };
const Building = ({ b }: { b: VacantAddress }) => <article className="kyp-biz-card" data-testid="vacant-building">
  <div><a className="nm" href={gmaps(b.address)} target="_blank" rel="noopener noreferrer"><b>{addressCase(b.address)}</b><span className="ext" aria-hidden="true">↗</span></a></div>
  <span className="kyp-biz-distance">{milesText(b.miles)}</span>
  <div className="kyp-biz-cardmeta">
    {b.lastReported && <span>Reported to 311 {b.reports === 1 ? "" : `${b.reports} times, last `}{day(b.lastReported)}, request {b.open ? "still open" : "closed"}</span>}
    {b.cited && <span>City notice to register or secure it {day(b.cited.date)}{b.cited.status ? `, ${NOTICE[b.cited.status] ?? b.cited.status.toLowerCase()}` : ""}</span>}
  </div>
</article>;

function Vacant({ d }: { d: VacantBuildings }) {
  return <>
    {d.current.length === 0 ? <p className="kyp-emptypanel">None reported in the past 12 months or cited in the past 24 within ½ mile.</p>
      : <div className="kyp-biz kyp-biz-list"><Long items={d.current} noun="buildings">{(b) => <Building b={b} key={b.address} />}</Long></div>}
    <div className="kyp-charttitle">Addresses reported to 311 as vacant, within ½ mile</div>
    <div style={{ overflowX: "auto" }}><table className="kyp-dtab" data-testid="vacant-by-year">
      <thead><tr><th>What</th>{d.years.map((y) => <th key={y.year} style={pad}>{y.year}</th>)}</tr></thead>
      <tbody><tr><td>Addresses</td>{d.years.map((y) => <td key={y.year}>{n(y.addresses)}</td>)}</tr></tbody>
    </table></div>
    {d.earlier.length > 0 && <details className="kyp-disclose"><summary><span className="lbl">Older City notices, since 2019 ({n(d.earlier.length)})</span><span className="chv" aria-hidden="true">▾</span></summary>
      <div className="kyp-biz kyp-biz-list"><Long items={d.earlier} noun="buildings">{(b) => <Building b={b} key={b.address} />}</Long></div></details>}
    {d.lenderFines.length > 0 && <details className="kyp-disclose"><summary><span className="lbl">Fines on vacant buildings owned by lenders, since 2011 ({n(d.lenderFines.length)})</span><span className="chv" aria-hidden="true">▾</span></summary>
      <div className="kyp-biz kyp-biz-list"><Long items={d.lenderFines} noun="buildings">{(f) => <article className="kyp-biz-card" key={f.address}>
        <div><a className="nm" href={gmaps(f.address)} target="_blank" rel="noopener noreferrer"><b>{addressCase(f.address)}</b><span className="ext" aria-hidden="true">↗</span></a><span>{f.owner}</span></div>
        <span className="kyp-biz-distance">{milesText(f.miles)}</span>
        <div className="kyp-biz-cardmeta"><span>{n(f.violations)} violation{f.violations === 1 ? "" : "s"}{f.last ? `, last ${day(f.last)}` : ""}</span>{f.due > 0 && <span>${n(Math.round(f.due))} still due</span>}</div>
      </article>}</Long></div></details>}
  </>;
}

/** Counts of addresses, never calls, and never a neighbor's address. */
function Requests({ d }: { d: NearbyRequests }) {
  const surge = surgeLine(d), here = reportedHere(d), all = comparedWithHomes(d.basement.compared);
  return <>
    <p className="kyp-hsum" data-testid="requests-here"><b>At this address, since 2019:</b> {here.length === 0 ? "nothing on file." : here.map((r) => <span key={r.id} style={{ display: "block" }}>{r.label}: {r.text}</span>)}</p>
    <div className="kyp-charttitle">Different addresses with a report, past 12 months</div>
    <div style={{ overflowX: "auto" }}><table className="kyp-dtab" data-testid="requests-nearby">
      <thead><tr><th>What</th>{d.blockName && <th style={pad}>This block</th>}<th style={pad}>Within ¼ mile</th>{d.sample && <th style={pad}>Compared with Chicago homes</th>}</tr></thead>
      <tbody>{d.topics.map((t) => <tr key={t.id}><td>{topicLabel(t.id)}</td>{d.blockName && <td style={pad}>{n(t.block ?? 0)}</td>}<td style={pad}>{n(t.near)}</td>{d.sample && <td style={pad}>{comparedWithHomes(t.compared) ?? "—"}</td>}</tr>)}</tbody>
    </table></div>
    <div className="kyp-charttitle">Different addresses within ¼ mile, by year</div>
    <div style={{ overflowX: "auto" }}><table className="kyp-dtab" data-testid="requests-by-year">
      <thead><tr><th>What</th>{d.years.map((y) => <th key={y} style={pad}>{y}</th>)}</tr></thead>
      <tbody>{d.topics.map((t) => <tr key={t.id}><td>{topicLabel(t.id)}</td>{t.byYear.map((count, i) => <td key={d.years[i]} style={pad}>{n(count)}</td>)}</tr>)}</tbody>
    </table></div>
    {d.basement.near > 0 && <p className="kyp-hsum" data-testid="basement-since-2019"><b>Water in the basement since 2019:</b> {n(d.basement.near)} address{d.basement.near === 1 ? "" : "es"}{all && `, ${all === "about typical" ? "about typical for a Chicago home" : `${all} of Chicago homes have around them`}`}.{surge && ` ${surge}`}</p>}
  </>;
}

export function WhatsNearbySection({ places, vacant, requests, surroundings, hasPin, culture }: Props) {
  const after = culture ? 6 : 1;
  const v = vacant.data, p = places.data, r = requests.data;
  return <div id="print-section-proximity-details" aria-label={REPORT_SECTION_TITLES.proximity}>
    <section aria-label="Closest places">
      <KypSubhead subsection={1}><span className="lbl">Closest Places</span><span className="ct">the nearest of each</span></KypSubhead>
      {places.isLoading ? <Loading /> : p ? <Places data={p} /> : <p className="kyp-status-empty unknown">Nearby places could not be checked.</p>}
    </section>
    {culture?.(1)}
    <section aria-label="Surroundings">
      <KypSubhead subsection={after + 1}><span className="lbl">Surroundings</span><span className="ct">measured from the parcel</span></KypSubhead>
      {surroundings.isLoading ? <Loading /> : surroundings.data || p?.tracks || p?.rail ? <><Surroundings d={surroundings.data ?? null} tracks={p?.tracks} rail={p?.rail} />{surroundings.isError && <p className="kyp-status-empty unknown">The County's record could not be checked.</p>}</>
        : surroundings.isError ? <p className="kyp-status-empty unknown">The County's record could not be checked.</p>
        : <p className="kyp-emptypanel">{hasPin ? "The County has no record of this parcel's surroundings." : "Shown once the property's PIN is confirmed."}</p>}
    </section>
    <section aria-label="Vacant buildings">
      <KypSubhead subsection={after + 2}><span className="lbl">Vacant Buildings</span><span className="ct">{v ? `${n(v.current.length)} reported or cited lately · ` : ""}½ mile</span></KypSubhead>
      {vacant.isLoading ? <Loading /> : v ? <Vacant d={v} /> : <p className="kyp-status-empty unknown">Vacant building reports could not be checked.</p>}
    </section>
    <section aria-label="311 reports">
      <KypSubhead subsection={after + 3}><span className="lbl">Flooding, Sewers, Rats & Dumping</span><span className="ct">reported to 311 · ¼ mile</span></KypSubhead>
      {requests.isLoading ? <Loading /> : r ? <Requests d={r} /> : <p className="kyp-status-empty unknown">311 reports could not be checked.</p>}
    </section>
    <div className="kyp-src">
      <p>All distances are straight lines, not walking routes. Parks and bike routes are measured to their nearest edge. Names link to a Google search, not a verified match.</p>
      <p>Supermarkets are stores that accept SNAP and that the U.S. Department of Agriculture classes as a supermarket or super store, so smaller groceries are not counted. Hospitals are general hospitals that Medicare lists as open with their own emergency department. Trade and beauty schools are left out of colleges.</p>
      <p>A 311 report is a resident saying a building looks vacant. A closed request means the City handled it, not that the building is occupied. A City notice comes from an inspector. Lists show reports from the past 12 months and notices from the past 24.</p>
      <p>Flooding, sewer, rat and dumping counts are only what people reported, so few reports doesn't mean a block stays dry. Many people pump out a basement without calling, and a report isn't a City finding. Each address counts once however often someone called, and canceled requests are left out.{r?.sample ? ` The comparison counts the same reports around ${n(r.sample)} homes spread across Chicago, and doesn't adjust for how many homes are close by.` : ""} Illinois has <a href="https://www.ilga.gov/legislation/ilcs/documents/076500770K35.htm" target="_blank" rel="noopener noreferrer">sellers of one- to four-unit homes</a> answer a basement flooding question, and has <a href="https://www.ilga.gov/legislation/ilcs/documents/076507050K25.htm" target="_blank" rel="noopener noreferrer">landlords of garden, basement and first-floor units</a> disclose flooding from the past 10 years.</p>
      <p>Foreclosure counts reach the County late, so the newest months are incomplete. Airport noise is the County's model for O'Hare and Midway, not a measurement: 50 is its starting level for a quiet area, and federal guidelines treat 65 and up as unsuited to homes without soundproofing. “L” track distances come from the City's track map. Tracks marked above ground include stretches at street level. Metra and other railroad tracks come from the Federal Railroad Administration’s map, and the line names from Metra’s own routes. Freight trains can share Metra tracks. Abandoned and out-of-service tracks are left out. No published noise figure is accurate for one address, so visit when trains are running. A year under "Data from" is the year the County last updated that item.</p>
      <p>Sources: Chicago Park District, Chicago Public Library and City of Chicago bike route and “L” track maps, U.S. Department of Agriculture, Centers for Medicare & Medicaid Services and U.S. Department of Education{p?.checkedAt ? `, checked ${day(p.checkedAt)}` : ""}; <a href="https://www.arcgis.com/home/item.html?id=e143f436d4774402aa8cca1e663b1d24" target="_blank" rel="noopener noreferrer">Federal Railroad Administration</a> rail map; Metra schedule file; Cook County Assessor{surroundings.data ? `, ${surroundings.data.dataYear} file` : ""}; City of Chicago <a href="https://data.cityofchicago.org/d/v6vf-nfxy" target="_blank" rel="noopener noreferrer">311 requests</a>, building violations and vacant building fines{v ? `, checked ${day(v.checkedAt)}` : ""}.</p>
    </div>
  </div>;
}
