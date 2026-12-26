export interface CountyLookupState {
  label: string;
  detail: string;
  retry: "pin" | "tax" | null;
}

export function countyLookupState(input: {
  hasAddress: boolean;
  pin: string | null | undefined;
  pinLoading: boolean;
  pinError: boolean;
  /** The search finished and the county has nothing at this address. */
  noParcel?: boolean;
  taxLoading: boolean;
  taxError: boolean;
  hasTaxData: boolean;
}): CountyLookupState {
  if (input.hasTaxData) return { label: "Parcel details available", detail: "Some parcel characteristics are available; this does not verify a Treasurer bill or payment status.", retry: null };
  if (input.pin) {
    if (input.taxLoading || input.pinLoading) return { label: "Loading parcel details", detail: "PIN resolved. Loading county parcel characteristics…", retry: null };
    if (input.taxError) return { label: "Parcel lookup failed", detail: "The county lookup failed. This does not mean there is no tax bill or building record.", retry: "tax" };
    return { label: "Parcel details unavailable", detail: "PIN resolved, but substantive parcel characteristics were not returned. This does not establish that the county has no building record.", retry: "tax" };
  }
  if (input.pinLoading) return { label: "Resolving PIN", detail: "Finding the parcel PIN before checking county tax records…", retry: null };
  if (input.pinError) return { label: "PIN lookup failed", detail: "The automatic PIN lookup failed, so tax records have not been checked. Retry the lookup or enter a PIN in Parcel, Building & Historic Status.", retry: "pin" };
  if (input.noParcel) return { label: "No parcel found", detail: "No parcel found at this address, so no county record is shown. Confirm the likely parcel or enter a PIN near the top of the report.", retry: null };
  if (input.hasAddress) return { label: "PIN not resolved", detail: "The automatic lookup did not resolve a parcel PIN. Retry the lookup or enter a PIN in Parcel, Building & Historic Status.", retry: "pin" };
  return { label: "Awaiting address", detail: "An address or parcel PIN is needed to check county tax records.", retry: null };
}