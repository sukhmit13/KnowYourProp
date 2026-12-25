import { ASSESSOR_APPEALS_SINCE, assessorOutcome, assessorReducedYears, type AssessorAppeal } from "@shared/assessorAppeals";

const money = (value: number | null) => value === null ? "—" : `$${Math.round(value).toLocaleString("en-US")}`;
const parts = (land: number | null, building: number | null) => land === null && building === null ? null
  : <span className="sm">Land {land?.toLocaleString("en-US") ?? "—"} · Bldg {building?.toLocaleString("en-US") ?? "—"}</span>;
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Appeals at the Assessor's office, the stage before the Board of Review. */
export function AssessorAppeals({ appeals }: { appeals: AssessorAppeal[] | undefined }) {
  const filers = new Map<string, { filings: number; reduced: Set<number> }>();
  for (const appeal of appeals ?? []) {
    if (!appeal.filedBy) continue;
    const filer = filers.get(appeal.filedBy) ?? { filings: 0, reduced: new Set<number>() };
    filer.filings += 1;
    if (assessorOutcome(appeal).kind === "reduced") filer.reduced.add(appeal.taxYear);
    filers.set(appeal.filedBy, filer);
  }
  return (
    <div data-testid="assessor-appeals">
      <h4 className="kyp-charttitle">
        Assessor{appeals?.length ? ` · ${count(appeals.length, "filing")} · ${count(assessorReducedYears(appeals).length, "tax year")} reduced` : ""}
      </h4>
      {!appeals ? (
        <div className="kyp-tax-state">The Assessor's appeal records are not in this report. Reload to try again.</div>
      ) : appeals.length === 0 ? (
        <div className="kyp-tax-state">No Assessor appeal on record for this PIN since {ASSESSOR_APPEALS_SINCE}.</div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="kyp-dtab kyp-tax-table kyp-appeal-table" data-testid="assessor-appeals-table">
              <colgroup><col className="c1" /><col className="c2" /><col className="c2" /><col className="c4" /><col className="c5" /></colgroup>
              <thead><tr><th>Tax year / reason</th><th>As mailed</th><th>After appeal</th><th>Outcome</th><th>Filed by</th></tr></thead>
              <tbody>
                {appeals.map((appeal, index) => {
                  const outcome = assessorOutcome(appeal);
                  // Values on an open case are not the result of the appeal.
                  const decided = outcome.kind !== "open";
                  return (
                    <tr key={`${appeal.caseNumber}-${index}`}>
                      <td className="base">
                        <b>TY{appeal.taxYear}</b>
                        {appeal.appealType && <span className="why">{appeal.appealType[0].toUpperCase() + appeal.appealType.slice(1)}</span>}
                        {appeal.reasons.map(reason => <span className="why sub" title={reason} key={reason}>{reason}</span>)}
                      </td>
                      <td><b>{money(appeal.mailedTotal)}</b>{parts(appeal.mailedLand, appeal.mailedBuilding)}</td>
                      <td>{decided ? <><b>{money(appeal.certifiedTotal)}</b>{parts(appeal.certifiedLand, appeal.certifiedBuilding)}</> : <b>—</b>}</td>
                      <td><span className={`kyp-tax-outcome ${outcome.kind === "reduced" || outcome.kind === "increase" ? outcome.kind : ""}`}>{outcome.label}</span></td>
                      <td className="base">{appeal.filedBy ?? "Not named"}{appeal.caseNumber && <span className="sm">Case {appeal.caseNumber}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filers.size > 0 && (
            <div className="kyp-tax-filer-list">
              <h4 className="kyp-charttitle">Named on Assessor appeals</h4>
              {Array.from(filers, ([name, filer]) => (
                <div className="kyp-rep" key={name}>
                  <span><b>{name}</b></span>
                  <span>{count(filer.filings, "filing")} · {filer.reduced.size ? `reduced TY${Array.from(filer.reduced).join(", TY")}` : "no reductions"}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
