import React from "react";
import type { FinancialTimelineEvent, LoanSpan, TimelineSale } from "../../lib/ownershipFinancialTimeline";

interface FinancialHistoryTimelineProps {
  events: FinancialTimelineEvent[];
  loans?: LoanSpan[];
  sales?: TimelineSale[];
  renderSale?: (event: FinancialTimelineEvent) => React.ReactNode;
}

const DAY = 86_400_000;
const formatAmount = (amount: number): string =>
  `$${Math.round(amount).toLocaleString("en-US")}`;

function jumpToRecord(targetId: string) {
  const target = document.getElementById(targetId);
  if (!target) return;

  // The full record may sit inside a collapsed list.
  for (let el = target.parentElement; el; el = el.parentElement) if (el instanceof HTMLDetailsElement) el.open = true;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
  target.classList.add("kyp-target-flash");
  window.setTimeout(() => target.classList.remove("kyp-target-flash"), 1400);
}

/** One row per event. A loan's bar runs from its recorded date to its release, a
 * later sale or today, and sales are drawn through every row, so overlaps,
 * replacements and still-open loans can be seen without comparing dates. */
export function FinancialHistoryTimeline({ events, loans = [], sales = [], renderSale }: FinancialHistoryTimelineProps) {
  const now = Date.now();
  const dated = events.flatMap(event => event.ms == null ? [] : [event.ms]);
  const from = Math.min(now - 365 * DAY, ...dated);
  const at = (ms: number) => Math.min(100, Math.max(0, ((ms - from) / (now - from)) * 100));
  const spans = new Map(loans.map(loan => [`loan-${loan.key}`, loan]));
  const marks = sales.filter(sale => !sale.isTransfer && sale.ms > 0 && sale.ms <= now);
  const endYear = new Date(now).getUTCFullYear();
  const step = Math.max(1, Math.ceil((endYear - new Date(from).getUTCFullYear()) / 4));
  const years = Array.from({ length: 5 }, (_, index) => endYear - index * step)
    .filter(year => Date.UTC(year, 0, 1) >= from);

  return (
    <section className="kyp-fht" aria-label="Ownership and financing history, newest first">
      {events.length === 0 ? (
        <div className="kyp-fht__empty">
          <strong>No sales or financing events found.</strong>
          <span>Available recorded events will appear here.</span>
        </div>
      ) : (
        <>
          <div className="kyp-fht__legend" aria-hidden="true">
            {marks.length > 0 && <span><i className="sale" />Sale</span>}
            {loans.length > 0 && <><span><i className="open" />Loan, no release found</span><span><i className="closed" />Loan, released or sold</span></>}
            {events.some(event => event.kind === "claim" || event.kind === "foreclosure") && <span><i className="claim" />Lien or lawsuit</span>}
          </div>
          <ol className="kyp-fht__list">
            {events.map((event) => {
              const loan = spans.get(event.key);
              const isSale = event.kind === "sale";
              const body = (
                <>
                  <span className="kyp-fht__date">{event.date}</span>
                  {isSale && renderSale ? renderSale(event) : (
                    <span className="kyp-fht__copy">
                      <strong className="kyp-fht__label">{event.label}</strong>
                      {event.description && <span className="kyp-fht__description">{event.description}</span>}
                      {event.terms.length > 0 && <span className="kyp-fht__description">{event.terms.join(" · ")}</span>}
                      {event.valueSignal && <span className="kyp-fht__signal">{event.valueSignal}</span>}
                      {event.portfolio && <span className="kyp-fht__flag">* Covers several parcels. This address’s share is not stated.</span>}
                      {(loan?.note || event.status) && <span className="kyp-fht__status">{loan?.note || event.status}</span>}
                    </span>
                  )}
                  <span className="kyp-fht__track" aria-hidden="true">
                    {marks.map(sale => <i className="kyp-fht__sale-line" key={sale.key} style={{ left: `${at(sale.ms)}%` }} />)}
                    {loan
                      ? <i className={`kyp-fht__bar kyp-fht__bar--${loan.state}`} style={{ left: `${at(loan.start)}%`,
                          width: loan.state === "unknown" ? undefined : `${at(loan.end ?? now) - at(loan.start)}%` }} />
                      : event.ms != null && <i className={`kyp-fht__dot kyp-fht__dot--${event.kind}`} style={{ left: `${at(event.ms)}%` }} />}
                  </span>
                  <span className="kyp-fht__amount">
                    {event.amount != null ? `${formatAmount(event.amount)}${event.portfolio || event.scopeWarning?.startsWith("*") ? "*" : ""}`
                      : event.kind === "financing" ? <small>{event.label === "Loan modified" ? "No new amount" : "Amount not read"}</small> : null}
                  </span>
                </>
              );
              return (
                <li className={`kyp-fht__item kyp-fht__item--${event.kind}`} key={event.key} data-event-key={event.key}>
                  {isSale && renderSale ? <div className="kyp-fht__row">{body}</div> : (
                    <button
                      type="button"
                      data-print-keep
                      className="kyp-fht__row"
                      onClick={() => jumpToRecord(event.targetId)}
                      title={`${event.fullRecord}. Jump to the full record.`}
                      aria-label={`${event.date}. ${event.fullRecord}. ${loan?.note || event.status}.${event.valueSignal ? ` ${event.valueSignal}.` : ""}${event.scopeWarning ? ` ${event.scopeWarning}` : ""} Jump to the full record.`}
                    >{body}</button>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="kyp-fht__axis" aria-hidden="true">
            <span className="kyp-fht__track">{years.map(year => <em key={year} style={{ left: `${at(Date.UTC(year, 0, 1))}%` }}>{year}</em>)}</span>
          </div>
        </>
      )}

      {events.some(event => event.valueSignal?.endsWith("*")) && (
        <p className="kyp-fht__qualification">* An estimate, not an appraisal: the range if the loan was 70% to 80% of value, the usual cap on cash-out loans for one- to four-unit homes (<a href="https://singlefamily.fanniemae.com/media/20786/display" target="_blank" rel="noopener noreferrer">Fannie Mae limits ↗</a>). A borrower who took less had a higher value. FHA, VA and commercial loans can follow other limits.</p>
      )}
    </section>
  );
}

export default FinancialHistoryTimeline;
