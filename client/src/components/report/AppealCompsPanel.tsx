import { ADVICE, APPEAL_CALENDARS, appealAdvice, atPtab, BIG_WORK, COMPS_GUIDE, nearestFacts, paidMore, type AppealComps, type PastYear } from "@shared/appealComps";
import { boardLine } from "@shared/appealFiling";
import { lowerRange, PAST_APPEAL_YEARS, pastAppeals, wonShare } from "@shared/appealOutcomes";

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const Source = ({ id, children }: { id: string; children: React.ReactNode }) =>
  <a href={`https://datacatalog.cookcountyil.gov/d/${id}`} target="_blank" rel="noopener noreferrer">{children}</a>;
const SKIPPED: Record<NonNullable<AppealComps["skipped"]>, string> = {
  condo: "Not compared for a condo. The county values the whole building, so the association is the place to start.",
  class: "Not compared for this property type. This check covers houses and buildings of two to six units.",
  "two-buildings": "Not compared. The County lists a shared building or more than two buildings on this parcel, so its value per square foot has no fair match.",
  "no-size": "Not compared. The county has no building size on record.",
  "no-value": "Not compared. The county has no building value on record.",
};
const BOARD_APPEALS = "https://datacatalog.cookcountyil.gov/d/7pny-nedm";
const ASSESSOR_APPEALS = "https://datacatalog.cookcountyil.gov/d/y282-6ig3";
/** Each figure stretches, so a row never ends in an empty box. */
const FILL = { flex: "1 1 230px" };

export interface AppealBill {
  year: string;
  /** The bill before any exemption came off. */
  full: number;
  frozen: boolean;
}

/** Every property has a filing window, whatever the comps say. */
const WhenToFile = ({ township, board }: { township?: string | null; board?: AppealComps["board"] }) => {
  const line = township ? boardLine(township, board) : null;
  return (
  <p className="kyp-tax-muted" data-testid="appeal-when">
    <b>When to file:</b> the County takes appeals one township at a time, first at the Assessor and then at the Board of Review.
    {township ? ` This property is in ${township} Township.` : ""}{" "}
    {line && board ? <><span data-testid="appeal-board-window">{line}</span> Source: the{" "}
      <a href={board.source} target="_blank" rel="noopener noreferrer">Board's own dates</a>, read {board.checked}. The Assessor's window comes first each year, and its dates are on the{" "}
      <a href={APPEAL_CALENDARS.assessor} target="_blank" rel="noopener noreferrer">Assessor's calendar</a>.</>
    : <>Dates change every year. See the{" "}
    <a href={APPEAL_CALENDARS.assessor} target="_blank" rel="noopener noreferrer">Assessor's dates</a> and the{" "}
    <a href={APPEAL_CALENDARS.board} target="_blank" rel="noopener noreferrer">Board's dates</a>.</>}
    {" "}For recent past years, an owner can ask the Assessor for a{" "}
    <a href={APPEAL_CALENDARS.pastYears} target="_blank" rel="noopener noreferrer">Certificate of Error</a>, with proof of what was wrong.
  </p>
  );
};

const pastAnswer = (y: PastYear, ptab: AppealComps["ptab"]) =>
  y.answer === "case" ? (atPtab({ ptab }, y.year) ? `Yes, but the State ${atPtab({ ptab }, y.year)!.closed ? "already closed a case on" : "has an open case on"} it` : y.reviewed ? `Yes, but the ${y.reviewed} already ruled on it` : "Yes")
    : y.answer === "work" ? "High, but recent work may explain it" : y.answer === "few" ? "Too few similar homes" : "No";

/** Each year is held against the same homes' values for that same year. */
const PastYears = ({ past, ptab }: Pick<AppealComps, "past" | "ptab">) => past === null
  ? <p className="kyp-tax-muted" data-testid="appeal-past-unavailable">Past years could not be checked. Reload to try again.</p>
  : !past?.length ? null : (
    <div data-testid="appeal-past" style={{ marginTop: 18 }}>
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

/** How many similar homes nearby are assessed lower, and by how much. The reader decides; the homes themselves are not named. */
export function AppealCompsPanel({ found, loading, bill }: { found: AppealComps | undefined; loading: boolean; bill?: AppealBill | null }) {
  if (loading) return <div className="kyp-tax-state">Comparing with similar homes nearby…</div>;
  if (!found) return <div className="kyp-tax-state" data-testid="appeal-comps-unavailable">Nearby County values could not be checked. Reload to try again.</div>;
  if (found.skipped || !found.subject || !found.similar || !found.answer) return <><div className="kyp-tax-state" data-testid="appeal-comps-skipped">{SKIPPED[found.skipped ?? "no-value"]}</div><WhenToFile township={found.township} board={found.board} /></>;
  const { subject } = found, facts = nearestFacts(found), advice = appealAdvice(found), work = (found.permitWork ?? 0) >= BIG_WORK;
  const here = found.buildings === 2 ? "This property is" : "This building is";
  const cutShare = facts?.lower && facts.gap > 0 ? ((subject.perSqft - facts.median) * subject.sqft) / subject.marketValue : 0;
  const past = facts && pastAppeals(facts.lower, facts.of, found.buildings);
  // What a typical winner's cut would be worth here. The other figure assumes the value drops all the way to the median, and shows only when it is larger.
  const typical = past && bill ? Math.round((bill.full * past.board.typicalCut) / 1000) * 10 : 0;
  const toMedian = cutShare > 0 && bill ? Math.round((bill.full * cutShare) / 10) * 10 : 0;
  const saving = toMedian > typical ? toMedian : 0;
  const tone = advice === "recommend" ? "ok" : "";
  return (
    <div data-testid="appeal-comps">
      <div className={`kyp-verdict ${tone}`} style={{ marginBottom: 14 }}>
        <span className="vk">Similar homes nearby</span>
        <div className="vh" data-testid="appeal-comps-answer">{facts ? facts.headline : "Too Few to Compare"}</div>
        {facts && <p className="vp">
          {facts.gap > 0 ? `${here} assessed ${facts.gap}% higher per sq ft than the median of those homes.`
            : facts.gap < 0 ? `${here} assessed ${-facts.gap}% lower per sq ft than the median of those homes.`
            : `${here} assessed about the same per sq ft as the median of those homes.`}
          {facts.won > 0 && ` ${facts.won} of the lower ones won a reduction in the past three years.`}
        </p>}
        {!facts && <p className="vp">Fewer than three homes of the same type and size are within half a mile.</p>}
        {advice && <p className="vp mt-1" data-testid="appeal-advice"><b>{ADVICE[advice]}</b> Filing is free.</p>}
        {found.buildings === 2 && <p className="vp mt-1" data-testid="appeal-two-buildings"><b>This lot has two buildings.</b> Homes are matched by total square footage. Nearly all Chicago home lots have one building, so close matches are harder to find and an appeal can be more challenging.</p>}
        {!!facts?.lower && work && <p className="vp mt-1">City permits show {money(found.permitWork!)} of renovation or new construction in the past ten years, which may explain the higher value.</p>}
        {!!facts?.lower && found.permitWork == null && <p className="vp mt-1">City permits could not be checked. Major recent work could explain the higher value.</p>}
        {!!facts?.lower && (paidMore(found)
          ? <p className="vp mt-1" data-testid="appeal-purchase">The last sale was {money(found.purchase!.price)}, above the County's {money(subject.marketValue)}. Appeal forms ask for that price, and it weakens the case.</p>
          : <p className="vp mt-1" data-testid="appeal-purchase">Appeal forms ask what a recent buyer paid. Paying more than the County's {money(subject.marketValue)} weakens the case.</p>)}
      </div>
      {facts && <div className="kyp-recgrid inline kyp-tax-facts kyp-comps-facts" style={{ display: "flex", flexWrap: "wrap" }}>
        <div className="hi" style={FILL}><span className="k">{found.buildings === 2 ? "Both buildings, per sq ft" : "This building, per sq ft"}</span><span className="v">{money(subject.perSqft)}</span></div>
        <div style={FILL}><span className="k">Median of the {facts.of} homes</span><span className="v">{money(facts.median)}</span></div>
        {saving > 0 && <div style={FILL}><span className="k">If taxed like those homes</span><span className="v" data-testid="appeal-saving">{money(saving)} less a year</span></div>}
      </div>}
      {past && <div data-testid="appeal-past-results">
        <div className="kyp-recgrid inline kyp-tax-facts kyp-comps-facts" style={{ display: "flex", flexWrap: "wrap" }}>
          <div style={FILL}><span className="k">Won at the Assessor (1st step)</span><span className="v">{wonShare(past.assessor)}%</span></div>
          <div style={FILL}><span className="k">Won at the Board (2nd step)</span><span className="v">{wonShare(past.board)}%</span></div>
          <div style={FILL}><span className="k">Typical win at the Board</span><span className="v" data-testid="appeal-typical">{typical ? `About ${money(typical)} a year` : `${past.board.typicalCut}% off the value`}</span></div>
        </div>
        <div className="kyp-tax-muted" data-testid="appeal-steps">
          <b>What winning means:</b> the County lowers the assessed value, which lowers the tax bill. You can appeal every year, one step at a time.
          <ol style={{ listStyle: "decimal", paddingLeft: 18, margin: "6px 0 0" }}>
            <li><b>Assessor:</b> the office that set the value agrees to lower it.</li>
            <li><b>Board of Review:</b> a separate County office lowers it. You can file here even if the Assessor said no. About half of the Chicago owners who did that in {PAST_APPEAL_YEARS} won.</li>
            <li><b>Property Tax Appeal Board (PTAB):</b> a State board lowers it after you disagree with the Board of Review's decision. The percentages here don't cover this step.</li>
          </ol>
        </div>
        <p className="kyp-tax-muted">Based on {PAST_APPEAL_YEARS} Chicago appeals in County records{found.buildings === 2 ? " for lots with two buildings" : ""} where {lowerRange(past)} of the 10 nearest similar homes were assessed lower: {past.assessor.appeals.toLocaleString()} at the <a href={ASSESSOR_APPEALS} target="_blank" rel="noopener noreferrer">Assessor</a> and {past.board.appeals.toLocaleString()} at the <a href={BOARD_APPEALS} target="_blank" rel="noopener noreferrer">Board</a>. {typical ? `The typical win took ${past.board.typicalCut}% off the value, shown here against the ${bill!.year} bill before exemptions. ` : ""}These are past results, not a promise for this home. Records don't show what proof each owner sent.</p>
      </div>}
      {saving > 0 && <p className="kyp-tax-muted">
        "If taxed like those homes" is the {bill!.year} bill before exemptions, if {found.buildings === 2 ? "this property" : "this building"} were valued like the median of those homes. {typical ? "A typical win is smaller, and an appeal" : "An appeal"} may save nothing.
        {bill!.frozen && " The senior freeze already holds this owner's bill down, so a new owner would gain more from a lower value."}
      </p>}
      {!!found.sold?.homes && <p className="kyp-tax-muted" data-testid="appeal-sold">
        Nearby sales: {found.sold.homes} similar-size {found.sold.homes === 1 ? "home" : "homes"} sold in the past two years, {found.sold.above} for more than the County's {money(subject.marketValue)} here.
      </p>}
      <PastYears past={found.past} ptab={found.ptab} />
      <WhenToFile township={found.township} board={found.board} />
      <p className="kyp-tax-muted">
        {facts ? `The ${facts.of} nearest homes, all within ${facts.within}` : "Compared"}: same Assessor neighborhood and class{found.propertyClass ? ` (${found.propertyClass[0]}-${found.propertyClass.slice(1)})` : ""}, within 15% of the size and up to 40 years of the age. Homes assessed higher are counted too. The <a href={COMPS_GUIDE} target="_blank" rel="noopener noreferrer">Board of Review</a> prefers homes that are close by.
        {" "}Tax year {found.taxYear} values, {found.stage}. Sources: <Source id="uzyt-m557">values</Source>, <Source id="x54s-btds">size and age</Source>, <Source id="7pny-nedm">Board</Source> and <Source id="y282-6ig3">Assessor</Source> appeals, <Source id="wvhk-k5uv">sales</Source>.
      </p>
    </div>
  );
}
