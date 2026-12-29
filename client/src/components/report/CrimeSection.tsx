import { useState } from "react";
import { KypSubhead } from "./AccordionSection";
import { comparedWithAreas, comparedWithBusStops, comparedWithStations, type AreaCrime, type BusCount, type CrimeGroup, type CrimeTally, type CtaCrime, type NearbyCrime } from "@shared/crime";
import { Long } from "./Long";

const day = (value: string, options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }) =>
  new Date(`${value}T12:00:00Z`).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
const COLOR: Record<CrimeGroup, string> = { violent: "red", property: "ind", other: "" };
const LEGEND: [string, string][] = [["Violent", "var(--kyp-bad)"], ["Property", "var(--kyp-indigoL)"], ["Other", "var(--kyp-muted)"]];
const change = (percent: number | null, since: string) =>
  percent == null ? "" : percent === 0 ? ` · same as ${since}` : ` · ${percent < 0 ? "down" : "up"} ${Math.abs(percent)}% from ${since}`;

function Breakdown({ tally, where }: { tally: CrimeTally; where: string }) {
  if (!tally.total) return <p className="kyp-hsum">The City's file has no reports {where}. It covers Chicago only.</p>;
  const most = Math.max(...tally.types.map((t) => t.count)), violent = tally.types.filter((t) => t.group === "violent");
  return <>
    <div className="kyp-hsum" style={{ marginBottom: 12 }}>
      <b>{tally.violent.toLocaleString()} violent</b>{violent.length > 0 && ` (${violent.map((t) => `${t.count} ${t.type.toLowerCase()}`).join(", ")})`}, <b>{tally.property.toLocaleString()} property</b> and <b>{tally.other.toLocaleString()} other</b>.
    </div>
    <div className="kyp-charttitle">By type · {where}</div>
    <div className="kyp-leg">{LEGEND.map(([name, color]) => <span className="kyp-lg" key={name}><span className="ln" style={{ background: color }} />{name}</span>)}</div>
    <Long key={where} items={tally.types} noun="types">{({ type, group, count }) => (
      <div className="kyp-hbar" key={type}>
        <span className="hl"><span className={`tick ${COLOR[group]}`} />{type}</span>
        <span className="htrack"><i className={COLOR[group]} style={{ width: `${(count / most) * 100}%` }}><b className="hbar-count">{count}</b></i></span>
      </div>
    )}</Long>
  </>;
}

const month = (value: string) => new Date(`${value}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const reports = (c: BusCount) => `${c.total.toLocaleString()} ${c.total === 1 ? "report" : "reports"}${c.total ? ` (${c.violent} violent, ${c.property} property, ${c.total - c.violent - c.property} other)` : ""}`;
function AtStations({ cta }: { cta: CtaCrime }) {
  // Room to the right, so the label for all stations is never cut off.
  const most = 1.2 * Math.max(...cta.stations.map((s) => s.perMillion ?? 0), cta.city?.perMillion ?? 0, 1);
  return <>
    {cta.stations.length === 0 && <p className="kyp-hsum">No “L” station in Chicago within a mile.</p>}
    {cta.stations.map((s) => (
      <div className="kyp-cmp" key={`${s.name}${s.miles}`} data-testid="crime-station">
        <div className="kyp-cmptop"><span className="kyp-cmplab">{s.name} · {s.lines.join(", ")}</span><span className="kyp-pill ctx">{comparedWithStations(s) ?? `${s.miles} mi`}</span></div>
        {s.perMillion != null && cta.city && <div className="kyp-track">
          <div className="fill" style={{ width: `${s.perMillion / most * 100}%`, background: "var(--kyp-slate)" }} />
          <div className="tick" style={{ left: `${cta.city.perMillion / most * 100}%` }}><span className="tlab">All stations</span></div>
        </div>}
        <div className="kyp-cap">{s.miles} mi · <b>{s.total.toLocaleString()} {s.total === 1 ? "report" : "reports"}</b>{s.total > 0 && ` (${s.violent} violent, ${s.property} property, ${s.total - s.violent - s.property} other; ${s.onTrains} on trains)`}
          {s.perMillion != null && s.riders != null ? <> · <b>{s.perMillion} per million riders</b>{cta.city && ` · all ${cta.city.stations} stations ${cta.city.perMillion}`} · {s.riders.toLocaleString()} riders</> : " · no rate, because a full year of riders isn’t published"}</div>
      </div>
    ))}
    {cta.bus ? <div className="kyp-cmp" data-testid="crime-bus">
      <div className="kyp-cmptop"><span className="kyp-cmplab">Buses &amp; bus stops</span><span className="kyp-pill ctx">within ¼ mi</span></div>
      <div className="kyp-cap">At bus stops: <b>{reports(cta.bus.atStops)}</b> · On buses: <b>{reports(cta.bus.onBuses)}</b>
      {cta.bus.blocks.length > 0 && <><br />Recorded on: {cta.bus.blocks.map((b) => `${b.block} (${[b.atStops && `${b.atStops} at a stop`, b.onBuses && `${b.onBuses} on a bus`].filter(Boolean).join(", ")})`).join("; ")}</>}
      {cta.bus.compared && <><br />{comparedWithBusStops(cta.bus)}.</>}</div>
    </div> : <p className="kyp-hsum">At bus stops within a quarter mile: <b>{cta.busStops.toLocaleString()} {cta.busStops === 1 ? "report" : "reports"}</b>.</p>}
  </>;
}

/** Data only: a crime rate has no published good or bad cut-off, so nothing here is green or red for being low or high. */
export function CrimeSection({ nearby, area, communityArea, loadingNearby, loadingArea }: {
  nearby?: NearbyCrime | null; area?: AreaCrime | null; communityArea?: string | null; loadingNearby: boolean; loadingArea: boolean;
}) {
  const [onBlock, setOnBlock] = useState(false);
  const block = nearby?.block, showBlock = onBlock && !!block;
  const cards = nearby ? [
    ...(block ? [{ id: "block", on: showBlock, pick: true, count: block.total, label: "On this block", note: block.name }] : []),
    { id: "quarter", on: !showBlock, pick: false, count: nearby.quarterMile.total, label: "Within a quarter mile", note: "this block included" },
  ] : [];
  const most = area ? Math.max(...area.years.map((y) => y.count), 1) : 1;
  return (
    <div className="kyp-sec"><div className="kyp-content">
      <div id="crime-breakdown">
        <KypSubhead subsection={1}><span className="lbl">Around this address</span>{nearby && <span className="ct">{day(nearby.from)} – {day(nearby.to)}</span>}<span className="rule" /></KypSubhead>
        {nearby ? <>
          <div style={{ display: "grid", gridTemplateColumns: block ? "1fr 1fr" : "1fr", gap: 12, marginBottom: 6 }}>
            {cards.map((c) => (
              <button type="button" key={c.id} className="kyp-block count slate" data-testid={`crime-${c.id}`} aria-pressed={c.on} onClick={() => setOnBlock(c.pick)}
                style={{ cursor: "pointer", border: "none", textAlign: "left", font: "inherit" }}>
                <div className="bv">{c.count.toLocaleString()}</div><div><div className="bl">{c.label}</div><div className="bd">{c.note}</div></div>
              </button>
            ))}
          </div>
          <Breakdown tally={showBlock ? block! : nearby.quarterMile} where={showBlock ? `on the ${block!.name}` : "within a quarter mile"} />
        </> : <p className="kyp-hsum">{loadingNearby ? "Loading crime reports…" : "Crime reports around this address could not be checked."}</p>}
      </div>

      <div id="crime-area-ranking" data-testid="crime-area-ranking">
        <KypSubhead subsection={2}><span className="lbl">{area?.communityArea ?? communityArea ?? "Community area"} community area</span>{area && <span className="ct">12 months ending {day(area.to)}</span>}<span className="rule" /></KypSubhead>
        {area ? <>
          {([["Violent crime", area.violent], ["Property crime", area.property]] as const).map(([label, d]) => (
            <div className="kyp-cmp" key={label}>
              <div className="kyp-cmptop"><span className="kyp-cmplab">{label} rate</span><span className="kyp-pill ctx">{comparedWithAreas(d)}</span></div>
              <div className="kyp-track">
                <div className="fill" style={{ width: `${d.lowerThanPercent}%`, background: "var(--kyp-slate)" }} />
                <div className="tick" style={{ left: "50%" }}><span className="tlab">City median</span></div>
              </div>
              <div className="kyp-cap"><b>{d.per1000} per 1,000 residents</b> · Chicago {d.cityPer1000}{change(d.sinceLastYear, "a year earlier")}{change(d.since2019, "2019")}</div>
            </div>
          ))}
          <div className="kyp-ytrend">
            <div className="yttop"><span className="kyp-charttitle" style={{ margin: 0 }}>All reports · 12 months ending {day(area.to, { month: "long" })} of each year</span></div>
            <div className="ytbars" style={{ gap: 5 }}>
              {area.years.map((y, i) => (
                <div key={y.to} className={`kyp-ytcol${i === area.years.length - 1 ? " cur" : ""}`}>
                  <span className="v" style={{ fontSize: 10, color: "var(--kyp-ink2)" }}>{y.count.toLocaleString()}</span>
                  <span className="bar" style={{ height: Math.round((y.count / most) * 66), flex: "none", background: "var(--kyp-slate)" }} />
                  <span className="yr">{y.to.slice(0, 4)}</span>
                </div>
              ))}
            </div>
          </div>
        </> : <p className="kyp-hsum">{loadingArea ? "Loading community area figures…" : "Community area figures could not be checked."}</p>}
      </div>
      {nearby && <div id="crime-cta" data-testid="crime-cta">
        <KypSubhead subsection={3}><span className="lbl">CTA stops, trains &amp; buses</span><span className="rule" /></KypSubhead>
        {nearby.cta ? <AtStations cta={nearby.cta} /> : <p className="kyp-hsum">Reports at CTA stops could not be checked.</p>}
      </div>}
      <div className="kyp-src">
        Violent and property follow the FBI code the City gives each report; simple assault and battery are in neither, so they count as other. Reports can be preliminary and may change. The City shows the block, not the house number, and leaves out the latest seven days.
        {area && <> Rates divide by residents, so areas with many visitors, such as the Loop, run high. They compare {area.areas} community areas.</>}{nearby?.cta && <> CTA reports are already part of the counts above, not extra. A station gets the reports the City marks as station, platform or train and places within 250 meters of it. A train or bus report may have happened elsewhere on the ride. The City gives the block, not the stop or the bus route. Bus figures are counts, not rates, because the City doesn’t publish current riders by stop. The City has no separate label for Metra.{nearby.cta.ridersTo && ` Riders are people entering in the 12 months to ${month(nearby.cta.ridersTo)}.`}</>} Sources: City of Chicago, <a href="https://data.cityofchicago.org/Public-Safety/Crimes-One-year-prior-to-present/x2n5-8w5q" target="_blank" rel="noopener noreferrer">crimes, last year</a> and <a href="https://data.cityofchicago.org/Public-Safety/Crimes-2001-to-Present/ijzp-q8t2" target="_blank" rel="noopener noreferrer">crimes since 2001</a>{area && <>; population, U.S. Census Bureau, American Community Survey, {area.populationYear - 4}–{area.populationYear}</>}.
      </div>
    </div></div>
  );
}
