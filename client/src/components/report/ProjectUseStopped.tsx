import type { UseScan } from "@shared/projectUses";

interface Props {
  use: string | null;
  decision: UseScan;
  zoning?: string | null;
  prohibitedBy?: string;
  onChangeUse?: () => void;
  onRunAnyway?: () => void;
}

/** What Project Use Analysis says when there is nothing to analyze. */
export function ProjectUseStopped({ use, decision, zoning, prohibitedBy, onChangeUse, onRunAnyway }: Props) {
  if (decision !== "not_allowed") return (
    <p className="text-sm text-muted-foreground" data-testid="analysis-empty">
      {!use ? "Select a use to see project-specific analysis."
        : decision === "home" ? "This section compares nearby businesses, so it does not apply to a home. See Zoning & Allowed Uses, Development Potential and Rental Market."
        : "Project-specific analysis is not available for this selected use."}
    </p>
  );
  return (
    <div className="kyp-verdict no" data-testid="analysis-not-allowed">
      <span className="vk">Not allowed</span>
      <div className="vh">{use} is not allowed here</div>
      <p className="vp">
        {prohibitedBy ? <>The <b>{prohibitedBy}</b> prohibits this use on this lot.</> : <>It is not an allowed use in <b>{zoning}</b>. It would need a rezoning passed by City Council.</>}
        {" "}Nearby competitors were not looked up.
      </p>
      {onRunAnyway && !prohibitedBy && <p className="vp mt-1 no-print">Is the business already here, or are you planning a rezoning? You can still run it.</p>}
      <div className="flex flex-wrap gap-2 mt-3 no-print">
        {onChangeUse && <button type="button" className="cyp-upd" onClick={onChangeUse}>Change Use</button>}
        {onRunAnyway && !prohibitedBy && <button type="button" className="cyp-upd quiet" onClick={onRunAnyway} data-testid="button-run-anyway">Run It Anyway</button>}
      </div>
    </div>
  );
}
