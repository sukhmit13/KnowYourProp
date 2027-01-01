import { TitleCompanies } from "./TitleCompanies";
import { DeedCopyButton } from "./DeedCopyButton";
import React, { useMemo } from "react";
import { isCurrentDebtSnapshot } from "@shared/debtSnapshotVersion";
import { buildSubsectionNumbers, KypSubhead } from "@/components/report/AccordionSection";
import { OwnerLiensSection } from "./OwnerLiensSection";
import { hasVerifiedRecorderSearch } from "@shared/recorderEvidence";
import { likelyCashSale, filingPresentation, isOpenClaim, mergePropertyClaims } from "@shared/recorderFilingDetails";
import { bareDoc, isOwnershipDeed } from "@shared/deedDocument";
import { courtCaseSearch } from "@shared/courtCase";
import { cityRecordFor, type CityRecords } from "@shared/cityRecordMatch";
import { claimTarget, hearingTarget, revealRecord, targetToken, violationTarget } from "@/lib/revealRecord";
import { buildLoanSpans, buildOwnershipFinancialTimeline, mortgageParcelScope } from "@/lib/ownershipFinancialTimeline";
import { FinancialHistoryTimeline } from "./FinancialHistoryTimeline";

/** What a closed list holds, e.g. "2 lis pendens, 1 federal tax lien". */
export function filingKinds(filings: any[]): string {
  const kinds = new Map<string, number>();
  for (const filing of filings) {
    const kind = filingPresentation(filing, filing.extracted).title.split(/ — |: /)[0].replace(/^Contractor \/ mechanic/, "mechanic");
    const name = kind[0].toLowerCase() + kind.slice(1);
    kinds.set(name, (kinds.get(name) ?? 0) + 1);
  }
  return Array.from(kinds, ([name, n]) => `${n} ${n === 1 || name === "lis pendens" ? name : name === "notice of default" ? "notices of default" : `${name}s`}`).join(", ");
}

const citedOn = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const Jump = ({ to, children }: { to: string[]; children: React.ReactNode }) =>
  <button type="button" className="kyp-reclink no-print" onClick={() => revealRecord(...to)}>{children}</button>;

/** The City's own record behind a building violation filing, with a link to its line in this report. */
export function CityRecordRow({ filing, cityRecords }: { filing: any; cityRecords?: CityRecords }) {
  const match = cityRecordFor(filing, cityRecords ?? { violations: null, hearings: null, scofflaw: null });
  if (!match) return null;
  const rows = match.violations;
  const kinds = Array.from(new Set(rows.map(row => String(row.violationDescription || "").trim().toLowerCase()).filter(Boolean)));
  const count = `${rows.length} violation${rows.length === 1 ? "" : "s"}`;
  const which = `${kinds.slice(0, 3).join("; ")}${kinds.length > 3 ? `; ${kinds.length - 3} more` : ""}`;
  const dates = Array.from(new Set(rows.map(row => citedOn(row.violationDate))));
  return (
    <div className="xf wide" data-testid={`city-record-${match.basis}`}>
      <span className="k">{match.basis === "case" ? "Matching City case" : "City violation record"}</span>
      <span className="v">
        {match.basis === "case" ? <>
          Case {match.hearings.map(hearing => hearing.id).join(", ")}, the same case number as this filing.{" "}
          {rows.length > 0 && <>{count} cited {dates.join(" and ")}: {which}. <Jump to={rows.map(row => violationTarget(row.id))}>See the violation{rows.length === 1 ? "" : "s"}</Jump> · </>}
          <Jump to={match.hearings.map(hearing => hearingTarget(hearing.id))}>See the hearing</Jump>
        </> : !cityRecords ? "Checking the City’s violation records."
          : !cityRecords.violations ? "The City’s violation records could not be checked."
          : rows.length > 0 ? <>
            The available record does not say which violations. The City’s last citation before it was recorded was {dates[0]}, {count}: {which}.{" "}
            <Jump to={rows.map(row => violationTarget(row.id))}>See {rows.length === 1 ? "that violation" : "those violations"}</Jump>
          </> : <>No City violation on file before this was recorded. <Jump to={["dob-violations"]}>See all violations</Jump></>}
        {match.onScofflawList && <> The City’s Building Code Scofflaw List carries the same court case. <Jump to={["dob-scofflaw"]}>See the list entry</Jump></>}
      </span>
    </div>
  );
}

function FilingFacts({ filing, cityRecords }: { filing: any; cityRecords?: CityRecords }) {
  const facts = filingPresentation(filing, filing.extracted);
  const judgment = /judgment/i.test(facts.title);
  const known = (value: string) => !/^Not (identified|specified)/.test(value);
  const rows: Array<[string, string, boolean]> = [
    ["What this filing concerns", facts.basis, !/^Underlying claim not specified/.test(facts.basis)],
    [judgment ? "Judgment creditor" : "Claimant / plaintiff", facts.claimant, known(facts.claimant)],
    [judgment ? "Judgment debtor" : "Named debtor / defendant", facts.debtor, known(facts.debtor)],
    ["Court / case", [facts.court, facts.caseNumber].filter(known).join(" · "), known(facts.court) || known(facts.caseNumber)],
    [judgment ? "Recorded judgment amount" : "Stated claim amount", facts.amount == null ? "" : `${formatMoney(facts.amount)} — not a confirmed unpaid balance`, facts.amount != null],
    ["Document title", [facts.rawTitle, facts.documentTitle !== facts.rawTitle ? facts.documentTitle : null].filter(Boolean).join(" · "), known(facts.rawTitle)],
  ];
  const caseSearch = courtCaseSearch(known(facts.court) ? facts.court : null, known(facts.caseNumber) ? facts.caseNumber : null);
  const missing = rows.filter(([, , found]) => !found).map(([label]) => label.toLowerCase());
  return (
    <div data-testid="filing-details">
      <div className="xgrid">
        {rows.filter(([, , found]) => found).map(([label, value]) => (
          <div className="xf" key={label}><span className="k">{label}</span><span className="v">{value}
            {label === "Court / case" && caseSearch && <> · <a href={caseSearch} target="_blank" rel="noopener noreferrer" title={`Opens the court clerk’s case search. Enter case number ${facts.caseNumber}`}>Look up this case ↗</a></>}
          </span></div>
        ))}
        <CityRecordRow filing={filing} cityRecords={cityRecords} />
      </div>
      {missing.length > 0 && <div className="kyp-method">Not stated in the available record: {missing.join(", ")}.</div>}
    </div>
  );
}

function CondoScopeTag({ scope }: { scope?: "unit" | "building" | "unclear" | null }) {
  if (scope !== "building" && scope !== "unclear") return null;
  return <div className="xtags"><span className="xtag">{scope === "building" ? "Against the building" : "Unit or building not clear"}</span></div>;
}

// ---- Sale History derivation (spec: every flag computed in code, not an LLM) ----
// Pure, exported helper carrying forward the proven saleVM/decoratedVM logic from the
// retired legacy Sale History block. Typed inputs so callers pass explicit data:
//   - pinLookupData.saleHistory  (Cook County Assessor / CCAO declared transfers)
//   - lienData.deeds             (Cook County Recorder instruments)
//   - relatedParcels             (co-parcels, for shared-deed detection)
export type SaleHistoryDerivationInputs = {
  pinLookupData?: {
    pin?: string | null;
    saleHistory?: Array<{
      salePrice?: number;
      saleDate?: string | null;
      year?: string | number | null;
      sellerName?: string | null;
      buyerName?: string | null;
      deedType?: string | null;
      docNo?: string | null;
      dateIsExact?: boolean;
      parcelsInSale?: number;
      multiParcelSale?: boolean;
      nonMarketDeed?: boolean;
      repeatOfSale?: boolean;
      saleKind?: string; relatedParties?: boolean; notAdvertised?: boolean; otherAmount?: number; otherItems?: string | null; recordUrl?: string; fromState?: boolean;
    }> | null;
  } | null;
  lienData?: {
    deeds?: Array<{
      amount: number;
      recordedDate: string;
      grantor?: string | null;
      grantee?: string | null;
      documentType?: string | null;
      documentNumber?: string | number | null;
      viewLink?: string | null;
    }> | null;
    deedGrantor?: string | null;
    deedGrantee?: string | null;
  } | null;
  relatedParcels?: Array<{
    matchReason?: string | null;
    saleHistory?: Array<{ docNo?: string | null }> | null;
  }> | null;
};

export type DerivedSale = {
  price: number;
  ms: number;
  year: number;
  dateLabel: string;
  monthYear: string;
  approx: boolean;
  grantor: string | null;
  grantee: string | null;
  deedType: string;
  docNo: string | null;
  docUrl: string | null;
  isRecorder: boolean;
  sharedDeed: boolean;
  priceNote: string | null;
  trust: boolean;
  naflag: string | null;
  parcels?: number | null;
  nonMarketDeed?: boolean;
  repeatOfSale?: boolean;
  saleKind?: string | null;
  relatedParties?: boolean;
  notAdvertised?: boolean;
  /** The state's own row for the sale, and whether only the state has it so far. */
  recordUrl?: string | null;
  fromState?: boolean;
};

export type SaleHistoryDerivation = {
  decoratedVM: DerivedSale[];
  recentSale: DerivedSale | null;
  earlierSales: DerivedSale[];
  journey: DerivedSale[];
  anyApprox: boolean;
  anyNaflag: boolean;
  anyTrusty: boolean;
  firstYear: number;
  lastYear: number;
  recorderDeed: SaleHistoryDerivationInputs["lienData"] extends { deeds?: Array<infer D> | null } ? D | null : any;
  showRecorderSale: boolean;
  isPriceSuspect: boolean;
  correctedSale: any | null;
};

export function deriveSaleHistory({ pinLookupData, lienData, relatedParcels = [] }: SaleHistoryDerivationInputs): SaleHistoryDerivation {
  const recorderDeed = lienData?.deeds
    ?.filter(d => d.amount > 0)
    .sort((a, b) => new Date(b.recordedDate).getTime() - new Date(a.recordedDate).getTime())[0] || null;
  const mostRecentCcaoMs = (pinLookupData?.saleHistory?.length ?? 0) > 0
    ? new Date(pinLookupData!.saleHistory![0].saleDate as string).getTime()
    : 0;
  const recorderDeedMs = recorderDeed ? new Date(recorderDeed.recordedDate).getTime() : 0;
  const isRecorderDuplicateCcao = (() => {
    if (!recorderDeed || !pinLookupData?.saleHistory || pinLookupData.saleHistory.length === 0) return false;
    const ccaoSale = pinLookupData.saleHistory[0];
    if (recorderDeed.amount <= 0 || (ccaoSale.salePrice ?? 0) <= 0) return false;
    const amountMatch = recorderDeed.amount === ccaoSale.salePrice;
    const daysDiff = Math.abs(recorderDeedMs - mostRecentCcaoMs) / (1000 * 60 * 60 * 24);
    return amountMatch && daysDiff <= 45;
  })();
  const showRecorderSale = !!recorderDeed && recorderDeedMs > mostRecentCcaoMs && !isRecorderDuplicateCcao;
  // Sanity-check for truncated/typo prices from public data (e.g. $1,185 when true price is $1,185,000)
  const isPriceSuspect = (() => {
    if (!recorderDeed || recorderDeed.amount <= 0) return false;
    // Absolute floor: no Chicago real estate transaction is under $10k
    if (recorderDeed.amount < 10000) return true;
    // "Value in thousands" typo: amount × 1000 is within 2% of a known CCAO sale price
    if (pinLookupData?.saleHistory?.some(s => (s.salePrice ?? 0) > 0 && Math.abs((recorderDeed.amount * 1000) - (s.salePrice as number)) / (s.salePrice as number) < 0.02)) return true;
    return false;
  })();
  // When price is suspect, find the best CCAO match: same seller (name-token fuzzy match),
  // same year (±1), and a larger price — always prefer the higher amount.
  const correctedSale = (() => {
    if (!isPriceSuspect || !recorderDeed || !pinLookupData?.saleHistory?.length) return null;
    const nameTokens = (n: string) => n.toUpperCase().replace(/[^A-Z\s]/g, '').split(/\s+/).filter(t => t.length > 1);
    const namesMatch = (a: string, b: string) => {
      const ta = new Set(nameTokens(a));
      const tb = new Set(nameTokens(b));
      const shorter = ta.size <= tb.size ? ta : tb;
      const longer = ta.size <= tb.size ? tb : ta;
      const overlap = Array.from(shorter).filter(t => longer.has(t)).length;
      return overlap >= shorter.size; // all tokens of shorter name appear in longer
    };
    const recYear = new Date(recorderDeed.recordedDate).getFullYear();
    const grantor = recorderDeed.grantor || lienData?.deedGrantor || '';
    return pinLookupData.saleHistory.find(s => {
      if ((s.salePrice ?? 0) <= recorderDeed.amount) return false;
      const sYear = s.saleDate ? new Date(s.saleDate).getFullYear() : 0;
      if (Math.abs(sYear - recYear) > 1) return false;
      if (grantor && s.sellerName) return namesMatch(grantor, s.sellerName);
      return Math.abs(sYear - recYear) === 0; // same year fallback
    }) || null;
  })();
  const docKey = (value: unknown) => String(value ?? "").replace(/[^A-Za-z0-9]/g, "").replace(/^0+/, "");
  const coParcelDocNos = new Set((relatedParcels ?? []).flatMap(rp => (rp.saleHistory ?? []).map(s => docKey(s.docNo)).filter(Boolean)));

  const fmtFull$ = (v: number) => `$${v.toLocaleString('en-US')}`;
  const isTrustName = (n?: string | null) => !!n && /(\bTRUST\b|AS TRUSTEE|LAND TRUST|BANK\s*(&|AND)\s*TRUST)/i.test(n);
  const relatedEntities = (a?: string | null, b?: string | null) => {
    if (!a || !b) return false;
    const toks = (s: string) => (s.toUpperCase().match(/\d{3,}/g) || []);
    const tb = new Set(toks(b));
    return toks(a).some(t => tb.has(t));
  };
  const pinSearchUrl = pinLookupData?.pin ? `https://crs.cookcountyclerkil.gov/Search/ResultByPin?id1=${pinLookupData.pin.replace(/\D/g, '')}` : null;
  const saleVM: DerivedSale[] = (pinLookupData?.saleHistory || [])
    .filter((s: any) => s.salePrice > 0)
    .map((s: any) => {
      // Normalize YYYY / YYYY-MM / YYYY-MM-DD (noon local, so timezone can't shift the day).
      const raw = String(s.saleDate || '').substring(0, 10);
      const m = raw.match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/);
      const dt = m ? new Date(parseInt(m[1], 10), m[2] ? parseInt(m[2], 10) - 1 : 0, m[3] ? parseInt(m[3], 10) : 1, 12) : null;
      const validDt = dt && !isNaN(dt.getTime()) ? dt : null;
      // Approx = day missing entirely, or defaulted to the 1st (month/year precision only)
      const approx = !!validDt && (!m![3] || (typeof s.dateIsExact === 'boolean' ? !s.dateIsExact : m![3] === '01'));
      return {
        price: s.salePrice,
        ms: validDt ? validDt.getTime() : 0,
        year: validDt ? validDt.getFullYear() : (parseInt(s.year, 10) || 0),
        dateLabel: validDt ? (approx ? validDt.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : validDt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })) : 'Date unknown',
        monthYear: validDt ? validDt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : String(s.year || ''),
        approx,
        grantor: s.sellerName || null,
        grantee: s.buyerName || null,
        deedType: s.deedType || 'Deed',
        docNo: s.docNo || null,
        docUrl: pinSearchUrl,
        isRecorder: false,
        sharedDeed: !!s.multiParcelSale || !!(s.docNo && coParcelDocNos.has(docKey(s.docNo))),
        parcels: s.parcelsInSale ?? null,
        nonMarketDeed: !!s.nonMarketDeed,
        repeatOfSale: !!s.repeatOfSale,
        saleKind: s.saleKind ?? null, relatedParties: !!s.relatedParties, notAdvertised: !!s.notAdvertised, recordUrl: s.recordUrl ?? null, fromState: !!s.fromState,
        priceNote: s.otherAmount ? `Price includes ${fmtFull$(s.otherAmount)} for ${s.otherItems || "equipment or other items"}` : null as string | null,
        trust: false,
        naflag: null as string | null,
      };
    })
    .sort((a: any, b: any) => b.ms - a.ms);
  const recorderIsDupOfAny = !!recorderDeed && (pinLookupData?.saleHistory || []).some((s: any) => {
    if (recorderDeed.amount <= 0 || s.salePrice <= 0) return false;
    if (recorderDeed.documentNumber && s.docNo && String(recorderDeed.documentNumber).replace(/^0+/, '') === String(s.docNo).replace(/^0+/, '')) return true;
    const days = Math.abs(new Date(recorderDeed.recordedDate).getTime() - new Date(s.saleDate).getTime()) / 86400000;
    return recorderDeed.amount === s.salePrice && days <= 45;
  });
  const recorderIsNewest = !!recorderDeed && new Date(recorderDeed.recordedDate).getTime() > (saleVM[0]?.ms || 0);
  if (recorderDeed && recorderDeed.amount > 0 && recorderIsNewest && !recorderIsDupOfAny) {
    const rdt = new Date(recorderDeed.recordedDate);
    saleVM.unshift({
      price: correctedSale ? (correctedSale.salePrice as number) : recorderDeed.amount,
      ms: rdt.getTime(), year: rdt.getFullYear(),
      dateLabel: rdt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
      monthYear: rdt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      approx: false,
      grantor: recorderDeed.grantor || lienData?.deedGrantor || null,
      grantee: recorderDeed.grantee || lienData?.deedGrantee || null,
      deedType: recorderDeed.documentType || 'Deed',
      docNo: recorderDeed.documentNumber != null ? String(recorderDeed.documentNumber) : null,
      docUrl: recorderDeed.viewLink || pinSearchUrl,
      isRecorder: true,
      sharedDeed: !!(recorderDeed.documentNumber && coParcelDocNos.has(docKey(recorderDeed.documentNumber))),
      priceNote: correctedSale ? `corrected — public record shows ${fmtFull$(recorderDeed.amount)}` : (isPriceSuspect ? 'amount likely incomplete — verify with the Recorder of Deeds' : null),
      trust: false,
      naflag: null,
    });
  }
  // Non-arm's-length flags, first matching reason only (LOGIC 4). Amber, never red.
  const decoratedVM: DerivedSale[] = saleVM.map((s: DerivedSale) => {
    const trust = /TRUSTEE/i.test(s.deedType);
    let naflag: string | null = null;
    if (s.nonMarketDeed) naflag = "Quit claim, executor or similar deed — may not be a market sale";
    else if (/judicial|sheriff|selling officer|court officer|commissioner|judge'?s deed|tax deed|in lieu/i.test(s.deedType)) naflag = "Court-ordered or distressed transfer — may not reflect market value";
    else if (s.relatedParties) naflag = "The filing says buyer and seller are related";
    else if (s.saleKind) naflag = `${s.saleKind} — may not reflect market value`;
    else if (s.price < 10_000) naflag = "Token price — not a market sale";
    else if (s.repeatOfSale) naflag = "Same price recorded within a year — may be the same sale";
    else if (trust) naflag = "Sold by a trustee — confirm it was an open-market sale";
    else if (isTrustName(s.grantee) || isTrustName(s.grantor)) naflag = "A trust is on the deed — confirm it was an open-market sale";
    else if (relatedEntities(s.grantor, s.grantee)) naflag = "Transfer between related entities";
    return { ...s, trust, naflag };
  });
  const recentSale = decoratedVM[0] || null;
  const earlierSales = decoratedVM.slice(1);
  const journey = [...decoratedVM].sort((a, b) => a.ms - b.ms);
  const anyApprox = decoratedVM.some(s => s.approx);
  const anyNaflag = decoratedVM.some(s => !!s.naflag);
  const anyTrusty = decoratedVM.some(s => s.trust || isTrustName(s.grantee) || isTrustName(s.grantor));
  const firstYear = journey[0]?.year || 0;
  const lastYear = journey[journey.length - 1]?.year || 0;

  return {
    decoratedVM, recentSale, earlierSales, journey,
    anyApprox, anyNaflag, anyTrusty, firstYear, lastYear,
    recorderDeed: recorderDeed as any, showRecorderSale, isPriceSuspect, correctedSale,
  };
}

type DocRefProps = {
  documentNumber?: string | number | null;
  viewLink?: string | null;
  recorderUrl?: string | null;
  recordedDate?: string | null;
  dateIsApprox?: boolean;
  releasedBy?: { documentNumber?: string | number; url?: string } | null;
};

const isStableRecorderSearchUrl = (url?: string | null): boolean => {
  try {
    const parsed = new URL(url || "");
    return parsed.hostname === "crs.cookcountyclerkil.gov"
      && parsed.pathname === "/Search/ResultByPin"
      && parsed.searchParams.has("id1");
  } catch {
    return false;
  }
};

const recorderDocumentUrl = (
  _documentNumber?: string | number | null,
  explicitUrl?: string | null,
  recorderUrl?: string | null,
): string | null => {
  // Recorder Document/Detail URLs include a short-lived session token and fail
  // when opened later in a report. The PIN-result page is the stable public
  // route and lets the user locate the cited document number in the results.
  if (isStableRecorderSearchUrl(explicitUrl)) return explicitUrl!;
  return isStableRecorderSearchUrl(recorderUrl) ? recorderUrl! : null;
};

const formatRecordedDate = (value?: string | null): string => {
  if (!value) return "Date not recorded";
  // Keep date-only recorder values out of UTC so the visible day cannot shift.
  const iso = value.match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
  if (iso) {
    if (!iso[2]) return iso[1];
    const parsed = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3] || 1), 12);
    return iso[3]
      ? parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
      : parsed.toLocaleDateString("en-US", { month: "short", year: "numeric" });
  }
  return value;
};

export function DocRef({ documentNumber, viewLink, recorderUrl, recordedDate, dateIsApprox, releasedBy }: DocRefProps) {
  if (!documentNumber && !recordedDate && !releasedBy?.documentNumber) return null;
  const documentUrl = recorderDocumentUrl(documentNumber, viewLink, recorderUrl);
  const releaseUrl = recorderDocumentUrl(releasedBy?.documentNumber, releasedBy?.url, recorderUrl);
  return (
    <div className="kyp-docref">
      {documentNumber && (
        <>
          <span className="k">Document</span>
          {documentUrl ? (
            <a
              href={documentUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open Cook County Recorder results and locate document #${documentNumber}`}
            >
              #{documentNumber} ↗
            </a>
          ) : (
            <span className="v">#{documentNumber}</span>
          )}
        </>
      )}
      {recordedDate && (
        <>
          {documentNumber && <span className="sep">·</span>}
          <span className="k">Recorded</span>
          <span className="v">{formatRecordedDate(recordedDate)}</span>
        </>
      )}
      {dateIsApprox && <span className="approx">· day not recorded</span>}
      {releasedBy?.documentNumber && (
        <>
          <span className="sep">·</span>
          <span className="k">Released by</span>
           {releaseUrl ? (
             <a
               href={releaseUrl}
               target="_blank"
               rel="noopener noreferrer"
               title={`Open Cook County Recorder results and locate release document #${releasedBy.documentNumber}`}
             >
               #{releasedBy.documentNumber} ↗
             </a>
          ) : (
            <span className="v">#{releasedBy.documentNumber}</span>
          )}
        </>
      )}
    </div>
  );
}

function RecorderInstrumentList({ documents, recorderSearchUrl, testId, deeds = false }: {
  documents: any[];
  recorderSearchUrl: string | null;
  testId: string;
  deeds?: boolean;
}) {
  return (
    <div className="kyp-recorder-list" data-testid={testId}>
      {documents.map((doc, index) => {
          const number = normalizedDocNumber(doc);
          return (
            <div className="kyp-xact" key={`${number}-${index}`}>
              <div className="xtop"><span className="xttl">{doc.documentType || "Recorded instrument"}</span></div>
              {deeds && (doc.grantor || doc.grantee) && (
                <div className="xgrid">
                  <div className="xf"><span className="k">From</span><span className="v">{doc.grantor || "Not recorded"}</span></div>
                  <div className="xf"><span className="k">To</span><span className="v">{doc.grantee || "Not recorded"}</span></div>
                </div>
              )}
              <DocRef documentNumber={number || null} viewLink={doc.viewLink} recorderUrl={recorderSearchUrl} recordedDate={doc.recordedDate || doc.recordingDate} />
            </div>
          );
      })}
    </div>
  );
}

const formatMoney = (value: number): string => `$${Math.round(value).toLocaleString("en-US")}`;
const normalizedDocNumber = (doc: any): string =>
  String(doc?.doc_number ?? doc?.documentNumber ?? doc?.docNo ?? "");
const mortgageAmount = (mortgage: any): number | null => {
  const value = mortgage?.effective_amount ?? mortgage?.amount;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};
const mortgageDate = (mortgage: any): string | null =>
  mortgage?.recording_date ?? mortgage?.recordingDate ?? mortgage?.recordedDate ?? null;
const mortgageLink = (mortgage: any): string | null =>
  mortgage?.viewLink ?? mortgage?.docUrl ?? null;
const formatPin = (pin: string): string => {
  const digits = pin.replace(/\D/g, "");
  if (digits.length !== 14) return pin;
  const base = `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4, 7)}-${digits.slice(7, 10)}`;
  return digits.slice(10) === "0000" ? base : `${base}-${digits.slice(10)}`;
};
const mortgageRate = (mortgage: any): string => {
  if (/low/i.test(String(mortgage?.extraction_confidence || ""))) return "Not shown";
  const rate = mortgage?.effective_interest_rate ?? mortgage?.interest_rate;
  if (rate == null || rate === "") return "Not extracted";
  return typeof rate === "number" ? `${rate}%` : String(rate).includes("%") ? String(rate) : `${rate}%`;
};
const mortgageMaturity = (mortgage: any): { value: string; note: string | null } => {
  const revolving = mortgage?.revolving === true || mortgage?.is_credit_line === true;
  if (revolving) return { value: "Revolving", note: mortgage?.maturity_note ?? "No fixed maturity shown" };

  const estimated = mortgage?.maturity_source === "estimated";
  const lowExtractionConfidence = /low/i.test(String(mortgage?.extraction_confidence || ""));
  if (lowExtractionConfidence) {
    return { value: "Not shown", note: "Maturity suppressed — low-confidence extraction" };
  }
  const legacyCreditLineUnknown = mortgage?.is_credit_line == null && estimated;
  const lowConfidenceEstimate = estimated && (mortgage?.maturity_estimate_confidence === "low" || lowExtractionConfidence);
  if (legacyCreditLineUnknown || lowConfidenceEstimate) {
    return { value: "Not shown", note: "Estimated date suppressed — loan type or extraction confidence is unresolved" };
  }

  const maturity = mortgage?.effective_maturity_date ?? mortgage?.maturityDate;
  if (!maturity) return { value: "Not recorded", note: null };
  return {
    value: `${estimated ? "Est. " : ""}${formatRecordedDate(maturity)}`,
    note: estimated ? "Estimated from recorded loan terms — verify" : null,
  };
};

const maturityRunway = (mortgage: any, isCleared: boolean): { progress: number; start: string; end: string; status: string } | null => {
  if (isCleared || mortgage?.revolving === true || mortgage?.is_credit_line === true) return null;
  if (mortgage?.maturity_source === "estimated" || /low/i.test(String(mortgage?.extraction_confidence || ""))) return null;
  const startRaw = mortgageDate(mortgage);
  const endRaw = mortgage?.effective_maturity_date ?? mortgage?.maturityDate ?? null;
  if (!startRaw || !endRaw) return null;
  const startMs = Date.parse(startRaw);
  const endMs = Date.parse(endRaw);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return null;
  const nowMs = Date.now();
  const progress = Math.max(0, Math.min(100, ((nowMs - startMs) / (endMs - startMs)) * 100));
  const daysRemaining = Math.ceil((endMs - nowMs) / 86_400_000);
  return {
    progress,
    start: formatRecordedDate(startRaw),
    end: formatRecordedDate(endRaw),
    status: daysRemaining < 0
      ? "Recorded maturity has passed — confirm payoff or extension"
      : daysRemaining <= 90
        ? "Recorded maturity is within 90 days"
        : `${Math.ceil(daysRemaining / 365.25)} years to recorded maturity`,
  };
};

export function OwnershipTitleSection({ pinLookupData, lienData, debtSnapRec, isDebtSnapshotFetched, isBuildingDebtSnapshot, debtSnapshotError, onRetryDebtSnapshot, lienDistress, isLoadingLiens, isTitleStatusPending = false, relatedParcels = [], address, saleDerivation, pin, city, cityRecords, deedCopyRunId }: {
  /** Set when the reader may open copies of recorded deeds. */
  deedCopyRunId?: number | null;
  pinLookupData?: any;
  lienData?: any;
  debtSnapRec?: any;
  isDebtSnapshotFetched?: boolean;
  isBuildingDebtSnapshot?: boolean;
  debtSnapshotError?: string | null;
  onRetryDebtSnapshot?: () => void;
  lienDistress?: any;
  isLoadingLiens?: boolean;
  /** Records this section depends on are still being read. */
  isTitleStatusPending?: boolean;
  relatedParcels?: any[];
  address?: string;
  saleDerivation?: SaleHistoryDerivation;
  pin?: string | null;
  city?: string | null;
  /** Violations, hearings and the scofflaw list, to match against filings. Undefined while loading. */
  cityRecords?: CityRecords;
}) {
  // Proven sale derivation (recorder+CCAO dedupe, truncated-price correction, timezone-safe
  // date parsing, approx flags, provenance, shared-deed, non-arm's-length flags, sorted journey).
  // Prefer the derivation computed by the caller; fall back to computing it here.
  const derived = useMemo(
    () => saleDerivation ?? deriveSaleHistory({ pinLookupData, lienData, relatedParcels }),
    [saleDerivation, pinLookupData, lienData, relatedParcels],
  );
  const sales = derived.decoratedVM;
  const deedNumbers = new Set<string>((lienData?.documents ?? []).filter((doc: any) => isOwnershipDeed(doc.documentType)).map((doc: any) => bareDoc(doc.documentNumber)));
  // The headline price skips deeds the county itself says are not sales.
  const latest = sales.find(sale => !sale.nonMarketDeed && sale.price >= 10_000) || undefined;
  const snap = isCurrentDebtSnapshot(debtSnapRec?.snap) ? debtSnapRec.snap : null;
  const debtSnapshotReady = !!snap;
  const debtSnapshotOutdated = !!(snap && lienData?.scrapedAt && debtSnapRec?.updatedAt
    && Date.parse(lienData.scrapedAt) > Date.parse(debtSnapRec.updatedAt));
  // Debt facts are snapshot-only. Raw recorder mortgages are intentionally not
  // used here because they have not gone through release/sale reconciliation.
  const active = debtSnapshotReady ? (snap?.active || []) : [];
  const released = debtSnapshotReady ? [...(snap?.satisfied || []), ...(snap?.cleared_by_sale || [])].filter((mortgage: any, index: number, list: any[]) => {
    const doc = normalizedDocNumber(mortgage);
    return list.findIndex((candidate) => normalizedDocNumber(candidate) === doc) === index;
  }) : [];
  const allPropertyLiens = mergePropertyClaims(lienData, debtSnapshotReady ? snap : null, pinLookupData?.saleHistory,
    { isCondo: pinLookupData?.characteristicsData?.isCondo === true });
  // Filings against a condo building are listed after those against the unit.
  const liens = allPropertyLiens.filter(isOpenClaim).sort((a: any, b: any) => Number(a.scope === "building") - Number(b.scope === "building"));
  const historicalLiens = allPropertyLiens.filter((l: any) => !isOpenClaim(l));
  const unconfirmed = historicalLiens.filter((l: any) => !l.isReleased);
  const cashSale = hasVerifiedRecorderSearch(lienData) && debtSnapshotReady && !!latest && !latest.isRecorder && !latest.sharedDeed
    && likelyCashSale(lienData, snap, pinLookupData?.saleHistory);
  const releaseDocuments = (lienData?.documents || []).filter((doc: any) =>
    doc.category === "release" || /release|satisfaction/i.test(doc.documentType || "")
  );
  const releaseFor = (documentNumber: string): any | null =>
    releaseDocuments.find((release: any) =>
      (release.releasesDocNumbers || []).some((releasedDoc: string) =>
        targetToken(releasedDoc).replace(/^0+/, "") === targetToken(documentNumber).replace(/^0+/, "")
      )
    ) || null;
  const owner = lienData?.ownerName || latest?.grantee || "Owner not resolved";
  const entity = /\bLLC\b|L\.L\.C|\bTRUST\b|\bINC\b|\bCORP\b|\bLP\b/i.test(owner);
  const titleKnown = hasVerifiedRecorderSearch(lienData);
  // The number is counted from the list shown below, so the two always agree.
  const activeLienCount = titleKnown
    ? liens.filter((lien: any) => !filingPresentation(lien, lien.extracted).isProceeding).length : null;
  const hasForeclosure = !!lienDistress?.hasForeclosureActive;
  const activeLisPendensCount = Number(lienDistress?.lis?.activeCount ?? 0);
  const hasPotentialLiens = hasForeclosure || activeLisPendensCount > 0 || (activeLienCount ?? 0) > 0;
  const titleBadge: [string, string] | null = hasPotentialLiens
    ? ["att", "Potential liens"]
    : titleKnown
      ? unconfirmed.length > 0 || liens.length > 0 ? ["ctx", "Older filings to verify"] : ["good", "No open liens found"]
      : isLoadingLiens
        ? ["ctx", "Checking"]
        : null;

  // An unreleased loan that a later, similar loan appears to have replaced is not
  // added to it: that would count the same borrowing twice.
  const likelyReplaced = active.filter((mortgage: any) => mortgage.refi_suspect);
  const currentLoans = active.filter((mortgage: any) => !mortgage.refi_suspect);
  const recordedPrincipal = currentLoans.length && currentLoans.every((mortgage: any) => mortgageAmount(mortgage) != null)
    ? currentLoans.reduce((sum: number, mortgage: any) => sum + mortgageAmount(mortgage)!, 0)
    : null;
  const beforeCloseLoans = active.filter((mortgage: any) =>
    mortgage?.lien_kind === "junior" ||
    mortgage?.revolving === true ||
    mortgage?.is_credit_line === true
  );
  const scopeChanges = snap?.scopeChanges ?? [];
  const subjectPin = String(pinLookupData?.pin || lienData?.pin || "").replace(/\D/g, "");
  const recorderSearchUrl = lienData?.recorderUrl
    || (subjectPin ? `https://crs.cookcountyclerkil.gov/Search/ResultByPin?id1=${subjectPin}` : null);
  const recorderInstruments = [...(lienData?.documents || [])].sort((a: any, b: any) => {
    const aTime = Date.parse(a.recordedDate || a.recordingDate || "") || 0;
    const bTime = Date.parse(b.recordedDate || b.recordingDate || "") || 0;
    return bTime - aTime;
  });
  const isDeedInstrument = (doc: any) =>
    doc.category === "deed" || (doc.category !== "mortgage"
      && !/deed\s+of\s+trust|trust\s+deed|mortgage|release|satisfact/i.test(doc.documentType || "")
      && /\bdeed\b|conveyance/i.test(doc.documentType || ""));
  const deedInstruments = recorderInstruments.filter(isDeedInstrument);
  const newestDeedDate = deedInstruments[0]?.recordedDate || deedInstruments[0]?.recordingDate || null;
  const otherInstruments = recorderInstruments.filter((doc: any) => !isDeedInstrument(doc));

  const timelineInput = {
    sales: sales.map((sale: DerivedSale) => ({
      key: `sale-${sale.docNo || sale.ms}`,
      ms: sale.ms,
      date: sale.dateLabel,
      price: sale.price,
      sharedDeed: sale.sharedDeed,
      naflag: sale.naflag,
      isTransfer: sale.trust || sale.price <= 1000,
      status: [sale.naflag, sale.priceNote].filter(Boolean).join(" · "),
      description: `${sale.grantor || "Grantor not recorded"} to ${sale.grantee || "grantee not recorded"}`,
      targetId: `ownership-sale-${targetToken(sale.docNo || sale.ms)}`,
      fullRecord: `${sale.deedType || "Deed"} · ${sale.grantor || "grantor not recorded"} to ${sale.grantee || "grantee not recorded"} · ${formatMoney(sale.price)}`,
    })),
    mortgages: [...active, ...released],
    released, claims: allPropertyLiens, releaseDocuments,
  };
  const timelineEvents = buildOwnershipFinancialTimeline(timelineInput);
  const financialEventsCount = timelineEvents.filter(event => event.kind === "sale" || event.kind === "financing").length;
  const filingEventsCount = timelineEvents.length - financialEventsCount;
  const hasPortfolioDebt = currentLoans.some((mortgage: any) => mortgageParcelScope(mortgage).portfolio);
  const showHistoricalFilings = titleKnown && historicalLiens.length > 0;
  const subsections = buildSubsectionNumbers([
    ["details", true],
    ["timeline", true],
    ["debt", true],
    ["title", true],
    ["historical", showHistoricalFilings],
    ["other", true],
    ["ownerLiens", true],
  ]);

  // Every part of this section reads the same documents, so it appears once, complete,
  // instead of filling in piece by piece. A lookup that fails ends the wait.
  if (isTitleStatusPending) {
    const found = lienData?.documents?.length ?? 0;
    const unread = (lienData?.documents ?? []).filter((doc: any) => doc.detailStatus === "pending").length;
    return (
      <div id="section-ownership" data-testid="section-ownership" className="kyp-ownership">
        <div className="kyp-status-empty" role="status" data-testid="ownership-pending">
          <b>Still reading recorded documents.</b>{" "}
          {!found ? "Looking up this property at the County Recorder."
            : unread ? `${found} document${found === 1 ? "" : "s"} found, ${found - unread} checked so far.`
            : `${found} document${found === 1 ? "" : "s"} found. Reading the loan and lien terms and checking the owner’s name.`}{" "}
          Ownership, loans, liens and the timeline appear together when this is done.
        </div>
      </div>
    );
  }

  return (
    <div id="section-ownership" data-testid="section-ownership" className="kyp-ownership">
      <div className="kyp-blocks">
        <div className="kyp-block ind">
          <span className="kyp-mt paid">Paid</span>
          <span className="bv">{latest ? `${formatMoney(latest.price)}${latest.sharedDeed ? "*" : ""}` : "—"}</span>
          <span className="bl">Most recent declared sale{latest?.sharedDeed ? " · multi-parcel*" : ""}</span>
          <span className="bd">{latest ? latest.dateLabel : "No qualifying recorded sale"}</span>
          {latest?.sharedDeed && <span className="bd">* Combined consideration; this address’s allocation is unknown.</span>}
        </div>
        <div className="kyp-block debt">
          <span className="kyp-mt borrowed">Borrowed</span>
          <span className="bv">{recordedPrincipal != null ? `${formatMoney(recordedPrincipal)}${hasPortfolioDebt ? "*" : ""}` : "—"}</span>
          <span className="bl">Open loans, original amount</span>
          {hasPortfolioDebt && <span className="bd">* Includes multi-parcel financing; not debt allocated to this address.</span>}
          <span className="bd">
            {!debtSnapshotReady
              ? (isBuildingDebtSnapshot || !isDebtSnapshotFetched ? "Reconciling recorder debt" : "Debt analysis not completed")
              : active.length
                ? `${currentLoans.length} loan${currentLoans.length === 1 ? "" : "s"} with no release · not today’s balance`
                : "No open mortgage found"}
          </span>
          {likelyReplaced.length > 0 && <span className="bd">Leaves out {likelyReplaced.length} older loan{likelyReplaced.length === 1 ? "" : "s"} that look{likelyReplaced.length === 1 ? "s" : ""} refinanced but {likelyReplaced.length === 1 ? "has" : "have"} no release. Confirm payoff.</span>}
        </div>
        <div className={`kyp-block ${(activeLienCount ?? 0) > 0 ? "bad" : titleKnown && !liens.length && !unconfirmed.length ? "grn" : "slate"}`}>
          <span className="kyp-mt claimed">Claimed</span>
          <span className="bv">{activeLienCount ?? "—"}</span>
          <span className="bl">Active property liens</span>
          <span className="bd">{!titleKnown ? isLoadingLiens ? "Checking Recorder records" : "Recorder status unavailable" : activeLienCount ? "Review payoff or release" : unconfirmed.length ? `${unconfirmed.length} older filing${unconfirmed.length === 1 ? "" : "s"} with no release to verify` : "None found in the property’s records"}</span>
        </div>
      </div>

      {beforeCloseLoans.length > 0 && (
        <div className="kyp-loc" data-testid="ownership-before-close">
          <span className="ic">Before close</span>
          <span className="tx">
            <b>Confirm payoff and release for {beforeCloseLoans.length} junior or revolving instrument{beforeCloseLoans.length === 1 ? "" : "s"}.</b>{" "}
            An unreleased subordinate mortgage or credit line can remain available after paydown and must be cleared expressly.
          </span>
        </div>
      )}

      <KypSubhead subsection={subsections.details}><span className="lbl">Ownership details</span><span className="rule" /></KypSubhead>
      <div>
      <div className="kyp-owner">
        <span className="olab">Owner</span>
        <span className="onm">{owner}</span>
        {entity && <span className="oent">Entity</span>}
        <span className="osince">{newestDeedDate ? <>Latest deed recorded <b>{formatRecordedDate(newestDeedDate)}</b></> : latest ? <>Last recorded sale <b>{latest.monthYear}</b></> : "Acquisition date not found"}</span>
      </div>
      <TitleCompanies sales={pinLookupData?.saleHistory} />
      {!titleKnown && (
        <div className="kyp-status-empty unknown" role="status">
          {isLoadingLiens ? "Checking Recorder records." : "Recorder records could not be verified. Missing ownership or deed information does not establish that no records exist or that title is clear."}
          {!isLoadingLiens && recorderSearchUrl && <> <a href={recorderSearchUrl} target="_blank" rel="noopener noreferrer">Check the Recorder directly ↗</a></>}
        </div>
      )}
      {titleKnown && lienData?.isStale && (
        <div className="kyp-status-empty">Previously retrieved Recorder history is shown while a refresh is pending or unavailable. Check the Recorder directly for recent changes.</div>
      )}
      {relatedParcels.length > 0 && (
        <div className="kyp-ownership-coverage" id={relatedParcels.length > 0 ? "asmb-double-lot" : undefined} data-testid="ownership-parcel-coverage">
          <span className="coverage-label">Parcel coverage</span>
          {relatedParcels.length > 0 && (
            <p className="kyp-coparcel-summary">
              <b>Co-parcel detected</b>
              {relatedParcels.map((parcel: any) => parcel.formattedAddress || (parcel.pin ? `PIN ${formatPin(String(parcel.pin))}` : null)).filter(Boolean).map((label: string) => ` · ${label}`).join("")}
            </p>
          )}
        </div>
      )}
      </div>

        <div className="kyp-otl" data-testid="ownership-timeline">
          <KypSubhead subsection={subsections.timeline}><span className="lbl">Ownership &amp; financing history</span><span className="ct">{financialEventsCount} sale &amp; financing event{financialEventsCount === 1 ? "" : "s"} · newest first{filingEventsCount > 0 ? ` · ${filingEventsCount} lien or lawsuit filing${filingEventsCount === 1 ? "" : "s"}` : ""}</span><span className="rule" /></KypSubhead>
          <div>
          <FinancialHistoryTimeline events={timelineEvents} loans={buildLoanSpans(timelineInput)} sales={timelineInput.sales} renderSale={(event) => {
            const index = sales.findIndex((sale: DerivedSale) =>
              event.targetId === `ownership-sale-${targetToken(sale.docNo || sale.ms)}`);
            const sale = sales[index];
            if (!sale) return null;
            return (
              <div id={event.targetId} className="kyp-fht__copy" data-testid={index === 0 ? "sale-recent" : `sale-item-${index}`}>
                <strong className="kyp-fht__label">{event.label === "Transfer recorded" ? "Transfer" : "Sale"} to {sale.grantee || "a buyer not recorded"}</strong>
                <span className="kyp-fht__description">From {sale.grantor || "a seller not recorded"} · {sale.deedType || "Deed"} · {sale.isRecorder ? "Recorder" : sale.fromState ? "Illinois transfer filing, not in the county's list yet" : "Assessor"}</span>
                {sale.sharedDeed && <span className="kyp-fht__flag">* One price for {sale.parcels && sale.parcels > 1 ? `${sale.parcels} parcels` : "several parcels"} — this address’s share is not stated</span>}
                {sale.naflag && <span className="kyp-fht__flag">{sale.naflag}</span>}
                {sale.notAdvertised && <span className="kyp-fht__flag" data-testid="not-advertised">The State filing does not mark this sale as advertised</span>}
                {sale.priceNote && <span className="kyp-fht__flag">{sale.priceNote}</span>}
                {cashSale && sale === latest && <span className="kyp-fht__flag" data-testid="likely-cash">Likely cash: no mortgage was found recorded around this sale</span>}
                {sale.recordUrl && <a className="kyp-fht__flag underline" href={sale.recordUrl} target="_blank" rel="noopener noreferrer">State filing</a>}
                {deedCopyRunId != null && deedNumbers.has(bareDoc(sale.docNo)) && <DeedCopyButton runId={deedCopyRunId} docNumber={bareDoc(sale.docNo)} />}
                <DocRef documentNumber={sale.docNo} viewLink={sale.docUrl} recorderUrl={recorderSearchUrl} dateIsApprox={sale.approx} />
              </div>
            );
          }} />
          {scopeChanges.map((change: any, index: number) => (
            <div className="kyp-scope-change" key={`${change.atDocNumber}-${index}`}>
              <b>Parcel scope changed at document #{change.atDocNumber}.</b>{" "}
              {change.addedPins?.length ? `Added ${change.addedPins.map(formatPin).join(", ")}. ` : ""}
              {change.droppedPins?.length ? `Dropped ${change.droppedPins.map(formatPin).join(", ")}.` : ""}
            </div>
          ))}
          </div>
      </div>

      <KypSubhead subsection={subsections.debt}>
        <span className="lbl">Debt on title</span>
        <span className="ct">{debtSnapshotReady ? `current owner · ${active.length} unreleased · ${released.length} historical/cleared` : isBuildingDebtSnapshot ? "analysis in progress" : "resolved snapshot required"}</span>
        <span className="rule" />
      </KypSubhead>
      <div>
      {debtSnapshotReady && (isBuildingDebtSnapshot || debtSnapshotOutdated) && (
        <div className="kyp-status-empty unknown" role="status">
          <b>{isBuildingDebtSnapshot ? "Updating the debt timeline." : debtSnapshotError ? "Debt timeline update did not finish." : "New Recorder records await reconciliation."}</b>{" "}
          Showing the previously saved analysis until the latest instruments have been reconciled.
          {!isBuildingDebtSnapshot && onRetryDebtSnapshot && (
            <div><button type="button" className="mt-3 rounded-md border border-indigo-200 px-3 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-50" onClick={onRetryDebtSnapshot}>Retry debt analysis</button></div>
          )}
        </div>
      )}
      {!debtSnapshotReady ? (
        <div className="kyp-status-empty unknown" role="status" data-testid="ownership-debt-status">
          {isBuildingDebtSnapshot || !isDebtSnapshotFetched ? (
            <><b>Preparing the debt timeline.</b>{" "}Recorder documents are being retrieved and reconciled against releases and sales. This may take a few minutes.</>
          ) : debtSnapshotError ? (
            <><b>Debt analysis did not finish.</b>{" "}The report could not complete or retrieve the reconciled analysis. Saved instruments will be reused when you retry.</>
          ) : (
            <><b>Debt analysis has not completed yet.</b>{" "}A reconciled snapshot is required before recorded mortgages can be shown as unreleased debt.</>
          )}
          {!isBuildingDebtSnapshot && isDebtSnapshotFetched && onRetryDebtSnapshot && (
            <div><button type="button" className="mt-3 rounded-md border border-indigo-200 px-3 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-50" onClick={onRetryDebtSnapshot}>Retry debt analysis</button></div>
          )}
        </div>
      ) : active.length === 0 && released.length === 0 && (
        <div className="kyp-status-empty">No mortgage instrument was available in the recorder result.</div>
      )}
      {(() => { const loanCard = (mortgage: any, index: number) => {
        const isCleared = released.includes(mortgage);
        const amount = mortgageAmount(mortgage);
        const maturity = mortgageMaturity(mortgage);
        const revolving = mortgage.revolving === true || mortgage.is_credit_line === true;
        const runway = maturityRunway(mortgage, isCleared);
        const releaseNumber = mortgage.releasedBy?.documentNumber
          ?? mortgage.releaseDocumentNumber
          ?? mortgage.releasesDocNumbers?.[0]
          ?? mortgage.satisfied_by
          ?? null;
        return (
          <div id={`ownership-debt-${targetToken(normalizedDocNumber(mortgage) || mortgageDate(mortgage))}`} className={`kyp-xact loan ${isCleared ? "cleared" : ""}`} key={normalizedDocNumber(mortgage) || index}>
            <div className="xtop">
              <span className="xttl">{mortgage.display_lender || mortgage.lender || mortgage.grantee || "Recorded mortgage"}</span>
              <span className="xamount">
                <span className="xamt">{amount != null ? formatMoney(amount) : "—"}</span>
                <small>{revolving ? "Maximum indebtedness" : "Original recorded principal"}</small>
              </span>
            </div>
            <div className="xtags">
              <span className={`kyp-mt ${isCleared ? "cleared" : "borrowed"}`}>{isCleared ? (mortgage.resolved_by_sale ? "Cleared by sale" : "Released") : revolving ? "Credit line" : "Borrowed"}</span>
              <span className="xtag">{mortgage.lien_kind === "junior" ? "Junior lien" : "Mortgage"}</span>
              {mortgage.refi_suspect && <span className="xtag att">Possible refinance</span>}
               {revolving && <span className="xtag att">Revolving</span>}
            </div>
            <div className="kyp-terms">
              <div><span className="tk">Rate</span><span className="tv sm">{mortgageRate(mortgage)}</span>{/low/i.test(String(mortgage?.extraction_confidence || "")) && <span className="tn">Suppressed — low-confidence extraction</span>}</div>
              <div><span className="tk">Maturity</span><span className="tv sm">{maturity.value}</span>{maturity.note && <span className="tn">{maturity.note}</span>}</div>
              <div><span className="tk">Position</span><span className="tv sm">{mortgage.position ? `${mortgage.position}` : isCleared ? "Historical" : "Not resolved"}</span></div>
            </div>
            <div className="kyp-loan-scope" data-testid={`ownership-loan-scope-${normalizedDocNumber(mortgage)}`}>
              {mortgage.documented_pins?.length > 0
                ? <details className="kyp-recorder-details">
                    <summary>{mortgageParcelScope(mortgage).scopeLabel}</summary>
                    <div className="kyp-recorder-content"><b>{mortgage.documented_pins.map(formatPin).join(" · ")}{mortgage.documented_pins.length === 1 ? " · only this PIN identified for this loan" : " · multiple parcels"}</b>
                      {!mortgageParcelScope(mortgage).portfolio && mortgageParcelScope(mortgage).scopeWarning && <p>{mortgageParcelScope(mortgage).scopeWarning}</p>}</div>
                  </details>
                : <><span>{mortgageParcelScope(mortgage).scopeLabel}</span> <b>Not confirmed in the available document or index</b></>}
              {mortgageParcelScope(mortgage).portfolio && <p>{mortgageParcelScope(mortgage).scopeWarning}</p>}
            </div>
            {runway && (
              <div className="kyp-runway" data-testid="ownership-maturity-runway">
                <div className="runway-head"><span>Recorded maturity runway</span><b>{runway.status}</b></div>
                <div className="runway-track"><span style={{ width: `${runway.progress}%` }} /></div>
                <div className="runway-dates"><span>{runway.start}</span><span>{runway.end}</span></div>
              </div>
            )}
            {(mortgage.note || mortgage.status) && (
              <div className="kyp-loan-note">{mortgage.note || mortgage.status}</div>
            )}
            <DocRef
              documentNumber={normalizedDocNumber(mortgage) || null}
              viewLink={mortgageLink(mortgage)}
              recorderUrl={recorderSearchUrl}
              recordedDate={mortgageDate(mortgage)}
              releasedBy={releaseNumber ? { documentNumber: releaseNumber, url: mortgage.releasedBy?.url } : null}
            />
          </div>
        );
      };
      return <>
        {active.map(loanCard)}
        {released.length > 0 && (
          <details className="kyp-recorder-details" data-print-open data-testid="ownership-past-loans">
            <summary><span className="kyp-recorder-label">Past loans</span><span className="kyp-recorder-count">{released.length} released or cleared by a sale</span><span className="kyp-recorder-chevron" aria-hidden="true">⌄</span></summary>
            <div className="kyp-recorder-content">{released.map(loanCard)}</div>
          </details>
        )}
      </>; })()}
      {active.length > 0 && !active.some((mortgage: any) => maturityRunway(mortgage, false)) && (
        <div className="kyp-method">A maturity runway needs a reliably extracted, recorded maturity date. Estimated dates, credit lines, and uncertain extractions do not produce a runway; check the instrument and any modifications for the actual terms.</div>
      )}
      </div>

      <KypSubhead subsection={subsections.title}>
        <span className="lbl">Title status</span>
        {titleBadge && <span className={`kyp-pill ${titleBadge[0]}`}>{titleBadge[1]}</span>}
        <span className="rule" />
      </KypSubhead>
      <div>
      {titleKnown && lienData?.detailsUnavailable && (
        <div className="kyp-status-empty unknown" data-testid="ownership-unread-documents">
          {(() => { const n = (lienData.documents ?? []).filter((doc: any) => doc.detailStatus === "unavailable").length;
            return `${n} recorded document page${n === 1 ? "" : "s"} could not be opened. A release may be missing from this record.`; })()}
        </div>
      )}
      {!titleKnown ? (
        <div className="kyp-status-empty unknown" data-testid="ownership-title-unknown">
          <b>Title status is unavailable.</b>{" "}
          {isLoadingLiens ? "Recorder records are still loading." : "The recorder search failed; no clean-title conclusion is shown."}
        </div>
      ) : (
        <>
          {hasForeclosure && <div className="kyp-title-alert bad"><b>Foreclosure filing{lienDistress?.foreclosureDate ? ` recorded ${formatRecordedDate(lienDistress.foreclosureDate)}` : ""}.</b> No release or dismissal is on record.</div>}
          {activeLisPendensCount > 0 && <div className="kyp-title-alert bad"><b>{activeLisPendensCount} open lawsuit notice{activeLisPendensCount === 1 ? "" : "s"} (lis pendens).</b> No release or dismissal is on record.</div>}
          {!hasForeclosure && activeLisPendensCount === 0 && activeLienCount === 0 && liens.length === 0 && (
            <div className={`kyp-status-empty ${unconfirmed.length ? "unknown" : "clear"}`}>
              <b>No open foreclosure, lawsuit notice or property lien was found{unconfirmed.length ? `, but ${unconfirmed.length} older filing${unconfirmed.length === 1 ? " has" : "s have"} no matching release` : ""}.</b>{" "}
              {!debtSnapshotReady && "Mortgage reconciliation is still required. "}
              A title company must still run the closing-date search and confirm releases.
            </div>
          )}
          {liens.map((lien: any, index: number) => (
            <React.Fragment key={normalizedDocNumber(lien) || index}>
            {lien.scope === "building" && liens[index - 1]?.scope !== "building" && (
              <div className="kyp-method" data-testid="ownership-building-filings">Filed against the condo building, not this unit:</div>
            )}
            <div id={claimTarget(normalizedDocNumber(lien) || lien.recordingDate || lien.recordedDate)} className="kyp-xact claim">
              <div className="xtop"><span className="xttl">{filingPresentation(lien, lien.extracted).title}</span></div>
              <CondoScopeTag scope={lien.scope} />
              <div className="xgrid">
                <div className="xf"><span className="k">Status</span><span className="v">{lien.resolutionNote || "No release or dismissal matched — current enforceability not confirmed"}</span></div>
              </div>
              <FilingFacts filing={lien} cityRecords={cityRecords} />
              <DocRef
                documentNumber={normalizedDocNumber(lien) || null}
                viewLink={lien.viewLink}
                recorderUrl={recorderSearchUrl}
                recordedDate={lien.recordingDate || lien.recordedDate}
              />
            </div>
            </React.Fragment>
          ))}
          <div className="kyp-method" data-testid="ownership-state-tax-registry">
            State tax liens filed since 2018 are kept in the Illinois Department of Revenue’s <a href="https://tax.illinois.gov/programs/taxlienregistry.html" target="_blank" rel="noopener noreferrer">State Tax Lien Registry ↗</a>, not at the county Recorder. This report did not check that registry.
          </div>
          {showHistoricalFilings && (
            <>
              <KypSubhead className="kyp-subhead-minor" subsection={subsections.historical}>
                <span className="lbl">Older filings</span>
                <span className="ct">{historicalLiens.length} on record</span>
                <span className="rule" />
              </KypSubhead>
              <details className="kyp-recorder-details" data-print-open data-testid="ownership-historical-filings">
              <summary><span className="kyp-recorder-label">{filingKinds(historicalLiens)}</span><span className="kyp-recorder-count">{unconfirmed.length ? `${unconfirmed.length} with no release — verify` : "All released"}</span><span className="kyp-recorder-chevron" aria-hidden="true">⌄</span></summary>
              <div className="kyp-recorder-content">
              {historicalLiens.map((lien: any, index: number) => {
                const documentNumber = normalizedDocNumber(lien);
                const release = releaseFor(documentNumber);
                return (
                  <div id={claimTarget(documentNumber || lien.recordingDate || lien.recordedDate)} className="kyp-xact claim cleared" key={`historical-${documentNumber || index}`}>
                    <div className="xtop"><span className="xttl">{filingPresentation(lien, lien.extracted).title}</span></div>
                    <div className="xtags">
                      <span className="kyp-mt cleared">{({ released: "Released", ended: "Ended by court sale", likely_cleared: "Likely cleared" } as Record<string, string>)[lien.status] ?? "To verify"}</span>
                      {!lien.isReleased && <span className="xtag att">No release on record</span>}
                      {lien.scope === "building" && <span className="xtag">Against the building</span>}
                      {lien.scope === "unclear" && <span className="xtag">Unit or building not clear</span>}
                    </div>
                    <div className="xgrid">
                      <div className="xf">
                        <span className="k">Resolution evidence</span>
                        <span className="v">
                          {release
                            ? `Release document #${release.documentNumber}${release.recordedDate ? `, recorded ${formatRecordedDate(release.recordedDate)}` : ""}`
                            : lien.isReleased
                              ? lien.extracted?.released_by ? `Release document #${lien.extracted.released_by}` : "Recorder result marks this filing released"
                              : lien.resolutionNote}
                        </span>
                      </div>
                    </div>
                    <FilingFacts filing={lien} cityRecords={cityRecords} />
                    <DocRef
                      documentNumber={documentNumber || null}
                      viewLink={lien.viewLink}
                      recorderUrl={recorderSearchUrl}
                      recordedDate={lien.recordingDate || lien.recordedDate}
                      releasedBy={release?.documentNumber ? { documentNumber: release.documentNumber, url: release.viewLink } : null}
                    />
                  </div>
                );
              })}
              </div>
              </details>
            </>
          )}
        </>
      )}
      </div>

      <KypSubhead subsection={subsections.other}>
        <span className="lbl">All recorded documents</span>
        <span className="ct">{lienData?.searchFailed ? "Search incomplete" : `${recorderInstruments.length} on record`}</span>
        <span className="rule" />
      </KypSubhead>
      <div>
      <details className="kyp-recorder-details" data-testid="ownership-deed-history">
        <summary><span className="kyp-recorder-label">Deed history</span><span className="kyp-recorder-count">{!titleKnown ? "Search incomplete" : `${deedInstruments.length} recorded instrument${deedInstruments.length === 1 ? "" : "s"}`}</span><span className="kyp-recorder-chevron" aria-hidden="true">⌄</span></summary>
        <div className="kyp-recorder-content">
          <div className="kyp-method">Every deed returned for this PIN, including transfers that are not qualifying sales. Document links open Recorder results; locate the listed number there because direct document links expire.</div>
          {!titleKnown && <div className="kyp-status-empty unknown">The Recorder search could not be verified; this history may be incomplete.</div>}
          {deedInstruments.length > 0
            ? <RecorderInstrumentList documents={deedInstruments} recorderSearchUrl={recorderSearchUrl} testId="ownership-deed-documents" deeds />
            : <div className="kyp-status-empty unknown">{isLoadingLiens ? "Deed records are loading." : "No deed instruments were returned for this PIN."}</div>}
        </div>
      </details>
      <details className="kyp-recorder-details" data-testid="ownership-other-instruments">
        <summary><span className="kyp-recorder-label">Mortgages, releases and other filings</span><span className="kyp-recorder-count">{otherInstruments.length} record{otherInstruments.length === 1 ? "" : "s"}</span><span className="kyp-recorder-chevron" aria-hidden="true">⌄</span></summary>
        <div className="kyp-recorder-content">
          <div className="kyp-method">Mortgages, releases, modifications, and other filings returned for this PIN. An index entry alone does not establish current debt or title status. Document links open Recorder results by PIN.</div>
          {lienData?.searchFailed && <div className="kyp-status-empty unknown">The Recorder search failed; this index may be incomplete.</div>}
          {otherInstruments.length > 0
            ? <RecorderInstrumentList documents={otherInstruments} recorderSearchUrl={recorderSearchUrl} testId="ownership-recorder-index" />
            : <div className="kyp-status-empty unknown">{isLoadingLiens ? "Recorder instruments are loading." : "No other Recorder instruments were returned for this PIN."}</div>}
        </div>
      </details>
      </div>
      <OwnerLiensSection
        pin={pin || pinLookupData?.pin || lienData?.pin || null}
        city={city}
        lienData={lienData}
        DocRefComponent={DocRef}
        subsection={subsections.ownerLiens}
      />
      <div className="kyp-src">
        Sources: Cook County Assessor transfer records, Illinois transfer filings and Cook County Recorder instruments. Sale prices are declared transfer amounts. Loan amounts are original recorded principal, not balances; positions and refinance relationships are inferred from recording evidence and must be confirmed at title.
      </div>
    </div>
  );
}