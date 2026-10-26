/** Bill-routing information, not ownership or occupancy evidence. */
export interface TaxBillMailing {
  recipientName: string | null;
  addressLines: string[];
  propertyAddressLines: string[];
  source: "cook_county_treasurer";
  checkedAt: string;
}

/** An absent block on a failed refresh must not erase prior evidence. */
export function mergeTaxMailing(
  previous: TaxBillMailing | null | undefined,
  incoming: TaxBillMailing | null | undefined,
): TaxBillMailing | null {
  if (!incoming) return previous ?? null;
  // Never attach an old recipient to a newly changed mailing address.
  return incoming;
}
