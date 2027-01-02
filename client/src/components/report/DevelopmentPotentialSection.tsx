import type { LocationFacts } from "@shared/schema";
import type { AduAnswer, RuleRow, twoFlatRule } from "@shared/lotRules";
import { ORDINANCES } from "@shared/lotRules";
import type { FiledPlans } from "@shared/filedPlan";
import { LotPhoto } from "./LotPhoto";
import { lotPlanSvg, type PlanOptions } from "@shared/lotPlan";
import { additionRoom, roomRows, ROOM_NOTE } from "@shared/additionRoom";
import { drivewayAnswer, type DrivewayPhoto } from "@shared/driveway";
import type { ListingParking } from "@shared/listingParking";
import { BUILDING_MAP, HEIGHT_NOTE, photoSource, MAPPED_YEAR, behindFeet, frontFeet, isMeasured, mapsDisagree, countySizeNote, filedSource, lotSize, mainSize, rearSize, sideFeet, sideNote, widthNote, type LotLayout, type MeasuredLot } from "@shared/lotLayout";
import { basementDisagrees, basementWords, costBasis, costRange, PERMITS_PAGE, wallWords, type FoundationCosts, type Structure } from "@shared/additionCheck";
import { heightText } from "@shared/zoningData";
import { groupUses } from "@shared/specialDistricts";
import type { DevelopmentPotential } from "@/lib/developmentPotential";
import { buildSubsectionNumbers, KypSubhead } from "./AccordionSection";
import { CODE, Out, RuleTable } from "./ZoningBlocks";
import type { RecordedLimit } from "@shared/recordedEasements";

const ADU_PAGE = "https://www.chicago.gov/city/en/sites/additional-dwelling-units-ordinance/home/requirements.html";
const PARCEL_MAP = "https://gisapps.cityofchicago.org/arcgis/rest/services/ExternalApps/operational/MapServer/1";
const n = (value: number) => value.toLocaleString("en-US");
const building = (use: string) => use === "Detached House" ? "Single-family house" : use;
const PLANNED = "Set by the planned development";
const DWELLINGS = ["Detached House", "Two-Flat", "Townhouse", "Multi-Unit Residential"];

/** Facts about the property that differ from what today's zoning allows as-of-right. */
export function lotConditions(p: DevelopmentPotential, homesOnRecord: number | null, homesAllowedHere: boolean): { label: string; answer: string; detail?: string }[] {
  const answer = (known: boolean, yes: boolean) => (!known ? "Not on record" : yes ? "Yes" : "No");
  const lotKnown = p.homesAllowed != null, floorKnown = p.unusedSf != null;
  const tooMany = lotKnown && homesOnRecord != null && homesOnRecord > p.homesAllowed!;
  return [
    ...(homesAllowedHere ? [{ label: "Lot smaller than the standard for one home", answer: answer(lotKnown, p.homesAllowed === 0),
      detail: lotKnown ? `${n(p.lotSf!)} sq ft lot; ${n(p.lotAreaPerHome!)} sq ft per home` : undefined }] : []),
    { label: "Building larger than the zoning maximum", answer: p.vacant ? "No building" : answer(floorKnown, floorKnown && p.unusedSf! < 0),
      detail: floorKnown && p.unusedSf! < 0 ? `${n(Math.abs(p.unusedSf!))} sq ft over` : undefined },
    ...(homesAllowedHere && !p.vacant ? [{ label: "More homes on record than the lot size allows", answer: answer(lotKnown && homesOnRecord != null, tooMany),
      detail: lotKnown && homesOnRecord != null ? `${homesOnRecord} on record; ${p.homesAllowed || "less than 1"} allowed` : undefined }] : []),
  ];
}

const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });

/** Opens the City's own copy at the drawing. A phone may open it at the first page, so the page number is in the button. */
export function FiledDrawings({ filings }: { filings?: FiledPlans | null }) {
  if (!filings) return null;
  const { drawings } = filings, unread = !filings.checked ? filings.filings.filter((x) => !drawings.some((d) => d.record === x.record)) : [];
  if (!drawings.length && !unread.length) return null;
  const button = (href: string, words: string) => <a key={href + words} className="kyp-btn ghost" href={href} target="_blank" rel="noopener noreferrer">{words}</a>;
  return (
    <div data-testid="filed-drawings">
      <div className="kyp-btnrow">
        {drawings.map((d) => button(`${d.file}#page=${d.page}`, `View ${d.filed ? `${d.filed.slice(0, 4)} ` : ""}${d.kind === "survey" ? "Survey" : "Site Plan"} (Page ${d.page})`))}
        {unread.map((x) => button(x.url, `View ${x.filed ? `${x.filed.slice(0, 4)} ` : ""}Zoning Filing`))}
      </div>
      <p className="kyp-src flow">{drawings.length ? "Opens the City's copy of the zoning filing, which you can save or print. " : "This filing has not been read, so it may or may not hold a survey. "}Older drawings may not show later work.</p>
    </div>
  );
}

/** The simple site plan, drawn from the same numbers as the table. The style sheet shows the one that fits the screen. */
export function LotPlan({ layout, plan }: { layout: MeasuredLot; plan?: PlanOptions }) {
  const wide = lotPlanSvg(layout, plan), tall = lotPlanSvg(layout, { ...plan, upright: true });
  if (!wide || !tall) return null;
  return (
    <figure className="lot-photo" data-testid="development-site-plan">
      <div dangerouslySetInnerHTML={{ __html: wide + tall }} />
      <figcaption>All distances are approximate. Drawn to scale from the maps{layout.filed && " and the filed drawing"}, not a survey.{(plan?.coachHouse || plan?.sideAddition) && " Dashed boxes are open space a project could use, not a design."}</figcaption>
    </figure>
  );
}

export interface DrivewayCheck { checking: boolean; photo: DrivewayPhoto | null | undefined; said: ListingParking | null }

/** Distances between the building and the lot lines, or why there are none. */
export function LotLayoutTable({ checking, found, filings, readingFilings, driveway, plan }: { checking: boolean; found: LotLayout | null | undefined; filings?: FiledPlans | null; readingFilings?: boolean; driveway?: DrivewayCheck; plan?: PlanOptions }) {
  if (checking) return <div className="kyp-status-empty unknown">Measuring the lot and building.</div>;
  if (!found) return <><div className="kyp-status-empty unknown">The lot could not be measured right now.</div><FiledDrawings filings={filings} /></>;
  if (!isMeasured(found)) return <><div className="kyp-status-empty unknown">{found.status === "irregular" ? "This lot's shape or corner position does not allow a reliable automatic measurement." : "The City parcel map does not show this lot."}</div><FiledDrawings filings={filings} /></>;
  const b = found.building, disagree = found.filed?.behind != null ? null : mapsDisagree(found), { filed } = found;
  const lot = lotSize(found), main = mainSize(found), from = filed && `From the ${filed.year ? `${filed.year} ` : ""}${filed.kind}${filed.built ? ", since built" : ""}`;
  const lotNote = filed?.lotWidth != null ? from : countySizeNote(found);
  return (
    <>
      <div className="lot-layout">
      {found.picture?.year && <LotPhoto layout={found} picture={found.picture} year={found.picture.year} />}
      <LotPlan layout={found} plan={plan} />
      <table className="kyp-dtab" data-testid="development-layout-table">
        <thead><tr><th>Measure</th><th>About</th></tr></thead>
        <tbody>
          <tr><td>Lot, width by depth{(lotNote || widthNote(found)) && <span className="why">{[lotNote, widthNote(found)].filter(Boolean).join(". ")}</span>}</td><td>{lot.width}{"\u00a0×\u00a0"}{lot.depth}{"\u00a0ft"}</td></tr>
          {b && main ? <>
            <tr><td>Main building, width by depth<span className="why">{filed?.building ? `${from}, wall to wall. The County's outline, with roof edges and porches, covers ${n(b.footprint)} sq ft of ground, which is not floor area.` : `Outside outline at its widest, including attached porches. It covers ${n(b.footprint)} sq ft of ground, which is not floor area.`}</span></td><td>{main.width}{"\u00a0×\u00a0"}{main.depth}{"\u00a0ft"}</td></tr>
            <tr><td>Front setback<span className="why">Front lot line to the building{filed?.front != null && `. ${from}`}</span></td><td>{frontFeet(found)} ft</td></tr>
            <tr><td>Side setbacks<span className="why">{sideNote(found)}{filed?.sides && `. ${from}`}</span></td><td>{sideFeet(found)}</td></tr>
            <tr><td>Behind the building<span className="why">Back of the building to the rear lot line{filed?.behind != null && `. ${from}`}{disagree && `. ${disagree}`}</span></td><td data-testid="development-behind">{behindFeet(found)} ft</td></tr>
            {found.rear.map((r, i) => <tr key={i}><td>Separate rear building<span className="why">{r.gap} ft from the main building on the map{r.height ? `; highest point ${r.height} ft` : ""}. {i === 0 && filed?.rear ? `Size from the ${filed.kind}` : "The map does not say what it is"}.</span></td><td>{rearSize(found, i).width}{"\u00a0×\u00a0"}{rearSize(found, i).depth}{"\u00a0ft"}</td></tr>)}
            {!found.rear.length && <tr><td>Separate rear building</td><td>None on the map</td></tr>}
          </> : <tr><td>Building</td><td>None on the map</td></tr>}
          {driveway && b && <tr data-testid="development-driveway"><td>Driveway from the street{!driveway.checking && <span className="why">{drivewayAnswer(driveway.photo, driveway.said).note} No City or County record lists driveways.</span>}</td><td>{driveway.checking ? "Checking…" : drivewayAnswer(driveway.photo, driveway.said).answer}</td></tr>}
        </tbody>
      </table>
      </div>
      <FiledDrawings filings={filings} />
      {found.filedNotes?.map((note) => <p className="kyp-caveat" key={note} data-testid="filed-plan-note">{note}</p>)}
      <p className="kyp-src flow">
        {readingFilings && "Checking the City's zoning filings for a survey or site plan. "}
        {filed && <><Out href={`${filed.file}#page=${filed.page}`}>{filedSource(filed).replace(/^./, (c) => c.toUpperCase())}</Out>, record {filed.record}, for the sizes marked with it. AI copied them from the drawing twice and only matching numbers are shown. This isn't a new survey. Everything else: </>}
        {filed ? "measured" : "Measured"} from the <Out href={PARCEL_MAP}>City parcel map</Out>{found.countySqft && <>, <Out href="https://datacatalog.cookcountyil.gov/d/x54s-btds">County lot size</Out></>} and <Out href={BUILDING_MAP.url}>{BUILDING_MAP.label}</Out>{found.picture?.year && <>, drawn over the <Out href={photoSource(found.picture.year).url}>{photoSource(found.picture.year).label}</Out></>}. {driveway?.photo?.status === "read" && "AI looked at the photo twice for a driveway, and only an answer both looks support is used. "}Not a survey; small distances can be off by a few feet.{" "}
        {found.since == null ? `Permits since ${MAPPED_YEAR} could not be checked.` : found.since.length ? `Permits since then may have changed this: ${found.since.map((x) => `${x.what.toLowerCase()}, ${day(x.date)}`).join("; ")}.` : `No permit since then for new construction, demolition, an addition, a garage or a coach house at this address.`}
      </p>
    </>
  );
}

/** The building an addition would sit on. Facts only; no record says what it can carry. */
export function AdditionTable({ structure: s, costs, checking, listing }: { structure: Structure; costs: FoundationCosts | null | undefined; checking: boolean; listing?: string | null }) {
  return (
    <>
      <table className="kyp-dtab" data-testid="development-addition-table">
        <thead><tr><th>Measure</th><th>This property</th></tr></thead>
        <tbody>
          <tr><td>Basement{basementDisagrees(s, listing) && <span className="why">The listing mentions a basement; the County records none.</span>}</td><td>{basementWords(s)?.replace(/^an? /, "").replace(/^./, (c) => c.toUpperCase()) ?? "Not on record"}</td></tr>
          <tr><td>Exterior walls</td><td>{wallWords(s)?.replace(/^./, (c) => c.toUpperCase()) ?? "Not on record"}</td></tr>
          <tr><td>Year built</td><td>{s.yearBuilt || "Not on record"}</td></tr>
          <tr><td>Foundation depth and material, wall thickness<span className="why">A structural engineer has to check these on site.</span></td><td>Not on record</td></tr>
          <tr><td>Underpinning cost elsewhere in Chicago<span className="why">Extending a foundation deeper, if an engineer calls for it. {costs && costBasis(costs)}</span></td>
            <td data-testid="development-underpinning">{checking ? "Checking…" : costs ? costRange(costs) : "Could not be checked"}</td></tr>
        </tbody>
      </table>
      <p className="kyp-src flow">Building facts: <Out href="https://www.cookcountyassessoril.gov/address-search">Cook County Assessor</Out>. Costs: <Out href={PERMITS_PAGE}>City of Chicago building permits</Out>.</p>
    </>
  );
}

export interface RecordedCheck { status: "checking" | "unknown" | "done"; found: RecordedLimit[]; url: string | null }

/** What is recorded against the land. Never says "no easement": the list can't prove that. */
export function RecordedLimits({ status, found, url }: RecordedCheck) {
  const clerk = url ? <Out href={url}>Cook County Clerk</Out> : <>Cook County Clerk</>;
  if (status === "checking") return <div className="kyp-status-empty unknown">The County Clerk's recordings are loading.</div>;
  if (status === "unknown") return <div className="kyp-empty" data-testid="recorded-unknown">The County Clerk's recordings could not be checked. This does not mean there is no easement.</div>;
  if (!found.length) return <div className="kyp-empty" data-testid="recorded-none">None listed by name under this PIN at the {clerk}. An easement can also be written inside a deed, drawn on a plat, or recorded only under the neighbor's PIN. A title search covers those.</div>;
  return <>
    <table className="kyp-dtab" data-testid="recorded-table">
      <thead><tr><th>Document</th><th>Recorded</th><th>Number</th></tr></thead>
      <tbody>{found.map((doc) => <tr key={doc.documentNumber || doc.type + doc.recordedDate}>
        <td>{doc.type}{doc.ended && <span className="why">This may end an earlier one.</span>}</td><td>{doc.recordedDate || "Not listed"}</td>
        <td>{url ? <Out href={url}>{doc.documentNumber || "Open list"}</Out> : doc.documentNumber}</td>
      </tr>)}</tbody>
    </table>
    <p className="kyp-src flow">These can limit where you build or give a neighbor the right to use part of the lot. The document says which part. Source: {clerk}. Find the number in the list to open it.</p>
  </>;
}

export function DevelopmentPotentialSection({ facts, potential: p, homesOnRecord, homesLabel, isCondo, loading, adu, twoFlat, layout, addition, approval = [], recorded, maxHeight, stories, street }: {
  facts: LocationFacts; potential: DevelopmentPotential;
  homesOnRecord: number | null; homesLabel?: string | null; isCondo?: boolean; loading?: boolean;
  /** Left out for a condo unit, whose owner cannot add a home to the building. */
  adu?: AduAnswer | null; twoFlat?: ReturnType<typeof twoFlatRule>;
  /** Left out for a condo unit and when there is no parcel. */
  layout?: { checking: boolean; found: LotLayout | null | undefined; filings?: FiledPlans | null; readingFilings?: boolean; driveway?: DrivewayCheck };
  /** The property's address, for the street's name on the site plan. */
  street?: string | null;
  /** The district's height limit, and the stories on the County's record or the reader's own count. */
  maxHeight?: string | null; stories?: number | string | null;
  /** What City Council could approve beyond as-of-right. */
  approval?: RuleRow[];
  /** Easements and restrictions in the County Clerk's list for this parcel. */
  recorded?: RecordedCheck;
  /** Only for a reader who may add a floor or a roof deck. */
  addition?: Parameters<typeof AdditionTable>[0] | null;
}) {
  if (loading) return <div className="kyp-status-empty unknown">Building and lot sizes are loading.</div>;
  const zoning = facts.zoning ?? "";
  const planned = /^PD/i.test(zoning);
  const uses = planned ? null : groupUses(zoning, facts.officialAreas?.lot);
  const homesAllowedHere = planned || !uses ? null : [...uses.byRight, ...uses.specialUse, ...uses.conditional].some((use) => DWELLINGS.includes(use));
  const over = p.unusedSf != null && p.unusedSf < 0;
  const mapped = isMeasured(layout?.found) ? layout!.found : null, tall = mapped?.building?.height ?? null;
  const compared = p.currentFar != null && p.maxFar != null && p.maxSf != null;
  const used = compared ? (p.currentFar! / p.maxFar!) * 100 : 0;
  const lotNote = !p.lotSf ? "Not on record" : {
    entered: "the size you entered", county: "county record", map: "measured from the City parcel map; no county record", mixed: "county record and City parcel map",
  }[p.lotSource!];
  const room = mapped && !isCondo && p.unusedSf != null && p.unusedSf > 0 ? additionRoom(mapped, zoning, maxHeight, homesOnRecord === 1) : null;
  const onFile = layout?.driveway && !layout.driveway.checking ? drivewayAnswer(layout.driveway.photo, layout.driveway.said).found : "unknown";
  const sides = mapped ? mapped.filed?.sides ?? mapped.sides : [], wider = [...sides].sort((x, y) => y.feet - x.feet)[0];
  const plan: PlanOptions = {
    street: street?.split(",")[0].replace(/^\d+(?:-\d+)?\s+(?:[NSEW]\s+)?/i, "") || null, coachHouse: adu?.allowed === "yes",
    sideAddition: room?.side && room.side.byRight >= 3 ? { side: room.side.side, feet: room.side.byRight } : null,
    driveway: (onFile === "confirmed" || onFile === "photo") && wider?.feet >= 7 ? wider.side : null,
  };
  const sub = buildSubsectionNumbers([["layout", !!layout], ["floor", true], ["room", !!room], ["homes", true], ["approval", approval.length > 0], ["recorded", !!recorded], ["addition", !!addition], ["adu", !!adu], ["lot", !planned]]);
  return (
    <div data-testid="development-potential">
      <div className="kyp-blocks four" data-testid="development-potential-blocks">
        <div className="kyp-block dark">
          <div className="bv">{p.vacant ? "None" : p.buildingSf == null ? "—" : n(p.buildingSf)}{!!p.buildingSf && <u>sf</u>}</div>
          <div><div className="bl">Existing building</div><div className="bd">{p.vacant ? "The county classes this as vacant land" : p.buildingSf == null ? "Building size not on record" : isCondo ? "The whole condo building" : "Recorded building size"}</div></div>
        </div>
        <div className="kyp-block ind">
          <div className="bv">{p.maxSf == null ? "—" : n(p.maxSf)}{p.maxSf != null && <u>sf</u>}</div>
          <div><div className="bl">Zoning maximum</div><div className="bd">{p.maxSf != null ? `As-of-right: ${n(p.lotSf!)} sq ft lot × FAR ${p.maxFar}` : planned ? "Set by the planned development" : !p.lotSf ? "Lot size not on record" : "Limit not on record"}</div></div>
        </div>
        <div className={`kyp-block ${over ? "orange" : "slate"}`}>
          <div className="bv">{p.unusedSf == null ? "—" : n(Math.abs(p.unusedSf))}{p.unusedSf != null && <u>sf</u>}</div>
          <div><div className="bl">{over ? "Over the zoning maximum" : "Unused floor area"}</div><div className="bd">{p.unusedSf == null ? "Needs both sizes and the zoning limit" : "As-of-right maximum minus existing building"}</div></div>
        </div>
        <div className="kyp-block ind">
          <div className="bv">{homesAllowedHere === false ? "None" : p.homesAllowed == null ? "—" : p.homesAllowed || "<1"}</div>
          <div><div className="bl">Homes the lot size allows</div><div className="bd">{homesAllowedHere === false ? `Homes are not an allowed use in ${zoning}`
            : p.homesAllowed == null ? planned ? "Set by the planned development" : "Lot size or limit not on record"
            : p.byTwoFlatRule ? `Two-flat rule: ${n(p.lotSf!)} sq ft lot, 3,000 needed` : `As-of-right: ${n(p.lotSf!)} sq ft ÷ ${n(p.lotAreaPerHome!)} per home`}</div></div>
        </div>
      </div>

      {layout && <section data-testid="development-layout">
        <KypSubhead subsection={sub.layout}><span className="lbl">Lot & Building Layout</span><span className="ct">in feet · from {MAPPED_YEAR} maps</span><span className="rule" /></KypSubhead>
        <div><LotLayoutTable {...layout} plan={plan} /></div>
      </section>}

      <section id="far-analysis" data-testid="development-envelope">
        <KypSubhead subsection={sub.floor}><span className="lbl">Existing Building & What Zoning Allows</span><span className="ct">as-of-right · FAR = floor area ÷ lot size</span><span className="rule" /></KypSubhead>
        <div>
          {compared && <div className="kyp-far" style={{ marginBottom: 14 }}>
            <div className="kyp-farhd"><span className="l">Zoning maximum used</span><span className="p">{used.toFixed(used < 10 ? 1 : 0)}<u>%</u></span></div>
            <div className="kyp-farbar">
              {used > 0 && <span className="built" style={{ width: `${Math.min(100, used)}%`, ...(used < 25 ? { paddingLeft: 0 } : {}) }}>{used >= 25 && <span>BUILT · FAR {p.currentFar!.toFixed(2)}</span>}</span>}
              {used < 100 && <span className="head" style={{ width: `${100 - used}%`, ...(used > 80 ? { paddingRight: 0 } : {}) }}>{used <= 80 && <span>UNUSED · FAR {(p.maxFar! - p.currentFar!).toFixed(2)}</span>}</span>}
            </div>
            <div className="kyp-farscale"><span>0</span><span>FAR {p.maxFar} zoning maximum</span></div>
          </div>}
          <div className="kyp-tscroll"><table className="kyp-dtab" data-testid="development-floor-table">
            <thead><tr><th>Measure</th><th>Now</th><th>Allowed</th></tr></thead>
            <tbody>
              <tr><td>Floor area<span className="why">{p.lotSf ? `On a ${n(p.lotSf)} sq ft lot, ` : "Lot size "}{lotNote[0].toLowerCase() + lotNote.slice(1)}{p.companionLotMissing && ". The second parcel's size is not on record and is not included"}</span></td><td>{p.vacant ? "No building" : p.buildingSf == null ? "Not on record" : `${n(p.buildingSf)} sf`}</td><td>{p.maxSf != null ? `${n(p.maxSf)} sf` : planned ? PLANNED : "Not on record"}</td></tr>
              <tr><td>FAR</td><td>{p.currentFar == null ? "—" : p.currentFar.toFixed(2)}</td><td>{p.maxFar?.toFixed(2) ?? (planned ? PLANNED : "—")}</td></tr>
              {!isCondo && <tr data-testid="development-height"><td>Height{tall != null && <span className="why">{HEIGHT_NOTE}.{mapped?.since?.length ? " A later permit may have changed this." : ""}</span>}</td>
                <td>{p.vacant ? "No building" : tall != null ? `About ${tall} ft at the highest point` : layout?.checking ? "Measuring…" : "Not on record"}</td><td>{planned ? PLANNED : heightText(maxHeight) ?? "Not on record"}</td></tr>}
              {!isCondo && !p.vacant && <tr><td>Stories</td><td>{stories || "Not on record"}</td><td>{planned ? PLANNED : "Limited by height"}</td></tr>}
              <tr><td>Homes{homesOnRecord != null && homesLabel && <span className="why">Now: {homesLabel[0].toLowerCase() + homesLabel.slice(1)}</span>}{homesAllowedHere !== false && p.homesAllowed != null && <span className="why">{p.homesAllowed === 0 ? "The lot is smaller than the standard area for one home. Exceptions for existing lots are not counted." : p.byTwoFlatRule ? "Allowed: as one two-flat building" : "Allowed: standard homes for this lot size, before any bonus or exception"}</span>}</td><td>{homesOnRecord ?? (p.vacant ? "No building" : "Not on record")}</td><td>{homesAllowedHere === false ? "None" : p.homesAllowed == null ? planned ? PLANNED : "—" : p.homesAllowed || "Less than 1"}</td></tr>
              {!p.vacant && !isCondo && p.unusedSf != null && <tr data-testid="development-addition-room"><td><b>Room for an addition</b><span className="why">{over ? "The building is already over the zoning maximum, so an addition needs City approval." : "The unused floor area. It can go up, back or to the side. Yard, height and parking rules can bring it down."}</span></td><td colSpan={2}><b>{over || p.unusedSf === 0 ? "None as-of-right" : `Up to ${n(p.unusedSf)} sf`}</b></td></tr>}
            </tbody>
          </table></div>
        </div>
      </section>

      {room && <section data-testid="development-room">
        <KypSubhead subsection={sub.room}><span className="lbl">Where an Addition Could Go</span><span className="ct">up, back or to the side · approximate</span><span className="rule" /></KypSubhead>
        <div>
          <div className="kyp-tscroll"><table className="kyp-dtab" data-testid="development-room-table">
            <thead><tr><th>Direction</th><th>By right</th><th>With City approval</th></tr></thead>
            <tbody>{roomRows(room).map((row) => <tr key={row.way}><td><b>{row.way}</b><span className="why">{row.why}</span></td><td>{row.byRight}</td><td>{row.approval}</td></tr>)}</tbody>
          </table></div>
          <p className="kyp-src flow">{ROOM_NOTE} Rules: <Out href={CODE}>Chicago Zoning Ordinance</Out>, sections 17-2-0306, 17-2-0309, 17-2-0311 and 17-13-1003.</p>
        </div>
      </section>}

      <section data-testid="development-homes">
        <KypSubhead subsection={sub.homes}><span className="lbl">What Buildings Are Allowed?</span><span className="ct">as-of-right{zoning && ` in ${zoning}`}</span><span className="rule" /></KypSubhead>
        <div>
          <table className="kyp-dtab" data-testid="development-homes-table">
            <thead><tr><th>Measure</th><th>This property</th></tr></thead>
            <tbody>
              {uses && <tr data-testid="development-buildings"><td>Main building<span className="why">{uses.conditional.some((u) => DWELLINGS.includes(u)) ? `Depends on the special district: ${uses.conditional.filter((u) => DWELLINGS.includes(u)).map(building).join(", ")}. See Special District Rules.` : "Allowed by right in this zoning district"}</span></td><td>{uses.byRight.filter((u) => DWELLINGS.includes(u)).map(building).join(", ") || "No homes by right"}</td></tr>}
              {adu && <tr><td>Coach house or garden unit<span className="why">Details are in the part on coach houses below.</span></td><td>{adu.answer}</td></tr>}
              {homesAllowedHere !== false && <tr><td>Lot area needed per home</td><td>{p.lotAreaPerHome ? `${n(p.lotAreaPerHome)} sf` : planned ? PLANNED : "—"}</td></tr>}
              {twoFlat && <tr><td>Two-flat on a smaller lot<span className="why">1,500 sq ft of lot per home instead of 2,500. {twoFlat.why} <Out href={ORDINANCES.twoFlat.url}>{ORDINANCES.twoFlat.label} ↗</Out></span></td><td data-testid="development-two-flat">{{ yes: "Applies", no: "Does not apply", close: "Too close to call", unknown: /^Counting/.test(twoFlat.why) ? "Checking…" : "Could not be counted" }[twoFlat.applies]}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {approval.length > 0 && <section data-testid="development-approval">
        <KypSubhead subsection={sub.approval}><span className="lbl">With City Approval</span><span className="ct">not as-of-right · needs a City Council vote</span><span className="rule" /></KypSubhead>
        <div><RuleTable rows={approval} testId="development-approval-table" /></div>
      </section>}

      {recorded && <section data-testid="development-recorded">
        <KypSubhead subsection={sub.recorded}><span className="lbl">Easements & Recorded Restrictions</span><span className="ct">from the County Clerk's recordings</span><span className="rule" /></KypSubhead>
        <div><RecordedLimits {...recorded} /></div>
      </section>}

      {addition && <section data-testid="development-addition">
        <KypSubhead subsection={sub.addition}><span className="lbl">Before Building Up</span><span className="ct">another floor or a roof deck</span><span className="rule" /></KypSubhead>
        <div><AdditionTable {...addition} /></div>
      </section>}

      {adu && <section data-testid="development-adu">
        <KypSubhead subsection={sub.adu}><span className="lbl">Coach house & garden unit (ADU)</span><span className="ct">rules in effect since April 2026</span><span className="rule" /></KypSubhead>
        <div>
          <div className={`kyp-verdict ${adu.allowed === "yes" ? "ok" : adu.allowed === "no" ? "no" : "watch"}`} style={{ marginBottom: 14 }}>
            <span className="vk">Can a home be added here?</span>
            <div className="vh" data-testid="development-adu-answer">{adu.answer}</div>
            <p className="vp">{adu.why}</p>
          </div>
          {adu.rows.length > 0 && <RuleTable rows={adu.rows} testId="development-adu-table" />}
        </div>
      </section>}

      {!planned && <section data-testid="development-lot">
        <KypSubhead subsection={sub.lot}><span className="lbl">Lot conditions</span><span className="ct">against today's zoning</span><span className="rule" /></KypSubhead>
        <div>
          <table className="kyp-dtab" data-testid="development-lot-table">
            <thead><tr><th>Condition</th><th>This property</th></tr></thead>
            <tbody>{lotConditions(p, homesOnRecord, homesAllowedHere !== false).map((row) => <tr key={row.label}>
              <td>{row.label}{row.detail && <span className="why">{row.detail}</span>}</td><td>{row.answer}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>}

      <p className="kyp-src flow">
        Building size and recorded lot size: <Out href="https://www.cookcountyassessoril.gov/address-search">Cook County Assessor</Out>, unless you entered your own. The county's building size is not a zoning measurement, so FAR here is an estimate.{" "}
        {tall != null && <>Building height: <Out href={BUILDING_MAP.url}>{BUILDING_MAP.label}</Out>. </>}
        {(p.lotSource === "map" || p.lotSource === "mixed") && <>Measured lot size: <Out href={PARCEL_MAP}>City of Chicago parcel map</Out>. </>}
        Limits: <Out href={CODE}>Chicago Zoning Ordinance, Title 17</Out>. As-of-right means without a variance or zoning change. Height, parking and setbacks also apply; see Zoning & Allowed Uses.{" "}
        {adu && <>ADU: <Out href={ADU_PAGE}>City of Chicago</Out>. The City decides at pre-approval.</>}
      </p>
    </div>
  );
}
