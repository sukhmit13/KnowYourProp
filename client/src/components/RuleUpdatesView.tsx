import { useQuery } from "@tanstack/react-query";
import { matterUrl, type CodeChange, type RuleFlag } from "@shared/ruleBook";

const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric" });
const Change = ({ c, date }: { c: CodeChange; date: string }) => (
  <li className="text-sm"><a className="underline" href={matterUrl(c.matterId)} target="_blank" rel="noopener noreferrer">{c.record}</a>, {date}. {c.title}</li>
);

interface Check { checkedAt: string | null; stale: boolean; rules: RuleFlag[]; also: CodeChange[] }

/** Owner-only: every rule typed into the site, when it was last read, and what City Council has passed since. */
export function RuleUpdatesView() {
  const { data, isLoading, isError } = useQuery<Check>({ queryKey: ["/api/discovery/rule-updates"] });
  if (isLoading) return <p className="py-6 text-sm">Loading the rules…</p>;
  if (isError || !data) return <p className="py-6 text-sm">The rules could not be loaded. Try again.</p>;
  const due = data.rules.filter((r) => r.newer.length || r.overdue), coming = data.rules.filter((r) => r.pending.length);
  return (
    <div className="space-y-6" data-testid="rule-updates">
      <p className="text-sm">
        {data.checkedAt ? <>City Clerk records last checked {day(data.checkedAt)}. </> : <>City Clerk records have not been checked yet. </>}
        {data.stale ? <b>The automatic check has stopped, so changes may be missing below.</b> : <>The site checks them every day.</>} Nothing here changes a rule by itself.
      </p>
      <section>
        <h3 className="mb-2 font-semibold">Needs a Look</h3>
        {!due.length ? <p className="text-sm">{data.stale ? "Not checked." : "No rule on the site has changed since it was last read."}</p> : <ul className="space-y-4">{due.map(({ rule, newer, overdue }) => (
          <li key={rule.id}>
            <p className="font-medium">{rule.name}</p>
            {overdue && <p className="text-sm">Due for a check since {day(rule.recheckBy!)}. <a className="underline" href={rule.source} target="_blank" rel="noopener noreferrer">Official source</a></p>}
            <ul className="mt-1 space-y-1">{newer.map((c) => <Change key={c.record} c={c} date={`passed ${day(c.passed!)}`} />)}</ul>
          </li>
        ))}</ul>}
      </section>
      {data.also.length > 0 && <section>
        <h3 className="mb-2 font-semibold">Other Zoning & Building Changes Passed</h3>
        <p className="mb-2 text-sm">These do not name a rule the site uses, but a title can leave something out.</p>
        <ul className="space-y-1">{data.also.map((c) => <Change key={c.record} c={c} date={`passed ${day(c.passed!)}`} />)}</ul>
      </section>}
      {coming.length > 0 && <section>
        <h3 className="mb-2 font-semibold">Proposed, Not Passed</h3>
        <ul className="space-y-4">{coming.map(({ rule, pending }) => (
          <li key={rule.id}><p className="font-medium">{rule.name}</p><ul className="mt-1 space-y-1">{pending.map((c) => <Change key={c.record} c={c} date={`introduced ${day(c.introduced)}`} />)}</ul></li>
        ))}</ul>
      </section>}
      <section>
        <h3 className="mb-2 font-semibold">Every Rule & Its Source</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b"><th className="py-2 pr-4">Rule</th><th className="py-2 pr-4">Code sections</th><th className="py-2">Last read</th></tr></thead>
            <tbody>{data.rules.map(({ rule }) => (
              <tr key={rule.id} className="border-b align-top">
                <td className="py-2 pr-4"><a className="underline" href={rule.source} target="_blank" rel="noopener noreferrer">{rule.name}</a></td>
                <td className="py-2 pr-4">{rule.sections.join(", ") || "Not a City rule"}{rule.recheckBy && <small className="block">Check again by {day(rule.recheckBy)}</small>}</td>
                <td className="whitespace-nowrap py-2">{day(rule.checked)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
