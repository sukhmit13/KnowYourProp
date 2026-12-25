import React from "react";
import type { ZeroTaxReview } from "@shared/zeroTaxReview";

const money = (amount: number) => amount.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** [2026, 2025, 2024, 2022] reads "TY2024–2026, 2022". */
export function yearRanges(years: number[]): string {
  const sorted = Array.from(new Set(years)).sort((a, b) => b - a);
  const ranges: Array<[number, number]> = [];
  for (const year of sorted) {
    const last = ranges[ranges.length - 1];
    if (last && last[0] === year + 1) last[0] = year; else ranges.push([year, year]);
  }
  return `TY${ranges.map(([from, to]) => from === to ? from : `${from}–${to}`).join(", ")}`;
}

/** What the county's records say about a $0 bill. Data only: it never says who would qualify next. */
export function ZeroTaxExemptionReview({ review }: { review: ZeroTaxReview | undefined }) {
  if (!review) return null;
  const covered = review.coveredYears ?? [];
  const exempt = review.records.some(record => record.classCode === "EX");
  const unexplained = review.zeroAmountYears.filter(year =>
    !review.matchedZeroAmountYears.includes(year) && !covered.some(row => row.year === year));
  const owners = new Map<string, { name: string; classCode: string; years: number[] }>();
  for (const { ownerName, classCode, year } of review.records) {
    const key = `${ownerName}|${classCode}`;
    if (!owners.has(key)) owners.set(key, { name: ownerName || "Owner not published", classCode, years: [] });
    owners.get(key)!.years.push(year);
  }
  const assessmentClass = review.assessmentClass?.trim().toUpperCase();
  return (
    <aside className="kyp-caveat" data-testid="zero-tax-exemption-review">
      <strong>{exempt ? "Listed by the county as tax-exempt"
        : review.records.length ? "On the county’s exempt-parcel register"
        : covered.length && !unexplained.length ? "$0 bill: exemptions cover all of it"
        : review.status === "unavailable" ? "Exempt-parcel register did not answer"
        : "$0 bill: no exemption found on record"}</strong>
      {Array.from(owners.values()).map(owner => (
        <p key={`${owner.name}-${owner.classCode}`}>{owner.name} · {owner.classCode === "EX" ? "Exempt (EX)" : `listed with class ${owner.classCode}, not EX`} · {yearRanges(owner.years)}</p>
      ))}
      {covered.map(row => (
        <p key={row.year}>TY{row.year} · {row.types.join(", ")} · {money(row.amount)} in exemptions, $0 left to bill</p>
      ))}
      {unexplained.length > 0 && (covered.length > 0 || review.records.length > 0) && (
        <p>{yearRanges(unexplained)} · $0 with no exemption found</p>
      )}
      {exempt && assessmentClass && assessmentClass !== "EX" && review.assessmentYear != null && (
        <p>TY{review.assessmentYear} assessment · class {review.assessmentClass}, not EX</p>
      )}
      {review.status !== "not_needed" && (
        <p>{review.status === "unavailable" ? "This does not mean the parcel is taxable or exempt. "
          : "The register starts with tax year 2022. It does not give the legal reason, or say whether a new owner would qualify. "}
          <a className="kyp-morelink" href={review.sourceUrl} target="_blank" rel="noopener noreferrer">Cook County exempt-parcel register ↗</a>
          {" · "}Checked {new Date(review.checkedAt).toLocaleDateString("en-US", { timeZone: "UTC" })}</p>
      )}
    </aside>
  );
}
