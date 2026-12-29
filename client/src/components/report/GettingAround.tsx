import React from "react";
import { lengthText, often, parkingText, PARKING_GAP, runText, travelText, walkMinutes, type Divvy, type GettingAround, type RouteRides } from "@shared/gettingAround";
import { listingParkingSource, listingParkingText, type ListingParking } from "@shared/listingParking";
import { mapsSearch } from "@shared/mapLink";
import { Long } from "./Long";
import { MapLink } from "./MapLink";

type Asked = { data?: GettingAround; isLoading: boolean };
const wait = "Checking the City and CTA records…", failed = (what: string) => `${what} could not be checked right now.`;
const Say = ({ children }: { children: React.ReactNode }) => <p className="kyp-hsum">{children}</p>;
const Fact = ({ label, value, note, wide }: { label: string; value: React.ReactNode; note?: React.ReactNode; wide?: boolean }) => (
  <div className={`kyp-fact${wide ? " wide" : ""}`}><div className="kyp-fl">{label}</div><div className="kyp-fv">{value}</div>{note && <div className="kyp-fs">{note}</div>}</div>
);

/** What the listing says about parking, the garage on the County record, permit parking on the block, and which way the street runs. */
export function StreetParking({ asked: { data, isLoading }, garage, listing, ad }: { asked: Asked; garage: string | null; listing?: ListingParking | null; ad?: { text: string; note: string } | null }) {
  const street = data?.street, parking = data?.parking, missed = data?.missed ?? [];
  const run = street && runText(street);
  return <>
    <div className="kyp-facts bold" data-testid="street-parking">
      {listing && <Fact label="Parking in the listing" wide value={listingParkingText(listing)} note={listingParkingSource(listing)} />}
      {ad && <Fact label="Parking in the rental ad" wide value={ad.text} note={ad.note} />}
      <Fact label="Street parking" wide value={parking ? parkingText(parking) : isLoading ? wait : failed("Permit parking")} note={parking && PARKING_GAP} />
      {garage && <Fact label="Garage" value={garage} note="County record. It doesn't say who may use it." />}
      {street && <Fact label="Direction" wide={!garage} value={travelText(street)} note={<>{street.between.every(Boolean) ? `Between ${street.between.join(" and ")}` : "On this block"}, {lengthText(street.blockFt)}</>} />}
    </div>
    {run && <Say>{run}</Say>}
    {!isLoading && !street && <Say>{missed.includes("the street map") || !data ? failed("The street's direction") : "This address isn't on the City's street map, so its direction isn't shown."}</Say>}
  </>;
}

/** What people ask about first is never left behind "Show more". */
const ALWAYS = ["The Loop", "O'Hare Airport", "Midway Airport"];
function RouteCard({ route }: { route: RouteRides }) {
  const shown = (t: RouteRides["to"][number], i: number) => i < 4 || ALWAYS.includes(t.place);
  const near = route.to.filter(shown), rest = route.to.filter((t, i) => !shown(t, i));
  return (
    <div data-testid="ride-route" style={{ marginBottom: 18 }}>
      <div className="kyp-title" style={{ fontSize: 15, marginBottom: 2 }}>{route.route}</div>
      <p className="kyp-hsum">From <MapLink at={[`${route.stop} ${route.agency === "Metra" ? "Metra station" : route.kind === "rail" ? "CTA station" : "bus stop"}, Chicago`]}>{route.stop}</MapLink>, about a {walkMinutes(route.miles)} minute walk. {often(route).replace(/^./, (c) => c.toUpperCase())}{route.everyRush && route.everyMidday ? `, and about every ${route.everyRush} at rush hour` : ""}.</p>
      <table className="kyp-dtab">
        <thead><tr><th>To</th><th style={{ width: 90 }}>Midday</th><th style={{ width: 90 }}>Rush hour</th></tr></thead>
        <tbody>{near.map((t) => <Ride key={t.place} t={t} />)}{rest.length > 0 && <More rides={rest} />}</tbody>
      </table>
    </div>
  );
}
const Ride = ({ t }: { t: RouteRides["to"][number] }) => <tr><td>{t.place}<span className="why">{t.at}</span></td><td><b>{t.midday} min</b></td><td>{t.rush == null ? "—" : `${t.rush} min`}</td></tr>;
/** The other places on a route, opened on request. Print always gets them. */
function More({ rides }: { rides: RouteRides["to"] }) {
  const [open, setOpen] = React.useState(false);
  return <>
    {rides.map((t) => <tr key={t.place} className={open ? undefined : "hidden print:table-row"}><td>{t.place}<span className="why">{t.at}</span></td><td><b>{t.midday} min</b></td><td>{t.rush == null ? "—" : `${t.rush} min`}</td></tr>)}
    <tr className="no-print"><td colSpan={3}><button type="button" className="kyp-morelink" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Show fewer ↑" : `Show ${rides.length} more ${rides.length === 1 ? "place" : "places"} →`}</button></td></tr>
  </>;
}

export function RideTimes({ asked: { data, isLoading } }: { asked: Asked }) {
  const rides = data?.rides;
  if (!rides) return <Say>{isLoading ? wait : failed("Ride times")}</Say>;
  if (!rides.routes.length) return <Say>No scheduled bus stop within ½ mile or train station within 1 mile.</Say>;
  return <>
    <Long items={rides.routes} noun="routes">{(route) => <RouteCard key={`${route.agency}${route.route}`} route={route} />}</Long>
    <p className="kyp-cap">Scheduled minutes on board on a normal weekday, to the first stop in each neighborhood, without a transfer. The walk and the wait are extra. Midday is 10 am to 4 pm and rush hour is 7 to 9 am.</p>
  </>;
}

export function DivvyStations({ asked: { data, isLoading } }: { asked: Asked }) {
  const divvy: Divvy | null | undefined = data?.divvy;
  if (!divvy) return <Say>{isLoading ? wait : failed("Divvy stations")}</Say>;
  if (!divvy.half) return <Say>No Divvy station within ½ mile.</Say>;
  return <>
    <div className="kyp-blocks">
      <div className="kyp-block ind"><div className="bv">{divvy.quarter}</div><div className="bl">Stations within ¼ mile</div><div className="bd">{divvy.quarterDocks} docks</div></div>
      <div className="kyp-block slate"><div className="bv">{divvy.half}</div><div className="bl">Stations within ½ mile</div></div>
    </div>
    <Long items={divvy.nearest} noun="stations">{(s) => (
      <div className="kyp-row" key={`${s.name}${s.lat}`} data-testid="divvy-station">
        <span><a className="kyp-maplk" href={mapsSearch(`${s.lat},${s.lon}`)} target="_blank" rel="noopener noreferrer">{s.name}</a></span>
        <span className="kyp-rd">{s.docks} docks · {s.miles.toFixed(2)} mi</span>
      </div>
    )}</Long>
  </>;
}

const Src = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noopener noreferrer" className="underline">{children}</a>;
export function GettingAroundSources({ data }: { data?: GettingAround }) {
  if (!data) return null;
  return <> Ride times: every trip in the <Src href="https://www.transitchicago.com/developers/gtfs/">CTA</Src> and <Src href="https://metra.com/developers">Metra</Src> schedules{data.rides && <> for {new Date(`${data.rides.serviceDay}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</>}, read again every month. <Src href="https://data.cityofchicago.org/d/bbyy-e7gq">Divvy stations</Src>, <Src href="https://data.cityofchicago.org/d/pr57-gg9e">street direction</Src> and <Src href="https://data.cityofchicago.org/d/u9xt-hiju">permit parking</Src>: City of Chicago, checked again every two weeks.</>;
}
