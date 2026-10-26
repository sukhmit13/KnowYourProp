import React from "react";
import type { TaxBillMailing } from "@shared/taxMailing";

interface TaxMailingDetailsProps {
  mailing?: TaxBillMailing | null;
  isRefreshing?: boolean;
}

function checkedDateLabel(checkedAt: string): string {
  const date = new Date(checkedAt);
  if (Number.isNaN(date.getTime())) return checkedAt;

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function TaxMailingDetails({
  mailing,
  isRefreshing = false,
}: TaxMailingDetailsProps) {
  const hasMailing = Boolean(mailing);

  return (
    <div
      className="kyp-tax-mailing"
      data-testid="tax-mailing-details"
      aria-labelledby="tax-mailing-details-heading"
    >
      <h3 id="tax-mailing-details-heading" className="kyp-subhead">
        <span className="lbl">Tax bill mailing information</span>
        <span className="ct">Cook County Treasurer</span>
      </h3>

      {hasMailing && mailing ? (
        <>
          <div className="kyp-recgrid inline kyp-tax-facts" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))" }}>
            <div style={{ display: "block", minWidth: 0 }}>
              <span className="k" style={{ display: "block", whiteSpace: "normal", marginBottom: 6 }}>County-listed recipient</span>
              <span className="v" style={{ display: "block", whiteSpace: "normal", overflowWrap: "anywhere" }}>
                {mailing.recipientName?.trim() || "Not returned by Cook County Treasurer"}
              </span>
            </div>
            <div style={{ display: "block", minWidth: 0 }}>
              <span className="k" style={{ display: "block", whiteSpace: "normal", marginBottom: 6 }}>Tax mailing address</span>
              {mailing.addressLines.length > 0 ? (
                <address className="kyp-tax-address v not-italic break-words" style={{ display: "block", whiteSpace: "normal", overflowWrap: "anywhere" }}>
                  {mailing.addressLines.map((line, index) => (
                    <div className="kyp-tax-address-line" key={`${index}-${line}`}>
                      {line}
                    </div>
                  ))}
                </address>
              ) : (
                <div>Not returned by Cook County Treasurer</div>
              )}
            </div>
          </div>

          <p className="kyp-note">
            Source: Cook County Treasurer
            {" · "}
            Checked{" "}
            <time dateTime={mailing.checkedAt}>
              {checkedDateLabel(mailing.checkedAt)}
            </time>
            . This is tax-bill routing information, not proof of legal ownership or
            occupancy.
          </p>
          {isRefreshing && (
            <div className="kyp-tax-statusline" role="status" aria-live="polite">
              <span className="kyp-tax-muted">
                Refreshing county mailing details; the record shown above is retained.
              </span>
            </div>
          )}
        </>
      ) : (
        <p className="kyp-note" role="status">
          County-listed recipient and tax mailing address are unavailable. No owner
          or property address is substituted. Tax-bill routing information, when
          available, is not proof of legal ownership or occupancy.
          {isRefreshing && (
            <span className="kyp-tax-muted">
              {" "}Refreshing Cook County Treasurer details…
            </span>
          )}
        </p>
      )}
    </div>
  );
}
