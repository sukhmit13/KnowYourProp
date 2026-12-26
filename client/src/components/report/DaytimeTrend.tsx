import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Long } from "@/components/report/Long";
import { changeText, industryRows, type JobYear } from "@shared/tractJobs";


const tick = { fontSize: 10, fontFamily: "var(--font-jbmono)", fill: "var(--kyp-muted)" };
const short = (v: number) => (v >= 10000 ? `${Math.round(v / 1000)}k` : v.toLocaleString("en-US"));

/** Each measure has its own chart: downtown has 70 times more jobs than working residents. */
function YearLine({ years, column, title, color }: { years: JobYear[]; column: "workersInTract" | "residentsWhoWork"; title: string; color: string }) {
  return <div>
    <div className="kyp-charttitle">{title}</div>
    <div className="h-40 w-full" data-testid={`chart-daytime-${column}`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={years} margin={{ top: 8, right: 16, left: 0, bottom: 5 }}>
          <CartesianGrid stroke="var(--kyp-line)" vertical={false} />
          <XAxis dataKey="year" interval={0} padding={{ left: 8, right: 8 }} tick={tick} tickLine={false} axisLine={{ stroke: "var(--kyp-line)" }} />
          <YAxis domain={[0, "auto"]} allowDecimals={false} width={45} tick={tick} tickFormatter={short} tickLine={false} axisLine={false} />
          <Tooltip formatter={(value: number) => [value.toLocaleString("en-US"), title]} labelFormatter={(year) => `April ${year}`}
            contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "8px", fontSize: "12px" }} />
          <Line type="linear" dataKey={column} stroke={color} strokeWidth={2} dot={{ r: 4, fill: color, strokeWidth: 0 }} activeDot={{ r: 5 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  </div>;
}

/** Jobs in each industry today. */
export function IndustryBars({ rows }: { rows: { label: string; value: number }[] }) {
  const most = Math.max(...rows.map((r) => r.value), 1);
  return <div>
    <p className="kyp-charttitle">Jobs by Industry · Tract</p>
    <Long items={rows} noun="industries">{({ label, value }) => (
      <div key={label} className="kyp-hbar wide" title={`${label}: ${value.toLocaleString("en-US")} jobs`}>
        <span className="hl">{label}</span>
        <div className="htrack"><i className="ind" style={{ width: `${(value / most) * 100}%` }}><span className="hbar-count">{value.toLocaleString("en-US")}</span></i></div>
      </div>)}</Long>
  </div>;
}
const FIRST_ROWS = 5;

export function DaytimeTrend({ years }: { years?: JobYear[] }) {
  const [all, setAll] = useState(false);
  if (!years || years.length < 3) return null;
  const end = years.length - 1;
  const first = years[0], last = years[end], before = years[end - 1];
  // The newest two years, the first one, and 2021, a year into the pandemic.
  const shown = [0, years.findIndex((y) => y.year === 2021), end - 1, end].filter((at, i, list) => at >= 0 && list.indexOf(at) === i);
  const industries = industryRows(years);
  const row = (label: string, counts: number[], className?: string) => <tr key={label} className={className}>
    <td>{label}</td>
    {shown.map((at) => <td key={at} className={at === end ? undefined : "base"}>{counts[at].toLocaleString("en-US")}</td>)}
    <td>{changeText(counts[0], counts[end])}</td>
    <td>{changeText(counts[end - 1], counts[end])}</td>
  </tr>;
  return <div data-testid="daytime-trend">
    <div className="kyp-twochart">
      <YearLine years={years} column="workersInTract" title={`Jobs here, ${first.year}\u2013${last.year}`} color="var(--kyp-indigo)" />
      <YearLine years={years} column="residentsWhoWork" title={`Residents working, ${first.year}\u2013${last.year}`} color="var(--kyp-ink2)" />
    </div>
    <div className="kyp-charttitle">Change since {first.year}</div>
    <div className="kyp-tscroll">
      <table className="kyp-dtab">
        <thead><tr><th>Measure</th>{shown.map((at) => <th key={at}>{years[at].year}</th>)}<th>Since {first.year}</th><th>Since {before.year}</th></tr></thead>
        <tbody>
          {row("Residents working", years.map((y) => y.residentsWhoWork))}
          {row("All jobs here", years.map((y) => y.workersInTract))}
          {industries.map(({ label, counts }, i) => row(label, counts, i >= FIRST_ROWS && !all ? "hidden print:table-row" : undefined))}
        </tbody>
      </table>
    </div>
    {industries.length > FIRST_ROWS && <button type="button" className="kyp-morelink no-print" aria-expanded={all} onClick={() => setAll(!all)}>
      {all ? `Show first ${FIRST_ROWS} \u2191` : `Show all ${industries.length} industries \u2192`}</button>}
  </div>;
}
