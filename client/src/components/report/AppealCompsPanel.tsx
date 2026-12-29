import { MapLink } from "./MapLink";
import { useState } from "react";
import { APPEAL_CALENDARS, atPtab, COMPS_GUIDE, nearestCount, paidMore, worthFiling, type AppealComp, type AppealComps, type PastYear } from "@shared/appealComps";

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const Source = ({ id, children }: { id: string; children: React.ReactNode }) =>
  <a href={`https://datacatalog.cookcountyil.gov/d/${id}`} target="_blank" rel="noopener noreferrer">{children}</a>;
const SKIPPED: Record<NonNullable<AppealComps["skipped"]>, string> = {
  condo: "Not compared for a condo. The county values the whole building, so the association is the place to start.",
  class: "Not compared for this property type. This check covers houses and buildings of two to six units.",
  "two-buildings": "Not compared. The county lists more than one building on this parcel, so its value per square foot has no fair match.",
  "no-size": "Not compared. The county has no building size on record.",
  "no-value": "Not compared. The county has no building value on record.",
};
const KIND = { lower: "Lower County value", won: "Won an appeal", sold: "Sold for less" };

const why = (c: AppealComp) => [
  c.won && `${c.won.at}, ${c.won.year}: ${money(c.won.before)} to ${money(c.won.after)}`,
  c.kinds.includes("sold") && c.sale && `Sold ${new Date(`${c.sale.date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric" })} for ${money(c.sale.price)}`,
].filter(Boolean).join(" · ");

export interface AppealBill {
  year: string;
  /** The bill before any exemption came off. */
  full: number;
  frozen: boolean;
}

/** Every property has a filing window, whatever the comps say. */
const WhenToFile = ({ township }: { township?: string | null }) => (
  <p className="kyp-tax-muted" data-testid="appeal-when">
    <b>When to file:</b> the County takes appeals one township at a time, first at the Assessor and then at the Board of Review.
    {township ? ` This property is in ${township} Township.` : ""} Dates change every year. See the{" "}
    <a href={APPEAL_CALENDARS.assessor} target="_blank" rel="noopener noreferrer">Assessor's dates</a> and the{" "}
    <a href={APPEAL_CALENDARS.board} target="_blank" rel="noopener noreferrer">Board's dates</a>.
    {" "}For recent past years, an owner can ask the Assessor for a{" "}
    <a href={APPEAL_CALENDARS.pastYears} target="_blank" rel="noopener noreferrer">Certificate of Error</a>, with proof of what was wrong.
  </p>
);

const pastAnswer = (y: PastYear, ptab: AppealComps["ptab"]) =>
  y.answer === "case" ? (atPtab({ ptab }, y.year) ? `Yes, but the State ${atPtab({ ptab }, y.year)!.closed ? "already closed a case on" : "has an open case on"} it` : y.reviewed ? `Yes, but the ${y.reviewed} already ruled on it` : "Yes")
    : y.answer === "work" ? "High, but recent work may explain it" : y.answer === "few" ? "Too few similar homes" : "No";

/** Each year is held against the same homes' values for that same year. */
const PastYears = ({ past, ptab }: Pick<AppealComps, "past" | "ptab">) => past === null
  ? <p className="kyp-tax-muted" data-testid="appeal-past-unavailable">Past years could not be checked. Reload to try again.</p>
  : !past?.length ? null : (
    <div data-testid="appeal-past">
      <div className="overflow-x-auto">
        <table className="kyp-dtab kyp-tax-table">
          <thead><tr><th>Past year</th><th>Supported?</th><th>Here, per sq ft</th><th>Similar homes</th><th>Neighbors who won</th></tr></thead>
          <tbody>{past.map((y) => (
            <tr key={y.year}><td><b>{y.year}</b></td><td>{pastAnswer(y, ptab)}</td><td>{money(y.perSqft)}</td><td>{y.middlePerSqft == null ? "—" : money(y.middlePerSqft)}</td><td>{y.neighborsWon}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <p className="kyp-tax-muted">
        For the owner: each year is compared with similar homes' final values for that same year. The <a href={APPEAL_CALENDARS.pastYears} target="_blank" rel="noopener noreferrer">Assessor's page</a> says which years are still open. A year that was already appealed usually needs new evidence.
      </p>
    </div>
  );

/** Whether nearby homes support a property tax appeal, and which ones. */
export function AppealCompsPanel({ found, loading, bill }: { found: AppealComps | undefined; loading: boolean; bill?: AppealBill | null }) {
  const [all, setAll] = useState(false), [ten, setTen] = useState(false);
  if (loading) return <div className="kyp-tax-state">Comparing with similar homes nearby…</div>;
  if (!found) return <div className="kyp-tax-state" data-testid="appeal-comps-unavailable">Nearby County values could not be checked. Reload to try again.</div>;
  if (found.skipped || !found.subject || !found.similar || !found.answer) return <><div className="kyp-tax-state" data-testid="appeal-comps-skipped">{SKIPPED[found.skipped ?? "no-value"]}</div><WhenToFile township={found.township} /></>;
  const { subject, similar, answer, comps } = found;
  const above = (middle: number | null) => middle ? Math.round((subject.perSqft / middle - 1) * 100) : null;
  const gap = above(similar.sameAgePerSqft ?? similar.perSqft);
  const saving = answer === "case" && found.cutShare && bill ? Math.round((bill.full * found.cutShare) / 10) * 10 : null;
  const verdict = {
    case: { tone: "ok", head: worthFiling(found) ? "An appeal may be worth filing" : "The records support an appeal", body: `The County values this building ${gap}% higher per square foot than the median nearby home of its size and age.` },
    work: { tone: "watch", head: "High, but recent work may explain it", body: `City permits show ${money(found.permitWork ?? 0)} of renovation or new construction in the past ten years.` },
    none: { tone: "", head: "These comps don't support an appeal", body: "The County's value isn't far enough above similar homes nearby." },
    few: { tone: "", head: "Too few similar homes to say", body: "At least eight homes of similar size, and eight of similar age, are needed within a quarter mile." },
  }[answer];
  const count = nearestCount(found), nearest = found.nearest ?? [];
  const shown = all ? comps : comps.slice(0, 5);
  return (
    <div data-testid="appeal-comps">
      <div className={`kyp-verdict ${verdict.tone}`} style={{ marginBottom: 14 }}>
        <span className="vk">Do nearby homes support an appeal?</span>
        <div className="vh" data-testid="appeal-comps-answer">{verdict.head}</div>
        {count && <p className="vp" data-testid="appeal-nearest-count"><b>{count}</b></p>}
        <p className="vp">{verdict.body}</p>
        {answer === "case" && found.permitWork == null && <p className="vp mt-1">City permits could not be checked. Major recent work could explain the higher value.</p>}
        {answer === "case" && (paidMore(found)
          ? <p className="vp mt-1" data-testid="appeal-purchase">The last sale was {money(found.purchase!.price)}, above the County's {money(subject.marketValue)}. Appeal forms ask for that price, and it weakens the case.</p>
          : <p className="vp mt-1" data-testid="appeal-purchase">Appeal forms ask what a recent buyer paid. Paying more than the County's {money(subject.marketValue)} weakens the case.</p>)}
      </div>
      {count && <>
        <button type="button" className="kyp-comps-more" aria-expanded={ten} onClick={() => setTen(!ten)}>{ten ? "Hide" : "See"} the {nearest.length} nearest homes</button>
        {ten && <div className="overflow-x-auto">
          <table className="kyp-dtab kyp-tax-table" data-testid="appeal-nearest-table">
            <thead><tr><th>Address</th><th>Miles</th><th>Size / Built</th><th>Per Sq Ft</th><th>Lower?</th></tr></thead>
            <tbody>{nearest.map((h) => (
              <tr key={h.pin}>
                <td className="base"><b>{h.address ? <MapLink at={[h.address]}>{h.address}</MapLink> : "Address not on file"}</b><span className="sm">{h.pin.replace(/(\d{2})(\d{2})(\d{3})(\d{3})(\d{4})/, "$1-$2-$3-$4-$5")}</span></td>
                <td>{h.miles.toFixed(2)}</td>
                <td>{h.sqft.toLocaleString("en-US")} sq ft<span className="sm">{h.yearBuilt}</span></td>
                <td><b>{money(h.perSqft)}</b></td>
                <td>{h.lower ? "Yes" : "No"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>}
      </>}
      <div className="kyp-recgrid inline kyp-tax-facts kyp-comps-facts">
        <div className="hi"><span className="k">This building, per sq ft</span><span className="v">{money(subject.perSqft)}</span></div>
        <div><span className="k">Median of {similar.homes} similar homes</span><span className="v">{similar.perSqft == null ? "—" : money(similar.perSqft)}</span></div>
        <div><span className="k">Median of {similar.sameAge} of similar age</span><span className="v">{similar.sameAgePerSqft == null ? "—" : money(similar.sameAgePerSqft)}</span></div>
        {saving !== null && saving > 0 && <div><span className="k">Yearly tax at stake</span><span className="v" data-testid="appeal-saving">About {money(saving)}</span></div>}
      </div>
      {saving !== null && saving > 0 && <p className="kyp-tax-muted">
        Yearly tax at stake is the {bill!.year} bill before exemptions, if this building were valued like the median home of its age. An appeal may save less, or nothing.
        {bill!.frozen && " The senior freeze already holds this owner's bill down, so a new owner would gain more from a lower value."}
      </p>}
      {answer === "case" && !!found.sold?.homes && <p className="kyp-tax-muted" data-testid="appeal-sold">
        Nearby sales: {found.sold.homes} similar-size {found.sold.homes === 1 ? "home" : "homes"} sold in the past two years, {found.sold.above} for more than the County's {money(subject.marketValue)} here.
      </p>}
      {answer === "case" && comps.length > 0 && (
        <>
          <div className="overflow-x-auto">
            <table className="kyp-dtab kyp-tax-table" data-testid="appeal-comps-table">
              <thead><tr><th>Nearby home</th><th>Distance</th><th>Size / built</th><th>County value per sq ft</th></tr></thead>
              <tbody>{shown.map((c) => (
                <tr key={c.pin}>
                  <td className="base"><b>{c.address ? <MapLink at={[c.address]}>{c.address}</MapLink> : "Address not on file"}</b>
                    <span className="sm">{c.pin.replace(/(\d{2})(\d{2})(\d{3})(\d{3})(\d{4})/, "$1-$2-$3-$4-$5")}</span>
                    <span className="why">{c.kinds.map((k) => KIND[k]).join(" · ")}</span>
                    {why(c) && <span className="why sub">{why(c)}</span>}
                  </td>
                  <td>{c.sameBlock ? "Same block" : `${c.miles.toFixed(2)} mi`}</td>
                  <td>{c.sqft.toLocaleString("en-US")} sq ft<span className="sm">{c.yearBuilt ?? "Year not on record"}</span></td>
                  <td><b>{money(c.perSqft)}</b><span className="sm">Total {money(c.marketValue)}</span></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {comps.length > 5 && <button type="button" className="kyp-comps-more" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${comps.length}`}</button>}
        </>
      )}
      <PastYears past={found.past} ptab={found.ptab} />
      <WhenToFile township={found.township} />
      <p className="kyp-tax-muted">
        Compared within a quarter mile: same Assessor neighborhood and class{found.propertyClass ? ` (${found.propertyClass[0]}-${found.propertyClass.slice(1)})` : ""}, within 15% of the size, and within 15 years of the age. Same block comes first, as the <a href={COMPS_GUIDE} target="_blank" rel="noopener noreferrer">Board of Review</a> prefers.
        {" "}Tax year {found.taxYear} values, {found.stage}. Sources: <Source id="uzyt-m557">values</Source>, <Source id="x54s-btds">size and age</Source>, <Source id="7pny-nedm">Board</Source> and <Source id="y282-6ig3">Assessor</Source> appeals, <Source id="wvhk-k5uv">sales</Source>.
      </p>
    </div>
  );
}
