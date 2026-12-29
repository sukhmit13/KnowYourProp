import { PTAB_SEARCH, PTAB_SINCE, ptabCaseUrl, ptabOutcome, type PtabCase } from "@shared/ptabAppeals";

const money = (value: number | null) => value === null ? "—" : `$${value.toLocaleString("en-US")}`;
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** Appeals to the State, the stage after the Board of Review. */
export function PtabAppeals({ cases, loading }: { cases: PtabCase[] | null | undefined; loading: boolean }) {
  return (
    <div data-testid="ptab-appeals">
      <h4 className="kyp-charttitle">State Board (PTAB){cases?.length ? ` · ${cases.length} ${cases.length === 1 ? "case" : "cases"}` : ""}</h4>
      {loading ? <div className="kyp-tax-state">Checking the State's appeal records…</div>
        : !cases ? <div className="kyp-tax-state">The State's appeal records could not be checked. Reload to try again.</div>
        : !cases.length ? <div className="kyp-tax-state">No State appeal on file for this PIN.</div>
        : (
          <div className="overflow-x-auto">
            <table className="kyp-dtab kyp-tax-table kyp-appeal-table" data-testid="ptab-table">
              <colgroup><col className="c1" /><col className="c2" /><col className="c2" /><col className="c4" /><col className="c5" /></colgroup>
              <thead><tr><th>Tax year / reason</th><th>Board of Review</th><th>State</th><th>Outcome</th><th>Case</th></tr></thead>
              <tbody>{cases.map((c) => {
                const outcome = ptabOutcome(c);
                return (
                  <tr key={c.docket}>
                    <td className="base"><b>TY{c.taxYear}</b>{c.reason && <span className="why">{c.reason}</span>}</td>
                    <td><b>{money(c.boardTotal)}</b></td>
                    <td><b>{money(c.stateTotal)}</b></td>
                    <td><span className={`kyp-tax-outcome ${outcome.kind === "reduced" || outcome.kind === "increase" ? outcome.kind : ""}`}>{outcome.label}</span></td>
                    <td className="base"><a href={ptabCaseUrl(c.docket)} target="_blank" rel="noopener noreferrer">{c.docket}</a>{c.closed && <span className="sm">Closed {day(c.closed)}</span>}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
      <p className="kyp-tax-muted">
        The Illinois Property Tax Appeal Board is the step after the Board of Review. Its <a href={PTAB_SEARCH} target="_blank" rel="noopener noreferrer">case search</a> starts with tax year {PTAB_SINCE}, and a new case appears once it has a number. Checked every two weeks.
      </p>
    </div>
  );
}
