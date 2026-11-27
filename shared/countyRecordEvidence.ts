/** A year heading with zero placeholders and unknown status is not a bill. */
export function hasTaxBillEvidence(data: {
  totalAnnualTaxAmount?: unknown;
  taxYears?: Array<{ billed?: number; installment1?: number; installment2?: number; status?: string }>;
} | null | undefined): boolean {
  if (!data) return false;
  const amount = data.totalAnnualTaxAmount;
  if (amount != null && amount !== "" && Number.isFinite(Number(amount)) && Number(amount) >= 0) return true;
  return (data.taxYears ?? []).some(year =>
    (year.billed ?? 0) > 0 || (year.installment1 ?? 0) > 0 || (year.installment2 ?? 0) > 0);
}

export function hasParcelDetailEvidence(tax: any, lookup: any): boolean {
  const cd = lookup?.characteristicsData;
  const commercial = lookup?.commercialData;
  return [
    tax?.landSquareFeet, tax?.buildingSquareFeet, tax?.yearBuilt, tax?.stories,
    cd?.landSf, cd?.buildingSf, cd?.yearBuilt, cd?.rooms, cd?.bedrooms,
    commercial?.landSf, commercial?.bldgSf, commercial?.yearBuilt, commercial?.totalUnits,
  ].some(value => value != null && value !== "" && Number.isFinite(Number(value)) && Number(value) > 0)
    || [tax?.buildingUse, tax?.buildingType, commercial?.propertyTypeUse, cd?.use]
      .some(value => typeof value === "string" && value.trim().length > 0);
}
