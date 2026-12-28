import { NONCONFORMING_LINK, ZONING_CHECK_LINK } from "@shared/currentUse";
import type { ZoningInfo } from "@shared/schema";
import { districtIntro, type RuleRow } from "@shared/lotRules";
import { districtsListing, groupUses, type ZoningAnswer } from "@shared/specialDistricts";
import type { OfficialAreas } from "@shared/officialAreas";
import type { SimilarCases, WardFilings } from "@shared/zoningFilings";
import { KypSubhead } from "./AccordionSection";
import { Out, SpecialDistrictRules, ZoningLimits, ZoningLotRules, ZoningSource, ZoningUses } from "./ZoningBlocks";
import { FilingsSource, SimilarDecisions, WardFilers } from "./ZoningFilings";

const Block = ({ tone, value, label, note }: { tone: string; value: React.ReactNode; label: string; note: React.ReactNode }) =>
  <div className={`kyp-block ${tone}`}><div className="bv">{value}</div><div><div className="bl">{label}</div><div className="bd">{note}</div></div></div>;
const Step = ({ n, children }: { n: number; children: React.ReactNode }) => <li><i>{n}</i><span>{children}</span></li>;

export interface ZoningSectionProps {
  zoning: string;
  info: ZoningInfo | null | undefined;
  areas?: OfficialAreas | null;
  use: string | null;
  answer: ZoningAnswer | null;
  isAdu: boolean;
  /** A home, which has no competitors to count. */
  isHome?: boolean;
  license: string | null;
  nearbyCount: number | string;
  ward: number | null;
  filings?: WardFilings;
  filingsError?: boolean;
  similar?: SimilarCases | null;
  searchBy?: string | null;
  districtRules?: RuleRow[];
  /** The lots on the block are still being counted. */
  countingBlock?: boolean;
  /** Past cases at this property, as the section's last numbered part. Left out when the owner removed it. */
  history?: (subsection: number) => React.ReactNode;
}

export function ZoningSection(p: ZoningSectionProps) {
  const { zoning, info, areas, use, answer } = p;
  let n = 0;
  const isPd = /^PD/i.test(zoning);
  const pdName = zoning.replace(/^PD\s*-?\s*/i, "Planned Development ");
  const wardName = p.ward ? `Ward ${p.ward}` : "The ward";

  if (isPd) return (
    <>
      <div className="kyp-blocks hero one"><Block tone="ind count" value={zoning} label="Zoning district" note="Planned Development" /></div>
      <KypSubhead subsection={++n}><span className="lbl">The ruling</span>{use && <span className="ct">{use}</span>}</KypSubhead>
      <div><div className="kyp-status-empty unknown" data-testid="verdict-planned-development">
        This parcel is in {pdName}. Its adopted ordinance sets the allowed uses, size, height and parking.
        {use && <> This report cannot say whether {use} is permitted without it.</>}
      </div></div>
      <ZoningLotRules subsection={++n} zoning={zoning} areas={areas} />
      {p.history?.(++n)}
      <ZoningSource zoning={zoning} areas={areas} searchBy={p.searchBy} />
    </>
  );

  const permission = answer?.permission;
  const kind = permission === "special_use" ? "zba" : permission === "not_allowed" && !answer?.prohibitedBy ? "rezoning" : null;
  const listing = use ? districtsListing(use) : null;
  const special = p.filings?.zba.special;
  const ruled = !!use && !!answer && !!permission;
  const similar = kind === "zba" ? p.similar : null;
  const at = {
    ruling: ruled ? ++n : 0, similar: similar ? ++n : 0, limits: info ? ++n : 0, lot: ++n, district: p.districtRules?.length ? ++n : 0, uses: groupUses(zoning, areas?.lot) ? ++n : 0,
    history: p.history ? ++n : 0, filers: ++n,
  };
  const flagged = areas?.lot?.status === "yes" && (areas.lot.pedestrianStreet || areas.lot.specialDistricts.length > 0);

  const withArticle = /^[aeiou]/i.test(use ?? "") ? "An" : "A";
  const headline = {
    permitted: { tone: "grn", value: "By right", note: answer?.standing ? "Already here, and it can stay" : "No Zoning Board hearing, no City Council" },
    special_use: { tone: "orange", value: "Special use", note: "Zoning Board of Appeals" },
    conditional: { tone: "orange", value: "Check conditions", note: "The answer depends on the details" },
    not_allowed: answer?.existing === "grandfathered" ? { tone: "grn", value: "Grandfathered in", note: "Already here, and it can stay" } : answer?.existing === "here" ? { tone: "grn", value: "Already here", note: "It has its own approval" } : answer?.existing === "unsettled" ? { tone: "orange", value: "Not settled", note: "Here today, after a long gap" } : answer?.prohibitedBy
      ? { tone: "red", value: "Not allowed", note: "Prohibited by the special district" }
      : { tone: "red", value: "Not allowed", note: "Needs a rezoning by City Council" },
  };

  return (
    <>
      {!use || !answer || !permission ? (
        <div className="kyp-blocks hero one"><Block tone="ind count" value={zoning} label="Zoning district" note={info?.name || zoning} /></div>
      ) : (
        <>
          <div className={`kyp-blocks${answer.prohibitedBy || p.isHome && (permission === "permitted" || permission === "conditional") ? " hero two" : ""}`}>
            <Block {...headline[permission]} label="Zoning check" />
            <Block tone="ind" value={zoning} label="Zoning district"
              note={permission === "conditional" && groupUses(zoning) ? "Use listed with a condition" : permission === "conditional" || answer.prohibitedBy ? info?.name || zoning : permission === "not_allowed" ? "Use not listed in this district" : "Use listed in this district"} />
            {answer.prohibitedBy ? null : permission === "permitted" || permission === "conditional"
              ? p.isHome ? null : <Block tone="dark" value={p.nearbyCount} label="Same use within ½ mi" note={`${use} · Google Maps`} />
              : permission === "special_use"
                ? <Block tone="dark" value={special ? `${special.granted} of ${special.total}` : "—"} label={`Special uses granted, ${wardName}`} note={p.filings ? `Cases filed since ${p.filings.since} · city docket` : "City docket"} />
                : <Block tone="dark" value={listing ? listing.families.length > 4 ? `${listing.families.length} types` : listing.families.join(", ") : "None"} label="Districts that list this use"
                    note={listing ? listing.families.length > 4 ? `${listing.families.join(", ")} · ${listing.by.toLowerCase()}` : listing.by : "in the use table"} />}
          </div>
          <KypSubhead subsection={at.ruling}><span className="lbl">The ruling</span><span className="ct">{use}</span></KypSubhead>
          <div>
            {permission === "permitted" && (
              <div className="kyp-verdict ok" data-testid="verdict-permitted">
                <span className="vk">Allowed by right</span>
                <div className="vh">{answer.standing ? "Already here, and it can stay" : "No zoning relief needed"}</div>
                {answer.standing ? <p className="vp">{answer.message}</p> : <p className="vp">{withArticle} <b>{use}</b> is permitted <b>as-of-right</b> in {zoning}. No special use or variation is needed for the use itself.</p>}
                {p.isAdu && <p className="vp mt-1">{answer.message}</p>}
                <div className="kyp-yn">
                  <div className="r y"><span className="m">✓</span><span>No Zoning Board hearing or City Council zoning approval for this use.</span></div>
                  {flagged && <div className="r w"><span className="m">!</span><span>This lot has extra rules. See “Extra rules on this lot” below before you build.</span></div>}
                  {!p.isAdu && p.license && <div className="r w"><span className="m">!</span><span>Check applicable licensing: {p.license}.</span></div>}
                </div>
              </div>
            )}
            {permission === "conditional" && (
              <div className="kyp-verdict watch" data-testid="verdict-conditional">
                <span className="vk">Check conditions</span>
                <div className="vh">The answer depends on the details</div>
                <p className="vp">{answer.message}</p>
              </div>
            )}
            {answer.existing && (
              <div className={`kyp-verdict ${answer.existing === "unsettled" ? "watch" : "ok"}`} data-testid="verdict-existing">
                <span className="vk">{answer.existing === "grandfathered" ? "Grandfathered in" : answer.existing === "here" ? "Already here" : "Already here, right to stay not settled"}</span>
                <div className="vh">{answer.existing === "unsettled" ? "A long gap in the licenses leaves one question" : /City Council has to approve/.test(answer.message) ? "It can stay, but a new operator needs approval" : "It can stay"}</div>
                <p className="vp">{answer.message}</p>
                <p className="kyp-src flow">Proof: the licenses and dates in Business License History. Rules: <a href={NONCONFORMING_LINK} target="_blank" rel="noopener noreferrer">Chicago Zoning Ordinance 17-15-0304</a> and the City's <a href={ZONING_CHECK_LINK} target="_blank" rel="noopener noreferrer">zoning check for business licenses</a>.</p>
              </div>
            )}
            {permission === "special_use" && !answer.existing && (
              <div className="kyp-verdict watch" data-testid="verdict-special-use">
                <span className="vk">Special use required</span>
                <div className="vh">A hearing, not a rezoning</div>
                <p className="vp">{withArticle} <b>{use}</b> is <b>not by-right</b> in {zoning}. It needs Special Use approval from the Zoning Board of Appeals.</p>
                <ol className="kyp-path">
                  <Step n={1}><b>File for a special use</b> with the Zoning Board of Appeals.</Step>
                  <Step n={2}><b>Public hearing.</b> The Board grants or denies the special use.</Step>
                  <Step n={3}><b>{wardName} alderperson.</b> Talk to the office before filing.</Step>
                  <Step n={4}><b>Zoning attorney.</b> The list below shows who has filed in this ward.</Step>
                </ol>
              </div>
            )}
            {permission === "not_allowed" && !answer.existing && (answer.prohibitedBy ? (
              <div className="kyp-verdict no" data-testid="verdict-prohibited">
                <span className="vk">Not permitted</span>
                <div className="vh">{answer.nearTransit ? "Something larger fits, so a new one can't be built here" : answer.byBlock ? "The homes on this block rule it out" : "The special district prohibits this use"}</div>
                {answer.byBlock || answer.nearTransit ? <p className="vp">{answer.message}</p> : <p className="vp">The <b>{answer.prohibitedBy}</b> prohibits this use, <b>{use}</b>, on this lot. A rezoning changes the district, not the overlay.</p>}
              </div>
            ) : (
              <div className="kyp-verdict no" data-testid="verdict-not-permitted">
                <span className="vk">Not permitted</span>
                <div className="vh">A map amendment, not a variation</div>
                <p className="vp">{withArticle} <b>{use}</b> is not an allowed use in {zoning}. It would need a <b>Map Amendment (rezoning)</b> passed by City Council.</p>
                {p.isAdu && <p className="vp mt-1">{answer.message}</p>}
                <ol className="kyp-path">
                  <Step n={1}><b>Rezoning ordinance</b> introduced in City Council and sent to the zoning committee.</Step>
                  <Step n={2}><b>{wardName} alderperson.</b> Talk to the office before filing.</Step>
                  <Step n={3}><b>Zoning attorney.</b> The list below shows who has filed rezonings in this ward.</Step>
                </ol>
              </div>
            ))}
            {answer.unchecked && <p className="kyp-note" data-testid="special-district-unchecked">This lot is also in the {answer.unchecked}. Its own rules are not in this report yet and could change this answer.{answer.uncheckedLink && <> <Out href={answer.uncheckedLink}>Read them in the City code ↗</Out></>}</p>}
          </div>
          {similar && <SimilarDecisions subsection={at.similar} use={use} data={similar} />}
        </>
      )}
      {info && <ZoningLimits subsection={at.limits} zoning={zoning} info={info} areas={areas} />}
      <ZoningLotRules subsection={at.lot} zoning={zoning} areas={areas} />
      {!!at.district && <SpecialDistrictRules subsection={at.district} rows={p.districtRules!} checking={p.countingBlock} intro={districtIntro(areas?.lot)} />}
      <ZoningUses subsection={at.uses} zoning={zoning} areas={areas} settled={use && answer?.byBlock ? { use, answer } : null} />
      {info?.description && <p className="kyp-note"><b>{zoning}:</b> {info.description}</p>}
      {p.history?.(at.history)}
      {kind && p.ward && (
        <div id="print-section-zba"><WardFilers subsection={at.filers} kind={kind} data={p.filings} isError={p.filingsError} /></div>
      )}
      <ZoningSource zoning={zoning} areas={areas} searchBy={p.searchBy}>
        {kind && p.ward ? <FilingsSource data={p.filings} kind={kind} /> : null}
      </ZoningSource>
    </>
  );
}
