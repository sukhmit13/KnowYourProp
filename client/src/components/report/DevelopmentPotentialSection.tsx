import type { LocationFacts } from "@shared/schema";
import { groupUses } from "@shared/specialDistricts";
import type { DevelopmentPotential } from "@/lib/developmentPotential";
import { buildSubsectionNumbers, KypSubhead } from "./AccordionSection";
import { CODE, Out } from "./ZoningBlocks";

const ADU_PAGE = "https://www.chicago.gov/city/en/sites/additional-dwelling-units-ordinance/home/requirements.html";
const PARCEL_MAP = "https://gisapps.cityofchicago.org/arcgis/rest/services/ExternalApps/operational/MapServer/1";
const n = (value: number) => value.toLocaleString("en-US");
const DWELLINGS = ["Detached House", "Two-Flat", "Townhouse", "Multi-Unit Residential"];

/** Whether the City allows a coach house or an extra unit here. */
export function aduAnswer(facts: Pick<LocationFacts, "zoning" | "aduZone" | "aduZoneLimitations" | "aduCheck">): { answer: string; why?: string } {
  const zoning = facts.zoning?.toUpperCase() ?? "";
  if (/^PD/.test(zoning)) return { answer: "Set by the planned development" };
  if (facts.aduZone) {
    const limits = facts.aduZoneLimitations && facts.aduZoneLimitations !== "No Limitations" ? facts.aduZoneLimitations : null;
    return { answer: "Yes", why: facts.aduZone === "Zoning-Eligible"
      ? `Allowed in ${facts.zoning}.` : `Inside a City-approved area for ${facts.zoning} lots.${limits ? ` Conditions: ${limits}.` : ""}` };
  }
  if (facts.aduCheck?.status === "unknown") return { answer: "Could not be checked", why: "The City's map did not answer." };
  if (/^RS/.test(zoning)) return { answer: "No", why: `${facts.zoning} lots qualify only inside a City-approved area, and this one is outside.` };
  const uses = groupUses(facts.zoning);
  return uses?.conditional.some((use) => /^Accessory Dwelling/.test(use)) ? { answer: "Depends on a condition", why: "City use table." } : { answer: "No", why: `Not allowed in ${facts.zoning}.` };
}

export function DevelopmentPotentialSection({ facts, potential: p, homesOnRecord, homesLabel, isCondo, loading }: {
  facts: LocationFacts; potential: DevelopmentPotential;
  homesOnRecord: number | null; homesLabel?: string | null; isCondo?: boolean; loading?: boolean;
}) {
  if (loading) return <div className="kyp-status-empty unknown">Building and lot sizes are loading.</div>;
  const zoning = facts.zoning ?? "";
  const planned = /^PD/i.test(zoning);
  const uses = planned ? null : groupUses(zoning, facts.officialAreas?.lot);
  const homesAllowedHere = planned || !uses ? null : [...uses.byRight, ...uses.specialUse, ...uses.conditional].some((use) => DWELLINGS.includes(use));
  const over = p.unusedSf != null && p.unusedSf < 0;
  const compared = p.currentFar != null && p.maxFar != null && p.maxSf != null;
  const used = compared ? (p.currentFar! / p.maxFar!) * 100 : 0;
  const lotNote = !p.lotSf ? "Not on record" : {
    entered: "the size you entered", county: "county record", map: "measured from the City parcel map; no county record", mixed: "county record and City parcel map",
  }[p.lotSource!];
  const sub = buildSubsectionNumbers([["floor", true], ["homes", true]]);
  const adu = aduAnswer(facts);
  return (
    <div data-testid="development-potential">
      <div className="kyp-blocks four" data-testid="development-potential-blocks">
        <div className="kyp-block dark">
          <div className="bv">{p.vacant ? "None" : p.buildingSf == null ? "—" : n(p.buildingSf)}{!!p.buildingSf && <u>sf</u>}</div>
          <div><div className="bl">Existing building</div><div className="bd">{p.vacant ? "The county classes this as vacant land" : p.buildingSf == null ? "Building size not on record" : isCondo ? "The whole condo building" : "Recorded building size"}</div></div>
        </div>
        <div className="kyp-block ind">
          <div className="bv">{p.maxSf == null ? "—" : n(p.maxSf)}{p.maxSf != null && <u>sf</u>}</div>
          <div><div className="bl">Zoning maximum</div><div className="bd">{p.maxSf != null ? `${n(p.lotSf!)} sq ft lot × FAR ${p.maxFar}` : planned ? "Set by the planned development" : !p.lotSf ? "Lot size not on record" : "Limit not on record"}</div></div>
        </div>
        <div className={`kyp-block ${over ? "orange" : "slate"}`}>
          <div className="bv">{p.unusedSf == null ? "—" : n(Math.abs(p.unusedSf))}{p.unusedSf != null && <u>sf</u>}</div>
          <div><div className="bl">{over ? "Over the zoning maximum" : "Unused floor area"}</div><div className="bd">{p.unusedSf == null ? "Needs both sizes and the zoning limit" : "Zoning maximum minus existing building"}</div></div>
        </div>
        <div className="kyp-block ind">
          <div className="bv">{homesAllowedHere === false ? "None" : p.homesAllowed == null ? "—" : p.homesAllowed || "<1"}</div>
          <div><div className="bl">Homes the lot size allows</div><div className="bd">{homesAllowedHere === false ? `Homes are not an allowed use in ${zoning}`
            : p.homesAllowed == null ? planned ? "Set by the planned development" : "Lot size or limit not on record"
            : `${n(p.lotSf!)} sq ft ÷ ${n(p.lotAreaPerHome!)} per home`}</div></div>
        </div>
      </div>

      <section id="far-analysis" data-testid="development-envelope">
        <KypSubhead subsection={sub.floor}><span className="lbl">Floor area</span><span className="ct">FAR = floor area ÷ lot size</span><span className="rule" /></KypSubhead>
        <div>
          {compared && <div className="kyp-far" style={{ marginBottom: 14 }}>
            <div className="kyp-farhd"><span className="l">Zoning maximum used</span><span className="p">{used.toFixed(used < 10 ? 1 : 0)}<u>%</u></span></div>
            <div className="kyp-farbar">
              {used > 0 && <span className="built" style={{ width: `${Math.min(100, used)}%`, ...(used < 25 ? { paddingLeft: 0 } : {}) }}>{used >= 25 && <span>BUILT · FAR {p.currentFar!.toFixed(2)}</span>}</span>}
              {used < 100 && <span className="head" style={{ width: `${100 - used}%`, ...(used > 80 ? { paddingRight: 0 } : {}) }}>{used <= 80 && <span>UNUSED · FAR {(p.maxFar! - p.currentFar!).toFixed(2)}</span>}</span>}
            </div>
            <div className="kyp-farscale"><span>0</span><span>FAR {p.maxFar} zoning maximum</span></div>
          </div>}
          <table className="kyp-dtab" data-testid="development-floor-table">
            <thead><tr><th>Measure</th><th>This property</th></tr></thead>
            <tbody>
              <tr><td>Lot size<span className="why">{lotNote[0].toUpperCase() + lotNote.slice(1)}{p.companionLotMissing && ". The second parcel's size is not on record and is not included"}</span></td><td>{p.lotSf ? `${n(p.lotSf)} sf` : "—"}</td></tr>
              <tr><td>Existing building</td><td>{p.vacant ? "Vacant land" : p.buildingSf == null ? "Building size not on record" : `${n(p.buildingSf)} sf`}</td></tr>
              <tr><td>Existing FAR</td><td>{p.currentFar == null ? "—" : p.currentFar.toFixed(2)}</td></tr>
              <tr><td>Zoning maximum FAR</td><td>{p.maxFar ?? (planned ? "Set by the planned development" : "—")}</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section data-testid="development-homes">
        <KypSubhead subsection={sub.homes}><span className="lbl">Homes</span><span className="ct">{zoning}</span><span className="rule" /></KypSubhead>
        <div>
          <table className="kyp-dtab" data-testid="development-homes-table">
            <thead><tr><th>Measure</th><th>This property</th></tr></thead>
            <tbody>
              <tr><td>Homes on record{homesOnRecord != null && homesLabel && <span className="why">{homesLabel[0].toUpperCase() + homesLabel.slice(1)}</span>}</td><td>{homesOnRecord ?? "Not on record"}</td></tr>
              {homesAllowedHere !== false && <>
                <tr><td>Lot area needed per home</td><td>{p.lotAreaPerHome ? `${n(p.lotAreaPerHome)} sf` : planned ? "Set by the planned development" : "—"}</td></tr>
                <tr><td>Homes the lot size allows{p.homesAllowed != null && <span className="why">{p.homesAllowed === 0 ? "The lot is smaller than the standard area for one home. Exceptions for existing lots are not counted." : "Standard homes, before any bonus or exception"}</span>}</td><td>{p.homesAllowed == null ? "—" : p.homesAllowed || "Less than 1"}</td></tr>
              </>}
              <tr><td>Coach house or extra unit (ADU)<span className="why">{adu.why}{adu.answer === "Yes" && <> <Out href={ADU_PAGE}>City requirements ↗</Out></>}</span></td><td data-testid="development-adu">{adu.answer}</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <p className="kyp-src flow">
        Building size and recorded lot size: <Out href="https://www.cookcountyassessoril.gov/address-search">Cook County Assessor</Out>, unless you entered your own. The county's building size is not a zoning measurement, so FAR here is an estimate.{" "}
        {(p.lotSource === "map" || p.lotSource === "mixed") && <>Measured lot size: <Out href={PARCEL_MAP}>City of Chicago parcel map</Out>. </>}
        Limits: <Out href={CODE}>Chicago Zoning Ordinance, Title 17</Out>. Height, parking and setbacks also apply; see Zoning & Allowed Uses.{" "}
        ADU: <Out href={ADU_PAGE}>City of Chicago</Out>.
      </p>
    </div>
  );
}
