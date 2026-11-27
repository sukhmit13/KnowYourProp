import React from "react";
import type { FinancialTimelineEvent } from "../../lib/ownershipFinancialTimeline";

interface FinancialHistoryTimelineProps {
  events: FinancialTimelineEvent[];
  renderSale?: (event: FinancialTimelineEvent) => React.ReactNode;
}

const formatAmount = (amount: number): string =>
  `$${Math.round(amount).toLocaleString("en-US")}`;

function jumpToRecord(targetId: string) {
  const target = document.getElementById(targetId);
  if (!target) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
  target.classList.add("kyp-target-flash");
  window.setTimeout(() => target.classList.remove("kyp-target-flash"), 1400);
}

export function FinancialHistoryTimeline({ events, renderSale }: FinancialHistoryTimelineProps) {
  return (
    <section className="kyp-fht" aria-label="Ownership and financing history, newest first">
      {events.length === 0 ? (
        <div className="kyp-fht__empty">
          <strong>No sales or financing events found.</strong>
          <span>Available recorded events will appear here.</span>
        </div>
      ) : (
        <ol className="kyp-fht__list">
          {events.map((event) => {
            const isForeclosure = event.kind === "foreclosure";
            const amountText = event.amount == null
              ? event.label === "Loan modified" ? "No new amount stated" : "Amount not extracted"
              : formatAmount(event.amount);

            return (
              <li className={`kyp-fht__item kyp-fht__item--${event.kind}`} key={event.key} data-event-key={event.key}>
                <span className="kyp-fht__date">{event.date}</span>
                <span className="kyp-fht__marker" aria-hidden="true" />
                {event.kind === "sale" && renderSale ? renderSale(event) : (
                <button
                  type="button"
                  data-print-keep
                  className={`kyp-fht__event${isForeclosure ? " kyp-fht__event--context" : ""}`}
                  onClick={() => jumpToRecord(event.targetId)}
                  title={`${event.fullRecord}. Jump to the full record.`}
                  aria-label={`${event.fullRecord}.${event.scopeLabel ? ` Scope: ${event.scopeLabel}.` : ""}${event.scopeWarning ? ` ${event.scopeWarning}` : ""} Jump to the full record.`}
                >
                  <span className="kyp-fht__event-head">
                    <span className="kyp-fht__event-copy">
                      <span className="kyp-fht__kind">
                        {isForeclosure ? "Foreclosure context" : event.kind === "sale" ? event.label === "Transfer recorded" ? "Transfer" : "Sale" : "Financing"}
                      </span>
                      <strong className="kyp-fht__label">{event.label}</strong>
                    </span>
                    {!isForeclosure && (event.amount != null || event.amountLabel) && (
                      <span className="kyp-fht__amount">
                        <strong>{amountText}</strong>
                        {event.amountLabel && <small>{event.amountLabel}</small>}
                      </span>
                    )}
                  </span>

                  {(event.scopeLabel || event.scopeWarning || event.portfolio) && (
                    <span className={`kyp-fht__scope${event.portfolio ? " kyp-fht__scope--portfolio" : ""}`}>
                      {(event.scopeLabel || event.portfolio) && (
                        <span className="kyp-fht__scope-main">
                          {event.portfolio && <strong className="kyp-fht__scope-asterisk" aria-hidden="true">*</strong>}
                          {event.scopeLabel && <span className="kyp-fht__scope-label">{event.scopeLabel}</span>}
                          {event.portfolio && <span className="kyp-fht__portfolio-tag">Portfolio scope</span>}
                        </span>
                      )}
                      {event.scopeWarning && <span className="kyp-fht__scope-warning">{event.scopeWarning}</span>}
                    </span>
                  )}

                  {event.description && <span className="kyp-fht__description">{event.description}</span>}

                  {event.terms.length > 0 && (
                    <span className="kyp-fht__terms" aria-label="Recorded loan terms">
                      {event.terms.map((term, index) => (
                        <span className="kyp-fht__term" key={`${event.key}-term-${index}`}>{term}</span>
                      ))}
                    </span>
                  )}

                  {isForeclosure && (
                    <span className="kyp-fht__context-note">
                      Recorded foreclosure context; not a borrowing event.
                    </span>
                  )}
                  {event.status && <span className="kyp-fht__status">{event.status}</span>}
                  <span className="kyp-fht__record-cue">View full filing <span aria-hidden="true">→</span></span>
                </button>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <aside className="kyp-fht__qualification">
        <strong>How to read this</strong>
        <p>Loan amounts are recorded financing, not property appraisals or current balances.</p>
        <p>Foreclosure context alone does not establish why a sale price changed.</p>
      </aside>
    </section>
  );
}

export default FinancialHistoryTimeline;
