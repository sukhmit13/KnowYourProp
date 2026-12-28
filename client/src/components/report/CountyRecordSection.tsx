import { buildingAddressKey } from "@shared/addressUnit";
import React, { useState } from "react";
import { ExternalLink, Info, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { KypSubhead } from "@/components/report/AccordionSection";
import { PinEntry } from "./ParcelNotice";
import { CountyLookupStatus } from "./CountyLookupStatus";
import type { CountyLookupState } from "@/lib/countyLookupState";
import { classCode, classMeaning } from "@shared/assessorClasses";
import { countyUnits, type CountyBuilding, type FiledResidence, type propertyUnits } from "@shared/propertyUnits";
import { residenceNote, unitMatch, ZONING_CERTIFICATE_URL, type UnitCheck } from "@shared/unitCheck";

type TaxRecord = any;
type LookupRecord = any;

interface CountyRecordSectionProps {
  propertyTaxData: TaxRecord | null | undefined;
  pinLookupData: LookupRecord | null | undefined;
  isLoadingPropertyTax: boolean;
  isLoadingPinLookup: boolean;
  refreshPropertyTax: { mutate: (pin: string) => void; isPending: boolean };
  submittedPin: string | null;
  confirmedPin?: string | null;
  /** Saves a PIN with the report. Absent on a shared report. */
  onConfirmPin?: (pin: string | null) => void;
  lookupState?: CountyLookupState;
  onRetryLookup?: () => void;
  run: any;
  showManualEntryForm: boolean;
  setShowManualEntryForm: (value: boolean) => void;
  manualBuildingSqFt: string;
  setManualBuildingSqFt: (value: string) => void;
  manualLandSqFt: string;
  setManualLandSqFt: (value: string) => void;
  manualStories: string;
  setManualStories: (value: string) => void;
  handleSaveManualProperty: () => void;
  updateManualProperty: { isPending: boolean };
  homes: ReturnType<typeof propertyUnits>;
  unitCheck?: UnitCheck | null;
  filedResidence?: FiledResidence | null;
  onSaveUnits?: (units: number | null) => void;
  /** Historic status, as the last numbered part. It has its own source, so it shows even when the county record fails. */
  historic?: (subsection: number) => React.ReactNode;
}

function numberValue(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function fmtNumber(value: unknown): string {
  const n = numberValue(value);
  return n === null ? "Not recorded" : n.toLocaleString("en-US");
}

function fmtMoney(value: unknown): string {
  const n = numberValue(value);
  return n === null ? "Not recorded" : `$${n.toLocaleString("en-US")}`;
}

function fmtPercent(value: unknown, digits = 1): string {
  const n = numberValue(value);
  return n === null ? "Not recorded" : `${(n * 100).toFixed(digits)}%`;
}

function cleanYear(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  return String(value).replace(/\.0$/, "");
}

function pinLabel(pin: unknown): string {
  const digits = String(pin ?? "").replace(/\D/g, "");
  return digits.length === 14
    ? digits.replace(/(\d{2})(\d{2})(\d{3})(\d{3})(\d{4})/, "$1-$2-$3-$4-$5")
    : String(pin ?? "Not recorded");
}

function sourceLabel(source: string | undefined): string {
  if (source === "exempt_api") return "Exempt-property assessment record";
  if (source === "commercial_api") return "Cook County Assessor commercial record";
  if (source === "cache") return "Cook County record";
  return "Cook County Assessor record";
}

interface Fact { label: string; value: React.ReactNode; sub?: React.ReactNode; wide?: boolean }

const sameBuilding = (a: string | null | undefined, b: string) => !!a && buildingAddressKey(a) === buildingAddressKey(b);
const blank = (value: unknown) => value === null || value === undefined || value === "";

function RecordField({ label, value, sub, wide }: Fact) {
  return (
    <div className={`kyp-rec${wide ? " w2" : ""}`}>
      <div className="l">{label}</div>
      <div className="v">{value}</div>
      {sub ? <div className="s">{sub}</div> : null}
    </div>
  );
}

const plural = (count: number, one: string) => `${count.toLocaleString("en-US")} ${one}${count === 1 ? "" : "s"}`;

function Tile({ label, value, sub, tone = "dark" }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "ind" | "dark" }) {
  return (
    <div className={`kyp-tile ${tone}`}>
      <div className="l">{label}</div>
      <span className="n">{value ?? "—"}</span>
      {sub ? <div className="s">{sub}</div> : null}
    </div>
  );
}

/** What each source says about the number of homes, and the one number the report uses. */
function UnitSources({ homes, check, residence, rangeText, previous, saving, onSave }: {
  check?: UnitCheck | null; residence?: FiledResidence | null;
  homes: ReturnType<typeof propertyUnits>; rangeText: string | null; previous: { dwellings: number; year: number } | null; saving: boolean; onSave?: (units: number | null) => void;
}) {
  const [entry, setEntry] = useState("");
  const entered = /^[1-9]\d{0,3}$/.test(entry.trim()) ? Number(entry) : null;
  const permit = homes.permit;
  const match = check ? null : unitMatch(homes);
  // One source with nothing to compare fits in the heading line.
  const only = homes.claims.length === 1 && homes.source === homes.claims[0].source ? homes.claims[0] : null;
  const when = (date: string) => /^\d{4}-\d{2}-\d{2}/.test(date) ? new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : date;
  const notes: Record<string, React.ReactNode> = {
    county: previous ? `${previous.dwellings} recorded in ${previous.year}` : null,
    sale: homes.sale ? <>reported by the buyer and seller{homes.sale.earlier.map(e => ` · ${e.count} on the ${when(e.date)} filing`)}{homes.sale.url && <> · <a className="underline" style={{ color: "var(--kyp-indigo)" }} href={homes.sale.url} target="_blank" rel="noopener noreferrer">State filing</a></>}</> : null,
    listing: "stated by the seller",
    permit: permit ? `${permit.from ? `changes ${permit.from} to ${permit.count} · ` : ""}${permit.complete ? "closed as complete" : "not closed as complete"}${permit.permit ? ` · #${permit.permit}` : ""}` : null,
  };
  return (
    <div className="kyp-unitwrap" data-testid="county-unit-sources">
      <div className="kyp-unithd">
        <span className="l">Number of homes, by source</span>
        <span className="tot">the report uses <b>{homes.count ?? "no number"}</b>{homes.count !== null && <> · {homes.label}{only?.date ? `, ${when(only.date)}` : ""}</>}{only && notes[only.source] ? <> · {notes[only.source]}</> : null}</span>
        {homes.claims.length > 1 && <span className={`tag ${homes.disagree ? "uneven" : "known"}`}>{homes.disagree ? "Sources differ" : "Sources agree"}</span>}
      </div>
      {homes.claims.length > 0 && !only && <div className="kyp-units">
        {homes.claims.map(claim => (
          <div className={`u${homes.source === claim.source ? " used" : ""}`} key={claim.source} data-testid={`unit-source-${claim.source}`}>
            <div className="n">{claim.label}{claim.date ? ` · ${when(claim.date)}` : ""}</div>
            <div className="c">{claim.count}</div>
            {notes[claim.source] ? <div className="s">{notes[claim.source]}</div> : null}
          </div>
        ))}
        {homes.source === "chosen" && <div className="u used" data-testid="unit-source-chosen"><div className="n">Your number</div><div className="c">{homes.count}</div><div className="s">used over every other source</div></div>}
      </div>}
      {check && <div className="kyp-unitnote" data-testid="unit-check"><b>{check.title}.</b> {check.body} <a className="underline" style={{ color: "var(--kyp-indigo)" }} href={ZONING_CERTIFICATE_URL} target="_blank" rel="noopener noreferrer">About the certificate</a></div>}
      {match && <div className="kyp-unitnote" data-testid="unit-match"><b>✓ Unit Count: Records Match.</b> {match}</div>}
      {residence && <div className="kyp-unitnote" data-testid="unit-residence">{residenceNote(residence)}{residence.url && <> <a className="underline" style={{ color: "var(--kyp-indigo)" }} href={residence.url} target="_blank" rel="noopener noreferrer">State filing</a></>}</div>}
      {homes.sale && !check && <div className="kyp-unitnote">A sale filing shows what was reported that day, not whether every unit is legal. A City zoning certificate shows that.</div>}
      {rangeText && <div className="kyp-unitnote">{rangeText}</div>}
      {onSave && (
        <div className="kyp-unitset no-print">
          <label htmlFor="own-unit-count">Have the zoning certificate or know the count?</label>
          <Input id="own-unit-count" type="number" min={1} step={1} placeholder="Homes" value={entry} onChange={event => setEntry(event.target.value)} data-testid="input-own-units" />
          <Button size="sm" className="btn-indigo" disabled={saving || entered === null} onClick={() => { onSave(entered); setEntry(""); }} data-testid="button-save-units">{saving ? "Saving…" : "Use this number"}</Button>
          {homes.source === "chosen" && <Button size="sm" variant="ghost" disabled={saving} onClick={() => onSave(null)} data-testid="button-clear-units">Go back to the records</Button>}
        </div>
      )}
    </div>
  );
}

function BuildingTable({ buildings }: { buildings: CountyBuilding[] }) {
  return (
    <div className="kyp-tblwrap" data-testid="county-building-list">
      <table className="kyp-dtab">
        <thead><tr><th>Building</th><th>Class</th><th>Homes</th><th>Size</th><th>Built</th><th>Beds</th><th>Baths</th></tr></thead>
        <tbody>{buildings.map((b, i) => (
          <tr key={i}>
            <td>{i + 1}{b.type ? ` · ${b.type}` : ""}</td><td>{b.propertyClass ?? "—"}</td>
            <td>{b.dwellings ?? "—"}{b.commercial ? ` + ${plural(b.commercial, "store")}` : ""}</td>
            <td>{b.squareFeet ? `${fmtNumber(b.squareFeet)} sq ft` : "—"}</td><td>{b.yearBuilt ?? "—"}</td><td>{b.bedrooms ?? "—"}</td>
            <td>{b.fullBaths ?? "—"}{b.halfBaths ? ` + ${b.halfBaths} half` : ""}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function CommercialUnitMix({ data }: { data: LookupRecord }) {
  const totalUnits = numberValue(data.totalUnits);
  const mix = [
    ["Studio", numberValue(data.studioUnits)],
    ["1 bed", numberValue(data.oneBrUnits)],
    ["2 bed", numberValue(data.twoBrUnits)],
    ["3 bed", numberValue(data.threeBrUnits)],
    ["4 bed", numberValue(data.fourBrUnits)],
  ].filter((entry): entry is [string, number] => typeof entry[1] === "number" && entry[1] > 0);
  if (mix.length === 0) return null;
  const homes = mix.reduce((sum, [, count]) => sum + count, 0);
  const other = totalUnits && totalUnits > homes ? totalUnits - homes : 0;
  return (
    <div className="kyp-unitwrap" data-testid="county-unit-configuration">
      <div className="kyp-unithd"><span className="l">Unit mix</span><span className="tot">county totals · <b>{plural(homes, "home")}</b>{other ? ` + ${other} other` : ""}</span><span className="tag known">Recorded</span></div>
      <div className="kyp-units known">
        {mix.map(([label, count], i) => <div className="u" key={label}><div className="n">{label}</div><div className="c">{count}</div><div className="s">{`${((count / homes) * 100).toFixed(0)}% of homes`}</div></div>)}
      </div>
    </div>
  );
}

export function CountyRecordSection({
  propertyTaxData,
  pinLookupData,
  isLoadingPropertyTax,
  isLoadingPinLookup,
  refreshPropertyTax,
  submittedPin,
  confirmedPin,
  onConfirmPin,
  lookupState,
  onRetryLookup,
  run,
  showManualEntryForm,
  setShowManualEntryForm,
  manualBuildingSqFt,
  setManualBuildingSqFt,
  manualLandSqFt,
  setManualLandSqFt,
  manualStories,
  setManualStories,
  handleSaveManualProperty,
  updateManualProperty,
  homes,
  unitCheck,
  filedResidence,
  onSaveUnits,
  historic,
}: CountyRecordSectionProps) {
  const [forcePinEntry, setForcePinEntry] = useState(false);
  const cd = pinLookupData?.characteristicsData || {};
  const commercial = pinLookupData?.commercialData && Object.keys(pinLookupData.commercialData).length > 0 ? pinLookupData.commercialData : null;
  const taxError = propertyTaxData?.error;
  const hasResidential = !!propertyTaxData && !taxError && (cd.isCondo === true || [propertyTaxData.landSquareFeet, propertyTaxData.buildingSquareFeet, propertyTaxData.buildingType, propertyTaxData.buildingUse, propertyTaxData.yearBuilt].some((value: unknown) => value !== null && value !== undefined));
  const isCommercial = !hasResidential && !!commercial;
  const buildingSf = numberValue(cd.buildingSf) ?? numberValue(hasResidential ? propertyTaxData?.buildingSquareFeet : commercial?.bldgSf);
  const landSf = numberValue(cd.landSf) ?? numberValue(hasResidential ? propertyTaxData?.landSquareFeet : commercial?.landSf);
  const yearBuilt = numberValue(cd.yearBuilt) ?? numberValue(hasResidential ? propertyTaxData?.yearBuilt : commercial?.yearBuilt);
  const taxYear = cleanYear((isCommercial ? commercial?.assessmentYear : null) ?? propertyTaxData?.taxYearMostRecent ?? cd.assessmentYear ?? commercial?.assessmentYear);
  const age = yearBuilt !== null ? Math.max(0, new Date().getFullYear() - yearBuilt) : null;
  const county = countyUnits(propertyTaxData, pinLookupData);
  const units = county?.dwellings ?? null;
  const buildings: CountyBuilding[] = propertyTaxData?.buildings ?? [];
  const lots: Array<{ pin: string; landSf: number | null }> = propertyTaxData?.lots ?? [];
  const beds = numberValue(cd.bedrooms);
  const fullBaths = numberValue(cd.fullBaths);
  const halfBaths = numberValue(cd.halfBaths);
  const ratio = buildingSf !== null && landSf ? `${(buildingSf / landSf).toFixed(2)} × the lot area` : null;
  const perUnit = buildingSf !== null && units && units > 1 && !county?.commercial ? `${Math.round(buildingSf / units).toLocaleString("en-US")} sq ft per home, averaged` : null;
  const code = classCode(propertyTaxData?.propertyClass ?? cd.propertyClass);
  const condo = cd.isCondo === true;
  const hasCommercialMix = isCommercial && !!commercial && [commercial.studioUnits, commercial.oneBrUnits, commercial.twoBrUnits, commercial.threeBrUnits, commercial.fourBrUnits].some((value: unknown) => numberValue(value) !== null && numberValue(value)! > 0);
  const missingManualFields = [
    buildingSf === null ? "building square footage" : null,
    landSf === null ? "land square footage" : null,
  ].filter(Boolean) as string[];
  const assessorUrl = propertyTaxData?.assessorUrl || pinLookupData?.assessorUrl;
  const treasurerUrl = propertyTaxData?.treasurerBillUrl || pinLookupData?.treasurerBillUrl;
  const lookupSource = pinLookupData?.source as string | undefined;
  const hasPin = !!(pinLookupData?.pin || submittedPin || propertyTaxData?.pin);
  const noPin = forcePinEntry || (!isLoadingPinLookup && !pinLookupData?.pin && !propertyTaxData?.pin && !submittedPin);

  const provenance = hasPin ? (
    <div className="kyp-src" data-testid="county-record-source">
      <span>Source: Cook County Open Data Portal. Values may differ from the official Assessor website.</span>
      <span className={pinLookupData?.confidence === "medium" ? "kyp-yn-note" : "kyp-src-ok"}>{pinLookupData?.confidence === "medium" ? "⚠ PIN matched — verify" : "✓ PIN resolved"}</span>
      <span>PIN <b>{pinLabel(pinLookupData?.pin || propertyTaxData?.pin || submittedPin)}</b></span>
      {lookupSource && <span>{isCommercial ? sourceLabel("commercial_api") : sourceLabel(lookupSource)}</span>}
      {taxYear && <span>tax year <b>{taxYear}</b></span>}
      <span>The Zoning Department’s certificate states the legal number of homes; the City does not publish those online.</span>
      {onConfirmPin && <button type="button" className="kyp-morelink no-print" onClick={() => setForcePinEntry(true)}>Wrong parcel? Enter a PIN →</button>}
      {assessorUrl && <a href={assessorUrl} target="_blank" rel="noopener noreferrer" data-testid="link-assessor-detail"><ExternalLink className="w-3 h-3" />Verify on Assessor site</a>}
      {treasurerUrl && <a href={treasurerUrl} target="_blank" rel="noopener noreferrer" data-testid="link-treasurer-bill"><ExternalLink className="w-3 h-3" />Tax bill (Treasurer)</a>}
    </div>
  ) : null;

  if (isLoadingPinLookup && !hasPin) {
    return <><div className="kyp-empty" data-testid="county-record-loading"><RefreshCw className="inline mr-2 animate-spin" />Looking up Cook County record…</div>{historic?.(1)}</>;
  }

  if (noPin) {
    return (
      <div id="print-section-county-record">
        {lookupState && onRetryLookup && !forcePinEntry
          ? <CountyLookupStatus state={lookupState} onRetry={onRetryLookup} />
          : <div className="kyp-caveat" data-testid="county-record-no-pin"><b>PIN needed.</b> {forcePinEntry ? "Enter the correct 14-digit PIN to read that parcel's county record." : "We could not resolve a Cook County Property Index Number for this address. Enter the 14-digit PIN to read the county record."}</div>}
        {onConfirmPin && !(lookupState?.label === "No parcel found" && !forcePinEntry) && <PinEntry saving={updateManualProperty.isPending} onConfirm={pin => { onConfirmPin(pin); setForcePinEntry(false); }} />}
        {forcePinEntry && <button type="button" className="kyp-morelink no-print" onClick={() => setForcePinEntry(false)}>Cancel</button>}
        {historic?.(1)}
      </div>
    );
  }

  const caveats = (
    <>
      {!propertyTaxData && lookupState?.retry === "tax" && onRetryLookup && (
        <CountyLookupStatus state={lookupState} onRetry={onRetryLookup} />
      )}
      {lots.length > 1 && (
        <div className="kyp-caveat" data-testid="county-record-lots"><b>One building, {lots.length} tax parcels.</b> The county files this building across {lots.map(lot => `${pinLabel(lot.pin)}${lot.landSf ? ` (${fmtNumber(lot.landSf)} sq ft of land)` : ""}`).join(", ")}. Building figures cover the whole building; land is this parcel only.</div>
      )}
      {confirmedPin && (
        <div className="kyp-caveat" data-testid="county-record-confirmed"><b>Read from PIN {pinLabel(confirmedPin)}.</b> {pinLookupData?.filedAs ? `The county files it under ${pinLookupData.filedAs}. ` : ""}This PIN was entered or confirmed for this report.{onConfirmPin && <> <button type="button" className="kyp-morelink no-print" onClick={() => onConfirmPin(null)} disabled={updateManualProperty.isPending} data-testid="button-clear-confirmed-pin">Go back to the address search</button></>}</div>
      )}
      {lookupSource === "address_matcher" && pinLookupData?.filedAs && !sameBuilding(run?.address, pinLookupData.filedAs) && (
        <div className="kyp-caveat" data-testid="county-record-filed-as"><b>Filed under {pinLookupData.filedAs}.</b> {pinLookupData.confidence === "high" ? "The county lists both addresses on this lot." : "This address stands on that lot on the City’s lot map."}</div>
      )}
      {pinLookupData?.confidence === "medium" && lookupSource !== "address_matcher" && (
        <div className="kyp-caveat" data-testid="county-record-medium-match"><b>Confirm the parcel match.</b> Confirm it is your parcel before relying on the figures.</div>
      )}
      {lookupSource === "exempt_api" && (
        <div className="kyp-caveat" data-testid="county-record-exempt"><b>PIN matched through the exempt-parcel register.</b> Check the year-specific exemption evidence in Property Taxes. A historical exempt-parcel match does not establish a current $0 bill or explain every missing building field.</div>
      )}
      {taxError && (
        <div className="kyp-caveat" data-testid="county-record-error"><b>County record unread.</b> Nothing below is missing — it is unread. <button type="button" className="kyp-morelink no-print" onClick={() => submittedPin && refreshPropertyTax.mutate(submittedPin)}>Retry</button></div>
      )}
      {!taxError && lookupState?.label === "Parcel details unavailable" && (
        <div className="kyp-caveat" data-testid="county-record-unavailable">
          <b>Parcel details unavailable.</b> The PIN was resolved, but the available sources did not return substantive building or land characteristics. Blank fields below mean unavailable in this report—not confirmed absent from the county record.
          {assessorUrl && <> <a href={assessorUrl} target="_blank" rel="noopener noreferrer" className="kyp-morelink">Check the Assessor record</a></>}
        </div>
      )}
    </>
  );

  if (taxError) {
    return <div id="print-section-county-record">{caveats}{provenance}{historic?.(1)}</div>;
  }

  const fields: Fact[] = [
    { label: "Property class", value: code || commercial?.classEstimate, sub: classMeaning(code), wide: true },
    { label: "Use", value: hasResidential ? propertyTaxData?.buildingUse || cd.use : commercial?.propertyTypeUse || pinLookupData?.propertyType, sub: cd.isMixedUse ? "the building is recorded as mixed use" : null },
    { label: "Stories", value: propertyTaxData?.stories ?? cd.buildingType ?? commercial?.stories ?? (run?.manualStories ? `${run.manualStories} (entered by you)` : null) },
    { label: "Building to lot", value: ratio, sub: perUnit },
    { label: "Beds", value: beds, sub: cd.rooms ? `${cd.rooms} rooms in all` : null },
    { label: "Baths", value: fullBaths === null ? null : `${fullBaths} full${halfBaths ? ` + ${halfBaths} half` : ""}` },
    { label: "Basement", value: propertyTaxData?.basement || cd.basement, sub: cd.basementFinish },
    { label: "Attic", value: propertyTaxData?.attic || cd.atticType, sub: cd.atticFinish },
    { label: "Exterior", value: cd.exteriorWall, sub: cd.roofConstruction ? `Roof: ${cd.roofConstruction}` : null },
    { label: "Heating", value: cd.heating, sub: cd.airConditioning },
    { label: "Garage", value: cd.garageSize, sub: cd.garageAttached ? "attached" : cd.garageConstruction },
    { label: "Porch", value: cd.porch },
    { label: "Fireplaces", value: cd.fireplaces || null },
    { label: "Condition", value: cd.repairCondition, sub: cd.constructionQuality ? `Construction quality: ${cd.constructionQuality}` : null },
    ...(condo ? [
      { label: "Condo unit size", value: numberValue(cd.unitSf) !== null ? `${fmtNumber(cd.unitSf)} sq ft` : null },
      { label: "Homes in the building", value: cd.buildingUnits ?? null, sub: cd.nonLivingParcels ? `plus ${cd.nonLivingParcels} parking, storage or common parcels` : null },
      { label: "Share of the building", value: cd.prorationRate != null ? `${(cd.prorationRate * 100).toFixed(2)}%` : null },
      { label: "Parcel type", value: cd.isParkingSpace ? "Parking space" : cd.isCommonArea ? "Common area" : null },
    ] : []),
    ...(isCommercial ? [
      { label: "Township", value: commercial?.township },
      { label: "Parcels valued together", value: String(commercial?.pins ?? "").includes(",") ? commercial?.pins : null, wide: true },
    ] : []),
  ];
  const missing = fields.filter(field => blank(field.value) && (hasResidential || ["Stories", "Use"].includes(field.label))
    && ["Use", "Stories", "Beds", "Baths", "Basement", "Exterior", "Heating"].includes(field.label)).map(field => field.label.toLowerCase());
  const recordGrid = (
    <div data-testid="county-record-fields">
      {fields.some(field => !blank(field.value)) && <div className="kyp-recgrid fill">
        {fields.filter(field => !blank(field.value)).map(field => <RecordField key={field.label} {...field} />)}
      </div>}
      {missing.length > 0 && <p className="kyp-recmissing">Not recorded by the county: {missing.join(", ")}.</p>}
    </div>
  );

  const modelled = isCommercial && commercial ? (
    <div data-testid="county-record-modelled">
      <KypSubhead subsection={2}><span className="lbl">How the assessor valued it</span><span className="ct">{taxYear ? `assessment year ${taxYear}` : "commercial assessment"}</span></KypSubhead>
      <div>
      <div className="kyp-modhd"><span className="t">Modelled valuation inputs</span><span className="w">These are <b>inputs to the assessor’s valuation model</b>, not operating results. Do not underwrite from them.</span></div>
      <div className="kyp-facts modelled">
        <div className="kyp-fact"><div className="kyp-fl">Market value</div><div className="kyp-fv dnum">{fmtMoney(commercial.marketValue)}</div><div className="kyp-fs">{commercial.marketValuePerSf != null ? `Value/SF · $${commercial.marketValuePerSf}` : "Value/SF · Not recorded"}{commercial.marketValuePerUnit != null ? ` · Value/Unit · ${fmtMoney(commercial.marketValuePerUnit)}` : ""}</div></div>
        <div className="kyp-fact"><div className="kyp-fl">Assumed NOI</div><div className="kyp-fv dnum">{fmtMoney(commercial.noi)}</div><div className="kyp-fs">EGI · {fmtMoney(commercial.egi)} · PGI · {fmtMoney(commercial.pgi)}</div></div>
        <div className="kyp-fact"><div className="kyp-fl">Applied cap rate</div><div className="kyp-fv dnum">{fmtPercent(commercial.capRate, 2)}</div><div className="kyp-fs">rate applied by the assessor</div></div>
        <div className="kyp-fact"><div className="kyp-fl">Assumed vacancy</div><div className="kyp-fv dnum">{fmtPercent(commercial.vacancyRate)}</div><div className="kyp-fs">Expense ratio · {fmtPercent(commercial.expenseRatio)} · Rent/SF · {commercial.adjustedRentPerSf != null ? `$${commercial.adjustedRentPerSf}` : "Not recorded"}</div></div>
      </div>
      <div className="kyp-footnote"><b>Investment Rating is omitted.</b> It is a letter grade derived directly from the model inputs above, not an independent property-quality measure.</div>
      </div>
    </div>
  ) : null;

  const manualEntry = missingManualFields.length > 0 ? (
    <div className="kyp-caveat no-print" data-testid="county-record-manual-entry">
      <div className="flex items-start gap-2 mb-3"><Info className="w-4 h-4 mt-0.5 flex-shrink-0" /><div><b>Unavailable in the retrieved county data: {missingManualFields.join(" and ")}.</b><div className="mt-1">{run?.sourceListingUrl ? <>Check your <a href={run.sourceListingUrl} target="_blank" rel="noopener noreferrer" className="underline">original listing</a>, or enter the missing value manually.</> : "Enter a value from the original listing or another source if you have it."}</div></div></div>
      {(run?.manualBuildingSqFt || run?.manualLandSqFt || run?.manualStories) && !showManualEntryForm ? (
        <div className="space-y-3">
          <div className="kyp-recgrid">
            {run.manualBuildingSqFt && <RecordField label="Building sf (entered by you)" value={`${fmtNumber(run.manualBuildingSqFt)} sq ft`} />}
            {run.manualLandSqFt && <RecordField label="Land sf (entered by you)" value={`${fmtNumber(run.manualLandSqFt)} sq ft`} />}
            {run.manualStories && <RecordField label="Stories (entered by you)" value={run.manualStories} />}
          </div>
          <Button variant="outline" size="sm" onClick={() => setShowManualEntryForm(true)} data-testid="button-edit-manual-property">Edit Manual Data</Button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div><label className="parcel-flabel block mb-1.5">Building Sq Ft</label><Input type="number" placeholder="e.g. 5000" value={manualBuildingSqFt} onChange={(event) => setManualBuildingSqFt(event.target.value)} data-testid="input-manual-building-sqft" /></div>
            <div><label className="parcel-flabel block mb-1.5">Land Sq Ft</label><Input type="number" placeholder="e.g. 8000" value={manualLandSqFt} onChange={(event) => setManualLandSqFt(event.target.value)} data-testid="input-manual-land-sqft" /></div>
            <div><label className="parcel-flabel block mb-1.5">Stories</label><Input type="number" step="0.5" placeholder="e.g. 2" value={manualStories} onChange={(event) => setManualStories(event.target.value)} data-testid="input-manual-stories" /></div>
          </div>
          <div className="flex gap-2"><Button size="sm" className="btn-indigo" onClick={handleSaveManualProperty} disabled={updateManualProperty.isPending || (!manualBuildingSqFt && !manualLandSqFt)} data-testid="button-save-manual-property">{updateManualProperty.isPending ? "Saving…" : "Save Property Data"}</Button>{(run?.manualBuildingSqFt || run?.manualLandSqFt) && <Button variant="ghost" size="sm" onClick={() => setShowManualEntryForm(false)} data-testid="button-cancel-manual-property">Cancel</Button>}</div>
        </div>
      )}
    </div>
  ) : null;

  return (
    <div id="print-section-county-record" data-testid="county-record-section">
      {caveats}
      <KypSubhead className="kyp-parcel-heading" subsection={1}>
        <span className="lbl">What the county records</span>
        {taxYear && <span className="ct">assessment year {taxYear}</span>}
        {submittedPin && <button type="button" className="kyp-morelink no-print kyp-parcel-refresh" data-testid="button-refresh-parcel-record" onClick={() => refreshPropertyTax.mutate(submittedPin)} disabled={refreshPropertyTax.isPending}><RefreshCw className={refreshPropertyTax.isPending ? "animate-spin" : ""} /> Refresh</button>}
      </KypSubhead>
      <div>
      <div className="kyp-tiles">
        <Tile label="Land" value={landSf !== null ? fmtNumber(landSf) : "—"} sub={landSf !== null ? `sq ft${condo ? ", whole building" : ""}` : "unavailable"} tone="ind" />
        <Tile label="Building" value={buildingSf !== null ? fmtNumber(buildingSf) : "—"} sub={buildingSf !== null ? `sq ft${buildings.length > 1 ? ` across ${buildings.length} buildings` : condo ? ", whole building" : ""}` : "unavailable"} />
        <Tile label={condo ? "Condo" : county?.rooms ? "Rooms or beds" : "Homes"} value={condo ? "1 unit" : units ?? county?.rooms ?? "—"} sub={[
          condo ? (cd.buildingUnits ? `of ${cd.buildingUnits} in the building` : null) : units !== null ? `county record${county?.year ? `, ${county.year}` : ""}` : county?.rooms ? "not homes" : "count not recorded",
          county?.commercial ? `plus ${county.commercial} commercial` : null,
        ].filter(Boolean).join(" · ")} />
        <Tile label="Year built" value={yearBuilt ?? "—"} sub={yearBuilt !== null ? `${age} years old` : "unavailable"} />
      </div>
      {!condo && (
        <UnitSources homes={homes} check={unitCheck} residence={filedResidence} previous={county?.previous ?? null} saving={updateManualProperty.isPending} onSave={onSaveUnits}
          rangeText={units === null && county?.range ? `The county classes this as ${county.range[0]} to ${county.range[1]} homes but left the exact count blank.` : null} />
      )}
      {buildings.length > 1 && <BuildingTable buildings={buildings} />}
      {hasCommercialMix ? <CommercialUnitMix data={commercial} /> : null}
      {recordGrid}
      {manualEntry}
      </div>
      {modelled}
      {provenance}
      {historic?.(modelled ? 3 : 2)}
    </div>
  );
}
