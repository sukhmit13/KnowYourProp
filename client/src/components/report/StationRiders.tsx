import React from "react";
import { MapLink } from "./MapLink";

type Stop = { stopName: string; stationId?: string; distance: number | string; routes: string[] };
type Riders = { stationId: string; latest: { weekday: number; saturday: number; sunday: number } | null; weekdayRank: number; totalStationsRanked: number; trendPct: number | null; since2019Pct?: number | null };
const n = (v: number) => Math.round(v).toLocaleString("en-US");
const pct = (v: number | null | undefined) => v == null ? "—" : `${v > 0 ? "+" : ""}${v}%`;

/** Every "L" station or bus route within range with its riders and its rank, so none is only a name and a distance. */
export function StationRiders({ stops, stations, month, kind = "station" }: { kind?: "station" | "route"; stops: Stop[]; stations: Riders[]; month?: string | null }) {
  const rows = stops.map((stop) => ({ stop, riders: stations.find((s) => s.stationId === stop.stationId) })).filter((r) => r.riders?.latest);
  if (!rows.length) return null;
  return (
    <div className="overflow-x-auto">
      <table className="kyp-dtab" data-testid="station-riders">
        <thead><tr><th>{kind === "route" ? "Route" : "Station"}</th><th>Weekday</th><th>Sat</th><th>Sun</th><th>Rank</th><th>vs. 2 yrs ago</th><th>vs. 2019</th></tr></thead>
        <tbody>{rows.map(({ stop, riders: r }) => (
          <tr key={r!.stationId}>
            <td><MapLink at={[kind === "route" ? `${stop.routes[0] ?? stop.stopName} CTA bus stop` : `${stop.stopName} CTA station`]}>{stop.stopName}</MapLink><span className="why">{stop.routes.join(", ")} · {stop.distance} mi</span></td>
            <td><b>{n(r!.latest!.weekday)}</b></td><td>{n(r!.latest!.saturday)}</td><td>{n(r!.latest!.sunday)}</td>
            <td>{r!.weekdayRank > 0 ? `#${r!.weekdayRank} of ${r!.totalStationsRanked}` : "—"}</td>
            <td>{pct(r!.trendPct)}</td><td>{pct(r!.since2019Pct)}</td>
          </tr>
        ))}</tbody>
      </table>
      <p className="kyp-cap">{kind === "route" ? "Riders on the whole route" : "Riders entering"} on an average day{month ? ` in ${month}` : ""}. Rank 1 is the busiest {kind} on a weekday. The changes compare the latest 12 months.</p>
    </div>
  );
}
