import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { KypSubhead } from "@/components/report/AccordionSection";
import { likelyRealEstate, type BusinessTypeRow, type LenderGroup, type LoanPurchase } from "@shared/sbaUses";

export const sbaMoney = (n: number) => n >= 999_500 ? `$${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M` : n >= 1_000 ? `$${Math.round(n / 1_000)}K` : `$${Math.round(n)}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const month = (d?: string | null) => d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" }) : "Date not given";
const pct = (n: number) => `${Number(n.toFixed(2))}%`;
const google = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
const maps = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

// Some SBA borrower names arrive with HTML entities (e.g. "Josephine&#39;s Market")
const decodeEntities = (s: string) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** Title case for an ALL-CAPS borrower name. Mixed-case names are left alone. */
function niceName(raw: string): string {
  const s = decodeEntities(raw);
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|[\s\-\/("'.])([a-z])/g, (_, p, c) => p + c.toUpperCase()).replace(/'S\b/g, "'s")
    .replace(/\b(Llc|Inc|Ltd|Pc|Sc|Nfp|Ii|Iii|Iv)\b\.?/g, (m) => m.toUpperCase());
}

const Subhead = ({ n, label, count, testid }: { n: number; label: string; count: string; testid: string }) =>
  <KypSubhead subsection={n} data-testid={testid}><span className="lbl">{label}</span><span className="ct">{count}</span><span className="rule" /></KypSubhead>;

/** Lenders in one kind of loan. Those that financed the report's kind of business come first, marked. */
function Lenders({ title, about, group, use, amountOf = "loan" }: { title: string; about: string; group: LenderGroup; use?: { one: string; many: string } | null; amountOf?: string }) {
  const [all, setAll] = useState(false);
  const max = Math.max(1, ...group.rows.map((r) => r.count));
  return <div className="kyp-lend">
    <h4>{title}</h4>
    <p className="about">{about}</p>
    {group.loans === 0 ? <p className="kyp-emptypanel">None found in Cook County since October 2019.</p> : <>
      <p className="sum"><b>{plural(group.loans, "loan")}</b> from {plural(group.lenders, "lender")}. Typical {amountOf} {sbaMoney(group.typical)}.
        {group.rate && ` Starting rate about ${pct(group.rate.median)} in the past year, and ${group.rate.variable} of ${group.rate.of} can change later.`}</p>
      {use && group.use && <p className={`sum use${group.use.loans ? "" : " none"}`}>{group.use.loans ? <><b>{plural(group.use.loans, "loan")} to {use.many}</b> from {plural(group.use.lenders, "lender")}. Typical {amountOf} {sbaMoney(group.use.typical)}.</> : `None of these went to ${use.many}.`}</p>}
      {group.rows.map((r, i) => <div key={r.name} className={`kyp-lendrow${i >= 5 && !all ? " loan-overflow" : ""}`} data-testid="lender-row">
        <a className="nm" href={google(`${r.name} SBA loans Chicago`)} target="_blank" rel="noopener noreferrer">{r.name}</a>
        <span className="n">{plural(r.count, "loan")}</span>
        <span className="meta">Typical {sbaMoney(r.typical)}</span><span className="meta r">Last {month(r.last)}</span>
        {r.use && use && <span className="usechip">{plural(r.use.count, `${use.one} loan`)} · {r.use.count === 1 ? "" : "typical "}{sbaMoney(r.use.typical)} · {r.use.count === 1 ? "" : "last "}{month(r.use.last)}</span>}
        <i className="bar" style={{ width: `${Math.max(1, (r.count / max) * 100)}%` }} />
      </div>)}
      {group.rows.length > 5 && <button type="button" className="kyp-morelink" aria-expanded={all} onClick={() => setAll(!all)}>
        {all ? "Show fewer" : group.lenders > group.rows.length ? `Show top ${group.rows.length} of ${group.lenders}` : `Show all ${group.rows.length}`}</button>}
    </>}
  </div>;
}

function Types({ types }: { types: BusinessTypeRow[] }) {
  const [all, setAll] = useState(false);
  return <>
    <div className="kyp-lendtypes" role="table" aria-label="Loans by type of business">
      <div className="hd" role="row"><span role="columnheader">Type of business</span><span role="columnheader">Loans</span><span role="columnheader">Typical loan</span><span role="columnheader">Smallest to largest</span></div>
      {types.map((t, i) => <div key={t.type} role="row" className={i >= 5 && !all ? "loan-overflow" : undefined}>
        <span role="cell">{t.type}{t.use && <em className="usechip">Your use</em>}</span><span role="cell">{t.count}</span><span role="cell"><b>{sbaMoney(t.typical)}</b></span>
        <span role="cell">{t.count === 1 ? "One loan" : `${sbaMoney(t.low)} to ${sbaMoney(t.high)}`}</span></div>)}
    </div>
    {types.length > 5 && <button type="button" className="kyp-morelink" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${types.length}`}</button>}
  </>;
}

function Loan({ loan, is504 }: { loan: any; is504: boolean }) {
  const place = `${loan.city || "Chicago"} IL`;
  const bought: LoanPurchase | null = loan.purchase ?? null;
  const notes = [loan.projectElsewhere && `Project in ${loan.projectElsewhere}`, loan.pending && "Approved, not shown as paid out yet"].filter(Boolean);
  return <div className="kyp-loanrow">
    <div className="lmain">
      <a className="lnm" href={maps(is504 || !loan.address ? `${loan.borrowerName} ${place}` : `${loan.address} ${place}`)} target="_blank" rel="noopener noreferrer">{niceName(loan.borrowerName || "Name not given")}</a>
      <div className="lmeta">{[loan.naicsDescription || "Type not given", loan.address && niceName(loan.address)].filter(Boolean).join(" · ")}</div>
      {notes.length > 0 && <div className="lmeta">{notes.join(" · ")}</div>}
      {bought && <div className="lbuy" data-testid="loan-purchase">{bought.by === "name" ? "Bought this building for" : "This building sold for"} <a href={`https://data.illinois.gov/resource/it54-y4c6.json?declaration_id=${encodeURIComponent(bought.id)}`} target="_blank" rel="noopener noreferrer">{sbaMoney(bought.price)}</a> in {month(bought.date)}
        {bought.other ? `, including ${sbaMoney(bought.other)} for ${bought.items || "equipment or other items"}` : ""}{bought.parcels > 1 ? `, one price for ${bought.parcels} parcels` : ""}{bought.by === "price" ? ". The date and price fit this loan" : ""}</div>}
      <div className="lvia">{is504 ? "504" : "7(a)"} · {is504 && loan.bank ? `${loan.bank} lent ${sbaMoney(loan.bankAmount)}, ${loan.lender} the SBA part` : loan.lender || "Lender not given"}{loan.months >= 12 ? ` · ${plural(Math.round(loan.months / 12), "year")}` : ""}</div>
    </div>
    <div className="lright"><div className="lamt">{sbaMoney(loan.amount)}</div><div className="ldate">{month(loan.approvalDate)}</div></div>
  </div>;
}

export function SBALoansView({ data, isLoading, zipCode, isError, onRetry }: { data: any; isLoading: boolean; zipCode?: string | null; isError?: boolean; onRetry?: () => void }) {
  const [shown, setShown] = useState(10);
  useEffect(() => { setShown(10); }, [zipCode]);
  if (isLoading) return <div className="space-y-3 pt-2" aria-label="Loading small business lending"><Skeleton className="h-16 rounded-lg" /><Skeleton className="h-32 rounded-lg" /></div>;
  if (isError || !data?.lending) return <div className="kyp-emptypanel" data-testid="sba-loans-error">
    The SBA loan files could not be checked right now.{onRetry && <> <button type="button" onClick={onRetry} className="underline text-[#2b3a9e]" data-testid="button-sba-loans-retry">Try again</button></>}
  </div>;

  const { summary, loans7a = [], loans504 = [], types = [], lending } = data;
  const { groups: g, use } = lending;
  const loans = [...loans7a.map((loan: any) => ({ loan, is504: false })), ...loans504.map((loan: any) => ({ loan, is504: true }))]
    .sort((a, b) => (b.loan.approvalDate || "").localeCompare(a.loan.approvalDate || ""));
  const sizes = loans.map((l) => l.loan.amount).sort((a, b) => a - b), mid = sizes.length >> 1;
  const typical = sizes.length % 2 ? sizes[mid] : (sizes[mid - 1] + sizes[mid]) / 2;
  const long = loans7a.filter((l: any) => likelyRealEstate(l.months, l.amount)), bought = loans7a.filter((l: any) => l.purchase).length;
  const total = lending.total.loans7a + lending.total.loans504;
  const asOf = new Date(`${lending.asOf}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  return <div className="kyp-sba-view" data-testid="sba-loans-view">
    {use && <p className="kyp-lenduse" data-testid="lending-use"><b>{use.loans ? `${plural(use.loans, "SBA loan")} to ${use.many}` : `No SBA loans to ${use.many}`}</b> in Cook County since October 2019{use.loans ? `, the last in ${month(use.last)}. Lenders that made them come first and are marked.` : ". The lists below show every lender."}</p>}

    <Subhead n={1} label="Buy or Build Your Space" count="Cook County lenders" testid="lending-space" />
    <div className="kyp-lendcols">
      <Lenders title="504 Loan: The Bank" about="For a building your business will use itself, not one you rent out. A bank lends the larger part, so start there." group={g.bank504} use={use} amountOf="bank loan" />
      <Lenders title="504 Loan: The Nonprofit" about="The other part is backed by the SBA and comes through an approved nonprofit." group={g.cdc504} use={use} amountOf="SBA-backed part" />
    </div>
    <Lenders title="7(a) Loan, Likely Real Estate" about="One lender for the whole loan. These ran 20 years or longer and were $150,000 or more." group={g.realEstate7a} use={use} />

    <Subhead n={2} label="Open, Equip or Run the Business" count="Cook County lenders" testid="lending-run" />
    <div className="kyp-lendcols">
      <Lenders title="All Other 7(a) Loans" about="Build-out, equipment and working capital. Those longer than 10 years may include some real estate." group={g.other7a} use={use} />
      <Lenders title="New Businesses" about="7(a) loans to businesses opening or up to two years old." group={g.new7a} use={use} />
    </div>

    <Subhead n={3} label="Buy an Existing Business" count="Cook County lenders" testid="lending-buy" />
    <Lenders title="Change of Ownership" about="7(a) loans the SBA marks as a change of ownership." group={g.change7a} use={use} />

    <Subhead n={4} label="Businesses Financed Nearby" count={`ZIP ${zipCode ?? data.zip}`} testid="lending-nearby" />
    {loans.length === 0 ? <p className="kyp-emptypanel">No SBA loans found in ZIP {zipCode ?? data.zip} since October 2019.</p> : <>
      <div className="kyp-cxtiles">
        <div className="kyp-cxtile"><div className="l">Loans</div><div className="n">{loans.length}</div><div className="s">{loans7a.length} are 7(a), {loans504.length} are 504</div></div>
        <div className="kyp-cxtile"><div className="l">Typical Loan</div><div className="n">{sbaMoney(typical)}</div><div className="s">{sbaMoney(sizes[0])} to {sbaMoney(sizes[sizes.length - 1])}</div></div>
        <div className="kyp-cxtile"><div className="l">Total Approved</div><div className="n">{sbaMoney(summary.totalAmount)}</div><div className="s">since October 2019</div></div>
        <div className="kyp-cxtile"><div className="l">Types of Business</div><div className="n">{types.length}</div><div className="s">as the SBA files name them</div></div>
      </div>
      <Types types={types} />
      <details className="kyp-disclose kyp-lendwho" data-print-open data-testid="lending-borrowers">
        <summary><span className="lbl">Who Got the Loans ({loans.length}), newest {month(loans[0].loan.approvalDate)}</span><span className="chv" aria-hidden="true">▾</span></summary>
        {long.length > 0 && data.salesChecked && <p className="lnote">{bought ? `${plural(bought, "of these 7(a) loans goes", "of these 7(a) loans go")} with a recorded building sale.` : "None of these 7(a) loans could be matched to a recorded building sale."}</p>}
        {data.salesChecked === false && <p className="lnote">State sale filings could not be checked, so building purchases are not shown.</p>}
        {loans.map((l, i) => <div key={i} className={i >= shown ? "loan-overflow" : undefined}><Loan {...l} /></div>)}
        {shown < loans.length && <button type="button" className="kyp-morelink" onClick={() => setShown(loans.length)}>Show all {loans.length}</button>}
      </details>
    </>}

    <div className="kyp-src">Lender lists cover {total.toLocaleString("en-US")} loans approved for Cook County projects since October 2019, as of {asOf}. They show who has made these loans, not who will approve yours. New-business and ownership-change loans are also counted in the other 7(a) lists. “Typical” is the middle loan: half were larger and half smaller. The files do not say what a 7(a) loan paid for, so “likely real estate” goes by length and size: the SBA allows up to 25 years for real estate and usually 10 for the rest (<a href="https://www.sba.gov/partners/lenders/7a-loan-program/terms-conditions-eligibility" target="_blank" rel="noopener noreferrer">SBA loan terms</a>). Nearby loans go by the borrower's address, which may not be the property the loan paid for, and a nearby 504 amount is only the SBA-backed part. A building sale is shown beside a 7(a) loan only when it closed near the loan date at the same address, and either the buyer is the borrower or the price fits the loan. The loan may also have paid for other things. Canceled and never-funded loans are left out{summary.dropped > 0 ? `, ${summary.dropped} of them in this ZIP` : ""}. Lender names open a Google search. Source: <a href="https://data.sba.gov/dataset/7a-504-foia" target="_blank" rel="noopener noreferrer">SBA 7(a) and 504 loan files</a>; <a href="https://data.illinois.gov/d/it54-y4c6" target="_blank" rel="noopener noreferrer">Illinois transfer filings</a>.</div>
  </div>;
}
