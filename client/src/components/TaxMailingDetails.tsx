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
      <h4 id="tax-mailing-details-heading" className="kyp-subhead sub kyp-tax-mailing-heading">
        <span className="lbl">Tax bill mailing information</span>
        <span className="ct">Cook County Treasurer</span>
      </h4>

      {hasMailing && mailing ? (
        <>
          <div className="kyp-recgrid inline kyp-tax-facts kyp-tax-mailing-grid">
            <div>
              <span className="k">County-listed recipient</span>
              <span className="v">
                {mailing.recipientName?.trim() || "Not returned by Cook County Treasurer"}
              </span>
            </div>
            <div>
              <span className="k">Tax mailing address</span>
              {mailing.addressLines.length > 0 ? (
                <address className="kyp-tax-address v not-italic">
                  {mailing.addressLines.map((line, index) => (
                    <div className="kyp-tax-address-line" key={`${index}-${line}`}>
                      {line}
                    </div>
                  ))}
                </address>
              ) : (
                <div className="v">Not returned by Cook County Treasurer</div>
              )}
            </div>
          </div>

          <p className="kyp-tax-mailing-note">
            Cook County Treasurer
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
        <div className="kyp-tax-state" role="status">
          County-listed recipient and tax mailing address are unavailable. No owner
          or property address is substituted. Tax-bill routing information, when
          available, is not proof of legal ownership or occupancy.
          {isRefreshing && (
            <span className="kyp-tax-muted">
              {" "}Refreshing Cook County Treasurer details…
            </span>
          )}
        </div>
      )}
    </div>
  );
}
