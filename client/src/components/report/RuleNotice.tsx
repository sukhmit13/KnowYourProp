import { useQuery } from "@tanstack/react-query";
import type { ReaderFlag } from "@shared/ruleBook";

const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });

/** Says so when City Council has changed a rule this section uses and the site has not caught up. Silent otherwise. */
export function RuleNotice({ rules }: { rules: RegExp }) {
  const { data } = useQuery<ReaderFlag[]>({ queryKey: ["/api/rule-flags"], staleTime: 3_600_000 });
  const hits = (data ?? []).filter((f) => rules.test(f.rule));
  if (!hits.length) return null;
  return <>{hits.map((f) => (
    <div className="kyp-caveat" key={f.rule + f.record} data-testid="rule-notice">
      <b>This rule may have changed.</b> City Council passed <a href={f.url} target="_blank" rel="noopener noreferrer">{f.record}</a> on {day(f.passed)}, which touches: {f.name}. The answer here has not been checked against it yet.
    </div>
  ))}</>;
}
