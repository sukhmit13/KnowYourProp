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

const SKIP = /^(?:N|S|E|W|NORTH|SOUTH|EAST|WEST|PO|P|O|POST|OFFICE)$/;
/** House or box number, street name and ZIP: two records write "N Sample Ave" and "NORTH SAMPLE AVENUE #2" for one place. */
function mailKey(address: string): string | null {
  const words = address.toUpperCase().replace(/[.#]/g, " ").split(/[\s,]+/).filter((w) => w && !SKIP.test(w));
  const zip = [...words].reverse().find((w) => /^\d{5}(?:-?\d{4})?$/.test(w))?.slice(0, 5);
  return words.length > 2 && zip ? `${words[0]} ${words[1]} ${zip}` : null;
}

/** Where the tax bill goes beside where the County's own file sends mail. `same` is null when either one is missing or can't be read. */
export function compareMailing(bill: TaxBillMailing | null | undefined, county: { mailTo: string | null; mailAddress: string | null } | null | undefined) {
  const billAddress = bill?.addressLines.join(", ") || null, countyAddress = county?.mailAddress || null;
  const a = billAddress && mailKey(billAddress), b = countyAddress && mailKey(countyAddress);
  return { bill: bill ? { name: bill.recipientName, address: billAddress, checkedAt: bill.checkedAt } : null,
    county: county ? { name: county.mailTo, address: countyAddress } : null, same: a && b ? a === b : null };
}
