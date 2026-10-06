/** Search completion is separate from whether the publisher's archive covers all history. */
export function zoningHistoryStatus(coverage: any, actionCount: number, error = false) {
  const searched = coverage?.cityCouncil?.complete === true && coverage?.zba?.checked === true;
  if (error || !coverage) return {
    badge: "Search unavailable",
    summary: "Zoning history could not be checked — no conclusion about recorded actions is available.",
    empty: "The zoning-history search could not be completed. This is not a finding that no actions exist.",
  };
  if (!searched) return {
    badge: actionCount > 0 ? `${actionCount} actions · search incomplete` : "Search incomplete",
    summary: actionCount > 0
      ? `${actionCount} recorded zoning action${actionCount === 1 ? '' : 's'} found — some source searches could not be completed.`
      : "No matching actions returned, but the zoning-history search could not be completed.",
    empty: "No matching actions were returned from the available records, but one or more source searches were incomplete. This is not a confirmed no-match result.",
  };
  return {
    badge: actionCount > 0 ? `${actionCount} recorded action${actionCount === 1 ? '' : 's'}` : "No actions found",
    summary: actionCount > 0
      ? `${actionCount} recorded zoning action${actionCount === 1 ? '' : 's'} found for this address.`
      : "No recorded zoning actions found for this address in the searched City Council and ZBA records.",
    empty: "The City Council and Zoning Board record searches completed with no matching actions for this address. This does not establish that no application was ever filed; historical archive coverage remains limited.",
  };
}
