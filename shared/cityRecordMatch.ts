import { parseFlexDate } from "./lienDistress";
import { filingPresentation } from "./recorderFilingDetails";

/** The hearings file writes a violation code as "063014", the violations file as "CN063014". */
const codeKey = (code: unknown) => String(code ?? "").replace(/\D/g, "").replace(/^0+/, "");
const day = (value: unknown) => String(value ?? "").slice(0, 10);
/** "2019 M1 401234" and "19-M1-401234" are one case. So are "19BT08245A" and "19 BT 08245". */
const caseKey = (value: unknown) => {
  const bare = String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(?:19|20)(?=\d\d[A-Z])/, "");
  return /^(\d{2}[A-Z]+\d{4,})[A-Z]?$/.exec(bare)?.[1] ?? "";
};

/** City hearing docket numbers printed in a recorded document, such as "19BT08245A". */
export const docketNumbers = (text: string): string[] =>
  Array.from(new Set((text.toUpperCase().match(/\b\d{2}[ -]?B[A-Z][ -]?\d{5}[ -]?[A-Z]?\b/g) ?? []).map(found => found.replace(/[ -]/g, ""))));

export interface CityRecords { violations: any[] | null; hearings: any[] | null; scofflaw: any | null }

/**
 * The City record behind a filing with the county Recorder. "case" means both files carry the same case number.
 * "date" means the filing concerns a building violation but names none, so it is only the City's last citation
 * before the filing was recorded, and must be shown as that. Null means the filing is not about a violation.
 */
export function cityRecordFor(claim: any, { violations, hearings, scofflaw }: CityRecords) {
  const doc = claim?.extracted, facts = filingPresentation(claim, doc);
  const readable = doc && !doc.index_only && ["high", "medium"].includes(doc.extraction_confidence);
  const cases = new Set([facts.caseNumber, ...(readable ? doc.city_dockets ?? [] : [])].map(caseKey).filter(Boolean));
  const matched = (hearings ?? []).filter(hearing => cases.has(caseKey(hearing.id)));
  const onScofflawList = !!scofflaw?.caseNumber && cases.has(caseKey(scofflaw.caseNumber));

  if (matched.length) {
    const cited = new Set(matched.flatMap(hearing => (hearing.cited ?? []).map((v: any) => `${codeKey(v.code)}|${day(v.date)}`)));
    return { basis: "case" as const, hearings: matched, onScofflawList,
      violations: (violations ?? []).filter(v => codeKey(v.violationCode) && cited.has(`${codeKey(v.violationCode)}|${day(v.violationDate)}`)) };
  }
  const aboutBuilding = facts.cause === "building violation"
    || (/\bcity of chicago\b/i.test(facts.claimant) && /building (?:code|violation)|unsafe|demoli/i.test(`${facts.documentTitle ?? ""} ${facts.basis}`));
  if (!aboutBuilding && !onScofflawList) return null;
  const filed = parseFlexDate(claim.recordedDate || claim.recordingDate);
  const dates = filed === null ? [] : (violations ?? []).map(v => day(v.violationDate))
    .filter(date => { const cited = parseFlexDate(date); return cited !== null && cited <= filed; }).sort();
  const last = dates[dates.length - 1];
  return { basis: "date" as const, hearings: [], onScofflawList, violations: last ? violations!.filter(v => day(v.violationDate) === last) : [] };
}

export type CityRecordMatch = NonNullable<ReturnType<typeof cityRecordFor>>;
