import React from "react";
import type { ZeroTaxReview } from "@shared/zeroTaxReview";

export function ZeroTaxExemptionReview({ review }: { review: ZeroTaxReview | undefined }) {
  if (!review) return null;
  const latest = review.records[0];
  const assessmentClass = review.assessmentClass?.trim().toUpperCase();
  const differentClass = !!latest && !!assessmentClass && assessmentClass !== "EX"
    && review.assessmentYear != null && review.assessmentYear >= latest.year;
  return (
    <aside className="kyp-caveat" data-testid="zero-tax-exemption-review">
      <strong>{review.status === "matched" ? "County property-tax exemption recorded"
        : review.status === "unavailable" ? "Zero-tax explanation could not be checked"
        : "Zero-tax explanation not established"}</strong>
      {review.status === "matched" ? (
        <>
          <p>The county’s exempt-parcel register lists this exact PIN as class EX for tax years{" "}
            {Array.from(new Set(review.records.map(record => record.year))).join(", ")}.</p>
          {review.records.map(record => (
            <p key={`${record.year}-${record.ownerName}`}>TY{record.year} · {record.ownerName || "Owner not published"} · Exempt (EX)</p>
          ))}
          {review.matchedZeroAmountYears.length > 0 && (
            <p>The reported zero-amount years {review.matchedZeroAmountYears.join(", ")} match recorded exemption years.
              This explains the exemption context; it is not independent verification of installment amounts or payment.</p>
          )}
          {differentClass && <p><b>Newer or conflicting assessment:</b> the TY{review.assessmentYear} assessment lists class {review.assessmentClass}, not EX.
            Historical exemption does not establish the current owner’s exemption or future tax bill.</p>}
          <p>The register does not specify the legal exemption basis. A recorded owner’s name is not a verified nonprofit-status check.</p>
        </>
      ) : (
        <p>{review.status === "unavailable"
          ? "The official parcel-exemption lookup was unavailable. A failed check does not mean the parcel is taxable or exempt."
          : "No matching exemption was returned in the published register. The register begins with TY2022 and can be incomplete or provisional; absence is not proof that no exemption exists."}</p>
      )}
      <p>A $0 amount due can mean a bill was paid; a $0 amount billed or missing installment data requires a separate explanation.
        Nonprofit ownership alone does not establish a property-tax exemption. Religious, educational, charitable and government uses may qualify,
        but the parcel and tax year need official exemption evidence. Do not assume a prior owner’s exemption transfers to the buyer.</p>
      <p><a className="kyp-morelink" href={review.sourceUrl} target="_blank" rel="noopener noreferrer">Cook County exempt-parcel register ↗</a>
        {" · "}Checked {new Date(review.checkedAt).toLocaleDateString("en-US", { timeZone: "UTC" })}</p>
    </aside>
  );
}
