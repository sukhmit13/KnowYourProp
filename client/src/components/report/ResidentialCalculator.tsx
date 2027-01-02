import React, { useEffect, useMemo, useRef, useState } from "react";
import { calculatePMT, formatNumberInput, type ValuationSnapshot } from "@/lib/valuation";
import { rentSuggestions } from "@/lib/rentSuggestions";
import {
  ARM_YEARS, DEFAULT_DOWN, RENT_ALLOWANCE, armAfter, dealMetrics, fhaAnnualPremium, homeDeal, minimumDown, taxesForNewOwner,
  type ArmYears, type HomeDealInputs, type HomeLoan, type HomeUse,
} from "@/lib/residentialDeal";
import type { HomeInsurance } from "@shared/homeInsurance";
import type { LocalLoanRates, OtherLoanRates } from "@shared/loanRates";
import type { ExemptionRecord } from "@shared/exemptions";
import { buyerTaxAtPrice, STATE_FACTOR, type BuyerTaxInput } from "@shared/buyerTax";
import type { UnitClaim } from "@shared/propertyUnits";
import { assertCalculatorProposalCurrent, type CalculatorChatController, type CalculatorChatField, type CalculatorChatState } from "@shared/calculatorChat";
import { SectionNumberContext } from "./AccordionSection";
import { LedgerRow, ValuationTag } from "./ValuationLedger";

/** Only what the person changed. Everything else keeps following the records as they arrive. */
export interface HomeEdits {
  use?: HomeUse; loan?: HomeLoan; arm?: ArmYears; down?: Partial<Record<HomeLoan, number>>; rate?: Partial<Record<HomeLoan, number>>; years?: number;
  price?: number | null; improvements?: number; homes?: number; ownHome?: number;
  taxes?: number | null; insurance?: number | null; hoa?: number | null; utilities?: number | null;
  allowance?: number; managed?: boolean; management?: number; beds?: Record<number, number>; rents?: Record<number, number | null>;
}
/** Any of the averages can be missing: a source that did not answer, or a report open since before it was added. */
export interface LoanFacts extends Partial<OtherLoanRates> {
  rate?: number | null; date?: string | null; local?: LocalLoanRates | null;
  limits?: { year: number; fha: number[]; conventional: number[] } | null;
}
export interface ResidentialCalculatorProps {
  runId: number | null;
  isCondo?: boolean;
  /** The report's one count of homes, where it came from, and every source that states a number. */
  homes: { count: number | null; label: string; claims: UnitClaim[]; disagree: boolean };
  onHomesForReport?: (count: number) => void;
  savedPrice?: number | null; listingPrice?: number | null; lastSale?: { price: number; date: string } | null;
  taxBill?: { amount: number; year: string | number | null } | null; exemptions?: ExemptionRecord | null;
  /** The County's values by year, and the year Chicago is next reassessed, for the tax at the buyer's price. */
  assessedValues?: BuyerTaxInput["values"]; reassessed?: number;
  /** A rough figure from the building's size. Left out for a condo, where the association insures the building. */
  /** What insurance typically costs in the ZIP, by kind of home. */
  typicalInsurance?: HomeInsurance | null; listingMonthlyHoa?: number | null;
  loans?: LoanFacts | null;
  rentRoll?: any[] | null; rentHistory?: any[] | null; nearbyRents?: any; zipRents?: any; zipCode?: string | null; hudRents?: any; totalBeds?: number | null; baths?: number | null;
  investor?: boolean;
  savedEdits?: HomeEdits | null;
  /** Saves the person's own changes with the report. Resolves false when they could not be saved. */
  onSave?: () => Promise<boolean>;
  onPriceChange?: (price: string) => void;
  onSnapshot?: (snapshot: ValuationSnapshot) => void;
  onMetric?: (runId: number | null, metric: string | undefined) => void;
  onChatController?: (controller: CalculatorChatController | null) => void;
  /** Opens the calculator for business and commercial loans. */
  onOtherLoans?: () => void;
}

const MAX_HOMES = 4;
/** Years the rate stays the same: a fixed loan for its whole life, an adjustable one for its first years. */
const TERMS = ["30", "15", "5", "7", "10"] as const;
type Term = typeof TERMS[number];
const TERM_NAMES: Record<Term, string> = { "30": "30-year fixed", "15": "15-year fixed", "5": "5-year ARM", "7": "7-year ARM", "10": "10-year ARM" };
const usd = (n: number) => `${n < 0 ? "−" : ""}$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;
const pct = (n: number, digits = 1) => `${n < 0 ? "−" : ""}${Math.abs(n).toFixed(digits)}%`;
const day = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const typed = (text: string): number | null => { const n = Number(text.replace(/,/g, "")); return text.trim() === "" || !Number.isFinite(n) ? null : Math.max(0, n); };
const shown = (n: number | null | undefined) => (n == null ? "" : formatNumberInput(String(Math.round(n * 1000) / 1000)));
const claimText = (claim: UnitClaim) => `${claim.label}${claim.date ? ` (${claim.date.length > 4 ? claim.date.slice(0, 4) : claim.date})` : ""}: ${claim.count}`;

/** Text that can be typed freely: "7." and "" stay as typed until the box is left. */
function NumberBox({ label, value, onChange, prefix, suffix, placeholder }: {
  label: string; value: number | null; onChange: (value: number | null) => void; prefix?: string; suffix?: string; placeholder?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return <span className={`kyp-inprefix ${suffix ? "suf" : ""}`}>
    {prefix && <span className="fx">{prefix}</span>}
    <input aria-label={label} className="kyp-input num" inputMode="decimal" value={draft ?? shown(value)} placeholder={placeholder}
      onChange={(event) => { const text = formatNumberInput(event.currentTarget.value); setDraft(text); onChange(typed(text)); }}
      onBlur={() => setDraft(null)} />
    {suffix && <span className="fx">{suffix}</span>}
  </span>;
}

function Control({ label, tag, note, slider, ...box }: React.ComponentProps<typeof NumberBox> & {
  tag?: React.ReactNode; note?: React.ReactNode; slider?: { min: number; max: number; step: number };
}) {
  return <div className="kyp-dial">
    <div className="top"><span className="nm">{label}{tag}</span><NumberBox label={label} {...box} /></div>
    {slider && <input type="range" aria-label={`${label} slider`} min={slider.min} max={slider.max} step={slider.step}
      value={Math.min(slider.max, Math.max(slider.min, box.value ?? slider.min))} onChange={(event) => box.onChange(Number(event.currentTarget.value))} />}
    {note && <div className="nt">{note}</div>}
  </div>;
}

function Choice<T extends string | number>({ label, value, options, onPick }: { label: string; value: T; options: Array<[T, string]>; onPick: (value: T) => void }) {
  return <div className="kyp-seg wide" role="group" aria-label={label}>{options.map(([key, text]) =>
    <button key={key} type="button" className={value === key ? "on" : ""} aria-pressed={value === key} onClick={() => onPick(key)}>{text}</button>)}</div>;
}

export function ResidentialCalculator(props: ResidentialCalculatorProps) {
  const { runId, isCondo = false, homes, loans, savedEdits, onSave, onPriceChange, onSnapshot, onMetric, onChatController } = props;
  const section = React.useContext(SectionNumberContext);
  const [edits, setEdits] = useState<HomeEdits>(savedEdits ?? {});
  const [changing, setChanging] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [saved, setSaved] = useState<"" | "saving" | "saved" | "failed">("");
  const touched = useRef(false);
  const edit = (change: HomeEdits) => { touched.current = true; setEdits((now) => ({ ...now, ...change })); };

  // ── What the records say, until the person says otherwise ──
  const use: HomeUse = edits.use ?? (props.investor ? "rent" : "live");
  const loan: HomeLoan = edits.loan ?? "conventional";
  const recordedHomes = isCondo ? 1 : Math.min(MAX_HOMES, homes.count ?? 1);
  const count = isCondo ? 1 : edits.homes ?? recordedHomes;
  // FHA adjustable loans have no published average, so the choice is offered for conventional loans only.
  const arm = loan === "conventional" ? edits.arm : undefined;
  const years = edits.years ?? 30;
  const price = edits.price !== undefined ? edits.price : props.savedPrice || props.listingPrice || null;
  const fixed30 = loans?.rate ? { rate: loans.rate, date: loans.date ?? "" } : null;
  const averageFor = (term: Term) => (loan === "fha" ? { "30": loans?.fha, "15": null, "5": null, "7": null, "10": null }
    : { "30": fixed30, "15": loans?.fifteen, "5": loans?.arm5, "7": loans?.arm7, "10": null })[term] ?? null;
  const term = String(arm ?? years) as Term;
  const average = averageFor(term);
  // An average for another kind of loan is better than an empty box, but it is named as what it is.
  const stand = average ?? fixed30;
  const rate = edits.rate?.[loan] ?? stand?.rate ?? null;
  const least = minimumDown(loan, use, count, !!arm);
  const downPct = edits.down?.[loan] ?? Math.max(DEFAULT_DOWN[loan], least);
  const tax = taxesForNewOwner(props.taxBill?.amount || null, props.exemptions, use);
  const taxAt = (as: HomeUse) => buyerTaxAtPrice({ price, use: as, bill: props.taxBill ? { year: Number(props.taxBill.year) || null, amount: props.taxBill.amount || null } : null, exemptions: props.exemptions, values: props.assessedValues });
  const taxLater = taxAt(use);
  // The higher of the two, so the payment does not rest on a bill that leaves with the seller or on an appeal nobody has won yet.
  const planFor = (first: number | null, at: typeof taxLater) => at && first != null ? Math.max(first, at.amount) : first;
  const taxes = edits.taxes !== undefined ? edits.taxes : planFor(tax.amount, taxLater);
  const typical = (isCondo ? props.typicalInsurance?.condo : props.typicalInsurance?.building) ?? null;
  const atPrice = edits.taxes === undefined && taxLater != null && taxes === taxLater.amount;
  const insurance = edits.insurance !== undefined ? edits.insurance : typical?.now ?? null;
  const hoa = edits.hoa !== undefined ? edits.hoa : props.listingMonthlyHoa ?? (isCondo ? null : 0);
  const rows = useMemo(() => rentSuggestions({
    homes: count, isCondo, roll: props.rentRoll, history: props.rentHistory, nearby: props.nearbyRents, zip: props.zipRents, zipCode: props.zipCode,
    hud: props.hudRents, totalBeds: props.totalBeds, baths: props.baths, bedsChosen: edits.beds,
  }), [count, isCondo, props.rentRoll, props.rentHistory, props.nearbyRents, props.zipRents, props.zipCode, props.hudRents, props.totalBeds, props.baths, edits.beds]);
  const ownHome = Math.min(edits.ownHome ?? 0, count - 1);
  const rentOf = (index: number) => edits.rents && index in edits.rents ? edits.rents[index] : rows[index]?.start?.monthly ?? null;
  const rented = rows.map((_, index) => index).filter((index) => use === "rent" || index !== ownHome);
  const allowance = edits.allowance ?? RENT_ALLOWANCE;
  const managed = edits.managed ?? false;
  const inputs: HomeDealInputs = {
    use, homes: count, price, improvements: edits.improvements ?? 0, loan, downPct, rate, years, annualTaxes: taxes, annualInsurance: insurance, monthlyHoa: hoa,
    rents: rented.map(rentOf), allowancePct: allowance, managementPct: managed ? edits.management ?? 6 : 0, annualUtilities: edits.utilities ?? null,
  };
  const deal = homeDeal(inputs);
  const earns = rented.length > 0;
  /** The same numbers for the other way of using the building, so both can stand side by side. */
  const dealFor = (as: HomeUse) => {
    const need = minimumDown(loan, as, count, !!arm), down = edits.down?.[loan] ?? Math.max(DEFAULT_DOWN[loan], need);
    const result = homeDeal({ ...inputs, use: as, downPct: down, annualTaxes: edits.taxes !== undefined ? edits.taxes : planFor(taxesForNewOwner(props.taxBill?.amount || null, props.exemptions, as).amount, taxAt(as)),
      rents: rows.map((_, index) => index).filter((index) => as === "rent" || index !== ownHome).map(rentOf) });
    return { ...result, down, note: loan === "cash" ? "all cash" : loan === "fha" && as === "rent" ? "FHA does not allow this" : down < need ? `${down}% down, needs ${need}%` : `${down}% down` };
  };
  const afterRent = deal.payment - deal.rentKept;
  const complete = deal.missing.length === 0;
  // Without a price, a rate or a rent there is no cash flow to show; a missing cost is named beside the number.
  const flows = !deal.missing.some((item) => item === "price" || item === "interest rate" || item.startsWith("rent"));
  const without = complete ? "" : `so far, without ${deal.missing.join(", ")}`;

  // ── Loan rules ──
  const limits = loan === "cash" ? null : loans?.limits?.[loan === "fha" ? "fha" : "conventional"] ?? null;
  const limit = limits?.[count - 1] ?? null;
  const armLater = arm && price && rate != null ? armAfter(deal.loanAmount, rate, arm) : null;
  const paid = loans?.local;
  const paidHere = !paid || loan !== "conventional" || !paid.fixed30 || years === 15 ? null
    : arm ? paid[`arm${arm}`] && `Cook County buyers moving in with one typically paid ${paid[`arm${arm}`]!.rate.toFixed(2)}% in ${paid.year}, against ${paid.fixed30.rate.toFixed(2)}% for a 30-year fixed.`
    : use === "rent" && paid.rental30 ? `Cook County buyers of rentals typically paid ${paid.rental30.rate.toFixed(2)}% in ${paid.year}, against ${paid.fixed30.rate.toFixed(2)}% for people moving in.` : null;
  const debtCosts = deal.principalInterest + deal.mortgageInsurance + deal.taxes + deal.insurance + deal.hoa;
  const everyRent = rows.map((_, index) => rentOf(index));
  // An unknown cost would make the payment look smaller than it is, so the test waits for every number.
  const wholeRent = price && rate != null && taxes != null && insurance != null && hoa != null && everyRent.every((rent) => rent != null) ? everyRent.reduce<number>((sum, rent) => sum + rent!, 0) * 0.75 : null;
  type Check = { rule: string; detail: React.ReactNode; state: "good" | "bad" | "ctx"; word: string };
  const checks: Check[] = loan === "cash" ? [] : [
    { rule: "Smallest down payment", detail: loan === "fha" ? "3.5% of the price, one to four units." : use === "rent"
        ? `${least}% for ${count === 1 ? "one rental unit" : "a rental with two to four units"}.`
        : arm && count === 1 ? "5% with an adjustable rate." : count === 1 ? "5%, or 3% for first-time buyers and some programs." : "5% for two to four units when you live in one.",
      state: downPct >= least ? "good" : "bad", word: downPct >= least ? "Meets it" : `Needs ${least}%` },
    ...(limit && price ? [{ rule: "Largest loan", detail: `${usd(limit)} in Cook County for ${count === 1 ? "one home" : `${count} units`}, ${loans!.limits!.year}.`,
      state: deal.baseLoan <= limit ? "good" as const : "bad" as const, word: deal.baseLoan <= limit ? "Within it" : `${usd(deal.baseLoan - limit)} over` }] : []),
    ...(loan === "fha" ? [
      { rule: "You live there", detail: "FHA loans are for a home you move into within 60 days.", state: use === "live" ? "good" as const : "bad" as const, word: use === "live" ? "Living here" : "Rental" },
      ...(isCondo ? [{ rule: "Building approved by FHA", detail: <>Look the building up on <a href="https://entp.hud.gov/idapp/html/condlook.cfm" target="_blank" rel="noopener noreferrer">HUD's condo list</a>. We do not check it.</>, state: "ctx" as const, word: "Look it up" }] : []),
      ...(count >= 3 ? [{ rule: "Rent carries the building", detail: wholeRent == null ? "With three or four units, 75% of the rent for every unit must cover the full payment. Fill in every rent and cost to check."
          : `With three or four units, 75% of the rent for every unit (${usd(wholeRent)}) must cover the full payment (${usd(debtCosts)}). The lender uses the appraiser's rents.`,
        state: wholeRent == null ? "ctx" as const : wholeRent >= debtCosts ? "good" as const : "bad" as const, word: wholeRent == null ? "Not checked yet" : wholeRent >= debtCosts ? "Covers it" : `${usd(debtCosts - wholeRent)} short` }] : []),
    ] : []),
    ...(arm === 5 && price && rate != null ? [{ rule: "Lender tests a higher payment", detail: `With a 5-year ARM the lender checks that you can afford at least ${(rate + 2).toFixed(2)}%, not ${rate.toFixed(2)}%.`, state: "ctx" as const, word: `${usd(calculatePMT(deal.loanAmount, rate + 2, 30))}/mo` }] : []),
    ...(deal.mortgageInsurance > 0 ? [{ rule: "Mortgage insurance", detail: loan === "fha"
        ? `${pct(fhaAnnualPremium(deal.baseLoan, deal.loanToValue, years) * 100, 2)} of the loan a year, ${deal.loanToValue <= 90 ? "for 11 years" : "for the whole loan"}, plus 1.75% (${usd(deal.upfrontPremium)}) added to the loan.`
        : "Charged under 20% down, until 20% is paid off. About $30 to $70 a month for each $100,000 borrowed; we use $50.",
      state: "ctx" as const, word: `${usd(deal.mortgageInsurance)}/mo` }] : []),
  ];

  // ── Report, assistant and saving ──
  const change = JSON.stringify([inputs, edits]);
  const latest = useRef({ onSnapshot, onMetric, onSave, onPriceChange });
  latest.current = { onSnapshot, onMetric, onSave, onPriceChange };
  const report = useRef<() => void>(() => {});
  report.current = () => {
    latest.current.onSnapshot?.({
      calculationComplete: complete, selectedNoi: earns && use === "rent" ? deal.noi : 0, noiSource: earns ? "home_rents" : "none", metrics: dealMetrics(inputs, deal), noiModel: null,
      inputSnapshot: { calculationComplete: complete, loanType: loan, rentSource: "", interestRate: rate, monthlyHoa: hoa,
        hoaSource: hoa == null ? "Unknown" : edits.hoa !== undefined ? "Entered" : props.listingMonthlyHoa != null ? "Listing claim" : "Not a condo",
        grossIncomeForReport: earns && complete ? deal.rent * 12 : null,
        residential: { edits, inputs, deal, rentSources: rented.map((index) => ({ home: rows[index].name, beds: rows[index].beds, monthly: rentOf(index), source: edits.rents && index in edits.rents ? "entered" : rows[index].start?.text ?? null })) } },
    });
    latest.current.onMetric?.(runId, price && complete ? `Estimate · ${use === "rent" ? `${usd(deal.monthlyCashFlow)}/mo cash flow` : `${usd(earns ? afterRent : deal.payment)}/mo`}` : undefined);
  };
  // The page around this one is large, so it hears about a change once the slider stops.
  useEffect(() => {
    const timer = setTimeout(() => {
      report.current();
      if (!touched.current) return;
      if (edits.price !== undefined) latest.current.onPriceChange?.(edits.price == null ? "" : String(Math.round(edits.price)));
    }, 300);
    return () => clearTimeout(timer);
  }, [change]);
  useEffect(() => {
    if (!touched.current || !latest.current.onSave) return;
    setSaved("saving");
    const timer = setTimeout(() => {
      report.current();
      latest.current.onSave!().then((ok) => setSaved(ok ? "saved" : "failed"), () => setSaved("failed"));
    }, 1200);
    return () => clearTimeout(timer);
  }, [edits]);

  const applied = useRef<(() => void) | null>(null);
  const chat: CalculatorChatState = { runId: runId ?? 0, values: {
    purchasePrice: price, ...(loan !== "cash" ? { interestRate: rate, downPayment: downPct } : {}), annualTaxes: taxes, annualInsurance: insurance, monthlyHoa: hoa,
    ...(rented.length === 1 ? { annualRent: rentOf(rented[0]) == null ? null : rentOf(rented[0])! * 12 } : {}),
    ...(earns ? { vacancyResidential: allowance, managementPct: inputs.managementPct, utilities: edits.utilities ?? null } : {}),
  } };
  useEffect(() => {
    applied.current?.(); applied.current = null;
    onChatController?.({
      getState: () => chat,
      apply: async (proposal) => {
        assertCalculatorProposalCurrent(chat, proposal);
        const next: HomeEdits = {};
        const set: Partial<Record<CalculatorChatField, (value: number) => void>> = {
          purchasePrice: (v) => { next.price = v; }, interestRate: (v) => { next.rate = { ...edits.rate, [loan]: v }; }, downPayment: (v) => { next.down = { ...edits.down, [loan]: v }; },
          annualTaxes: (v) => { next.taxes = v; }, annualInsurance: (v) => { next.insurance = v; }, monthlyHoa: (v) => { next.hoa = v; },
          annualRent: (v) => { next.rents = { ...edits.rents, [rented[0]]: v / 12 }; }, vacancyResidential: (v) => { next.allowance = v; },
          managementPct: (v) => { next.managed = v > 0; next.management = v; }, utilities: (v) => { next.utilities = v; },
        };
        for (const item of proposal.changes) {
          if (!set[item.field]) throw new Error("This calculator does not have that number.");
          set[item.field]!(item.value);
        }
        await new Promise<void>((done) => { applied.current = done; edit(next); });
      },
    });
  });
  useEffect(() => () => onChatController?.(null), []);

  const prefix = section == null ? "" : `${String(section).padStart(2, "0")}.`;
  const step = (number: number, title: string, note: string) => <div id={`valuation-subsection-${prefix.slice(0, -1) || "valuation"}-${number}`} className="kyp-calcstep">
    <span className="n">{prefix}{number}</span><span className="t">{title}</span><span className="note">{note}</span></div>;
  const tag = (mine: boolean, text: string | null, kind: "rec" | "est" = "rec") => mine ? <ValuationTag kind="assume">Yours</ValuationTag> : text ? <ValuationTag kind={kind}>{text}</ValuationTag> : null;
  const priceTop = Math.max(1_000_000, Math.ceil((props.savedPrice || props.listingPrice || props.lastSale?.price || price || 0) * 2 / 100_000) * 100_000);
  const unsettled = !isCondo && edits.homes === undefined && (homes.disagree || homes.count == null);

  const line = (key: string, label: React.ReactNode, value: string, body: React.ReactNode, detail?: React.ReactNode, flag?: string) =>
    <div className={`kyp-calc-line ${open === key ? "open" : ""} ${flag ?? ""}`} key={key}>
      <button type="button" className="kyp-calc-row" id={`line-${key}`} aria-expanded={open === key} aria-controls={`edit-${key}`} onClick={() => setOpen(open === key ? null : key)}>
        <span className="l">{label}{detail && <s>{detail}</s>}</span><span className="v">{value}</span><span className="ed">{open === key ? "Done" : "Edit"}</span></button>
      {open === key && <div className="kyp-calc-body kyp-homeside" id={`edit-${key}`}>{body}</div>}
    </div>;
  // A house every record calls one unit has nothing to ask. A building with more, or records that disagree, does.
  const canChange = !isCondo && (recordedHomes > 1 || homes.disagree || homes.count == null);
  const asking = canChange && (unsettled || changing);
  const kind = isCondo ? "Condo" : ["House", "Two-flat", "Three-flat", "Four units"][count - 1];
  const showDues = isCondo || props.listingMonthlyHoa != null || edits.hoa !== undefined || open === "hoa";
  const guessed = insurance != null && edits.insurance === undefined;
  const bigNumber = !price ? "—" : use === "live" ? usd(earns ? afterRent : deal.payment) : flows ? usd(deal.monthlyCashFlow) : "—";
  const bigLabel = use === "live" ? earns ? "a month after rent" : "a month" : "monthly cash flow";
  const rentFrom = Array.from(new Set(rented.map((index) => edits.rents && index in edits.rents ? "your number" : rows[index]?.start ? { roll: "rent roll", past: "past listing", nearby: "rents nearby", hud: "HUD" }[rows[index].start!.kind] : "missing"))).join(", ");

  return <div className="kyp-homedeal kyp-calc" data-testid="residential-calculator" id="valuation-calculator-section">
    {step(1, "Your Numbers", use === "live" ? "what it costs to live here" : "what it earns as a rental")}
    <div className="kyp-calc-bar" aria-hidden="true"><b>{bigNumber}</b><span>{bigLabel}</span></div>

    {asking ? <div className="kyp-calc-ask kyp-homeside"><div className="kyp-dial">
            <div className="top"><span className="nm">Units in the Building{tag(edits.homes !== undefined && edits.homes !== recordedHomes, homes.count == null ? null : "On record")}</span></div>
            <Choice label="Units in the Building" value={count} options={[1, 2, 3, 4].map((n) => [n, n === 1 ? "1 unit" : `${n} units`] as [number, string])} onPick={(n) => { edit({ homes: n, ownHome: 0 }); setChanging(false); }} />
            <div className="nt" data-testid="home-count-source">
              {homes.count == null ? "No source records how many units there are. Please choose." : homes.disagree
                ? <>{unsettled && <b>Please confirm. </b>}Sources disagree. {homes.claims.map(claimText).join(" · ")}</> : `${homes.label[0].toUpperCase()}${homes.label.slice(1)}.`}
            </div>
          </div></div>
      : <p className="kyp-calc-kind"><b>{kind}</b>{edits.homes !== undefined ? ", your answer." : `, per the ${homes.label}.`}
        {canChange && <> <button type="button" className="kyp-linkbtn" onClick={() => setChanging(true)}>Change</button></>}
        {props.onHomesForReport && edits.homes !== undefined && edits.homes !== homes.count &&
          <> · <button type="button" className="kyp-linkbtn" onClick={() => props.onHomesForReport!(count)}>Use {count} in the whole report</button></>}</p>}

    {count > 1 ? <div className="kyp-calc-ways" role="group" aria-label="How will you use it?">{(["live", "rent"] as HomeUse[]).map((as) => {
      const d = dealFor(as), on = use === as;
      const main = as === "live" ? usd(d.payment - d.rentKept) : usd(d.monthlyCashFlow);
      const blank = !price || (loan !== "cash" && rate == null) || d.missing.some((item) => item.startsWith("rent"));
      return <button key={as} type="button" className={on ? "on" : ""} aria-pressed={on} onClick={() => edit({ use: as })}>
        <span className="h">{as === "live" ? "Living in One Unit" : count === 2 ? "Renting Out Both Units" : `Renting Out All ${count} Units`}<i>{on ? "Showing" : "Switch"}</i></span>
        <span className="n">{blank ? "—" : main}</span>
        <span className="u">{as === "live" ? "your cost each month, after rent" : "cash flow each month"}{!blank && d.missing.length > 0 ? `, so far, without ${d.missing.join(", ")}` : ""}</span>
        <span className="k"><span>{price ? usd(d.cashNeeded) : "—"} cash needed</span><span>{d.note}</span></span>
      </button>; })}</div>
    : <>
      <div className="kyp-seg wide" role="group" aria-label="How will you use it?">
        <button type="button" className={use === "live" ? "on" : ""} aria-pressed={use === "live"} onClick={() => edit({ use: "live" })}>Living Here</button>
        <button type="button" className={use === "rent" ? "on" : ""} aria-pressed={use === "rent"} onClick={() => edit({ use: "rent" })}>Renting It Out</button>
      </div>
    <div className="kyp-blocks three homedeal" data-testid="home-deal-headline">
      {use === "live" ? <>
        <div className="kyp-block ind-deep"><div className="bv">{price ? usd(deal.payment) : "—"}</div><div className="bl">Monthly payment</div><div className="bd">{price && without ? without : "loan, taxes, insurance and dues"}</div></div>
        <div className="kyp-block ind"><div className="bv">{price ? usd(deal.cashNeeded) : "—"}</div><div className="bl">Cash needed</div><div className="bd">before lender, title and moving costs</div></div>
        <div className="kyp-block slate"><div className="bv">{price ? usd(price) : "—"}</div><div className="bl">Price</div><div className="bd">{edits.price !== undefined ? "your number" : props.savedPrice ? "saved with this report" : props.listingPrice ? "asking price in the listing" : "enter a price to start"}</div></div>
      </> : <>
        <div className={`kyp-block ${complete ? deal.monthlyCashFlow >= 0 ? "grn" : "red" : "slate"}`}><div className="bv">{flows ? usd(deal.monthlyCashFlow) : "—"}</div><div className="bl">Monthly cash flow</div><div className="bd">{flows && without ? without : "rent kept less every payment"}</div></div>
        <div className="kyp-block ind-deep"><div className="bv">{deal.cashOnCash == null ? "—" : pct(deal.cashOnCash)}</div><div className="bl">Cash-on-cash return</div><div className="bd">a year's cash flow on {price ? usd(deal.cashNeeded) : "the cash"} put in</div></div>
        <div className="kyp-block ind"><div className="bv">{deal.capRate == null ? "—" : pct(deal.capRate)}</div><div className="bl">Return before the loan</div><div className="bd">cap rate on {price ? usd(price) : "the price"}</div></div>
      </>}
    </div>
    </>}

    <div className="kyp-homegrid">
      <div className="kyp-homeside"><div className="kyp-dials">
          <Control label="Price" prefix="$" value={price} onChange={(value) => edit({ price: value })} slider={{ min: 0, max: priceTop, step: 5000 }}
            tag={tag(edits.price !== undefined, props.savedPrice ? "Saved" : props.listingPrice ? "Listing" : null)}
            note={<Picks picks={[
              ...(props.listingPrice ? [{ label: `Asking ${usd(props.listingPrice)}`, on: price === props.listingPrice, pick: () => edit({ price: props.listingPrice }) }] : []),
              ...(props.lastSale ? [{ label: `Last sold ${usd(props.lastSale.price)}, ${props.lastSale.date.slice(0, 4)}`, on: price === props.lastSale.price, pick: () => edit({ price: props.lastSale!.price }) }] : []),
            ]} />} />
        <div className="kyp-dial"><div className="top"><span className="nm">Loan type</span></div>
          <Choice label="Loan type" value={loan} options={[["conventional", "Conventional"], ["fha", "FHA"], ["cash", "Cash"]]} onPick={(value) => edit({ loan: value })} /></div>
        {loan !== "cash" && <>
        <div className="kyp-dial"><div className="top"><span className="nm">How long the rate stays the same</span></div>
          <div className="kyp-calc-terms" role="group" aria-label="How long the rate stays the same">{TERMS.filter((key) => loan !== "fha" || key === "30" || key === "15").map((key) => {
            const on = key === term, known = on && edits.rate?.[loan] != null ? edits.rate[loan]! : averageFor(key)?.rate ?? null;
            return <button key={key} type="button" className={on ? "on" : ""} aria-pressed={on} onClick={() => {
              // A quote belongs to one kind of loan, so another kind starts from its own average.
              const { [loan]: _quote, ...rates } = edits.rate ?? {};
              edit({ years: key === "15" ? 15 : 30, arm: ARM_YEARS.find((n) => String(n) === key), rate: rates });
            }}><b>{TERM_NAMES[key]}</b><span>{known != null ? `${known.toFixed(2)}%` : "Your quote"}</span><s>{known == null ? "no average" : price ? `${usd(calculatePMT(deal.loanAmount, known, key === "15" ? 15 : 30))}/mo` : "average"}</s></button>; })}</div>
          {armLater && <div className="kyp-calc-after" data-testid="arm-after"><b>After year {arm}, the rate can change.</b> The loan payment is {usd(deal.principalInterest)} until then. The first change could take it as high as {usd(armLater.first)}{armLater.most > armLater.first ? `, and later ones to about ${usd(armLater.most)}` : ""} a month. It could also go down. These are Fannie Mae's standard limits; check your lender's.</div>}
        </div>
            <Control label="Interest rate" suffix="%" value={rate} onChange={(value) => edit({ rate: { ...edits.rate, [loan]: value ?? undefined } })} slider={{ min: 2, max: 12, step: 0.01 }}
              tag={tag(edits.rate?.[loan] != null, average ? "U.S. average" : stand ? "Enter your quote" : null)}
              note={<>{average ? <>{TERM_NAMES[term]}{arm ? " (adjustable-rate mortgage)" : ""}{loan === "fha" ? " FHA" : ""} average{average.date ? `, ${day(average.date)}` : ""}{loan === "fha" ? "." : ", for people with good credit moving in."}</>
                  : stand ? edits.rate?.[loan] != null ? "No average is published for this loan." : "No average is published for this loan, so this is the 30-year fixed rate. Enter your quote." : "Today's average could not be loaded. Enter your rate."}
                {arm === 5 && loans?.bankArm5 && <> The largest banks average <Picks picks={[{ label: `${loans.bankArm5.rate.toFixed(2)}%`, on: rate === loans.bankArm5.rate, pick: () => edit({ rate: { ...edits.rate, [loan]: loans.bankArm5!.rate } }) }]} /> ({day(loans.bankArm5.date)}).</>}
                {" "}{paidHere ?? (use === "rent" ? "Rental loans usually cost more." : "")}</>} />
            <Control label="Down payment" suffix="%" value={downPct} onChange={(value) => edit({ down: { ...edits.down, [loan]: Math.min(100, value ?? 0) } })}
              slider={{ min: least, max: 100, step: 0.5 }} tag={tag(edits.down?.[loan] != null, null)}
              note={<>{price ? `${usd(deal.down)} down. ` : ""}<Picks picks={(loan === "fha" ? [3.5, 5, 10, 20] : use === "rent" ? [15, 20, 25, 30].filter((n) => n >= least) : [3, 5, 10, 20].filter((n) => n >= least))
                .map((n) => ({ label: `${n}%`, on: downPct === n, pick: () => edit({ down: { ...edits.down, [loan]: n } }) }))} /></>} />
        </>}
        {props.onOtherLoans && <div className="nt">Buying a business too? <button type="button" className="kyp-linkbtn" onClick={props.onOtherLoans}>Open the business loan calculator</button></div>}
      </div></div>

      <div className="kyp-ledger kyp-calc-ledger" data-testid="home-deal-breakdown">
        <div className="lh">Each month<span>tap a line to change it</span></div>
        {earns && line("rent", use === "live" ? "Rent from the other units" : "Rent", usd(deal.rent), <>
          {rows.map((home, index) => {
            const own = use === "live" && index === ownHome;
            if (own && count === 1) return null;
            const mine = !!edits.rents && index in edits.rents;
            return <div key={index} className="kyp-dial home" data-testid={`home-rent-${index}`}>
              <div className="top"><span className="nm">{home.name}{own ? <ValuationTag kind="assume">You live here</ValuationTag> : tag(mine, home.start ? { roll: "Rent roll", past: "Past listing", nearby: "Nearby", hud: "HUD" }[home.start.kind] : null, home.start?.kind === "roll" || home.start?.kind === "past" ? "rec" : "est")}</span>
                {own ? null : <NumberBox label={`${home.name} monthly rent`} prefix="$" value={rentOf(index)} placeholder="Rent" onChange={(value) => edit({ rents: { ...edits.rents, [index]: value } })} />}</div>
              {!own && <div className="nt">
                <label className="beds">Bedrooms <select aria-label={`${home.name} bedrooms`} className="kyp-input" value={home.beds ?? ""} onChange={(event) => {
                  const { [index]: _old, ...rents } = edits.rents ?? {};
                  // A new size asks for a new rent, so a rent typed for the old size is dropped.
                  edit({ beds: { ...edits.beds, [index]: Number(event.currentTarget.value) }, rents });
                }}>{home.beds == null && <option value="">Choose</option>}{[0, 1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n === 0 ? "Studio" : n}</option>)}</select></label>
                {home.suggestions.length > 0 ? <ul className="kyp-rents">{home.suggestions.map((s) => <li key={`${s.kind}-${s.text}`}>
                  <button type="button" className={`kyp-pick ${rentOf(index) === s.monthly ? "on" : ""}`} aria-pressed={rentOf(index) === s.monthly} onClick={() => edit({ rents: { ...edits.rents, [index]: s.monthly } })}>{usd(s.monthly)}</button> {s.text}</li>)}</ul>
                  : home.beds == null ? "Choose the bedrooms to see rents nearby." : "No past or nearby rents found for this size."}
              </div>}
              {!own && use === "live" && <button type="button" className="kyp-linkbtn" onClick={() => edit({ ownHome: index })}>I'll live in this one</button>}
            </div>;
          })}
          </>, rentFrom)}
        {earns && line("keep", managed ? "Set aside, manager & utilities" : deal.utilities > 0 ? "Set aside & utilities" : "Set aside for empty months & upkeep", usd(-(deal.allowance + deal.management + deal.utilities)), <>
            <Control label="Set aside for empty months & upkeep" suffix="%" value={allowance} onChange={(value) => edit({ allowance: Math.min(100, value ?? 0) })} slider={{ min: 0, max: 50, step: 1 }}
              tag={tag(edits.allowance !== undefined, "Lender rule")} note="Lenders count 75% of the rent. The other 25% stands for empty months and repairs." />
            <div className="kyp-dial"><div className="top"><span className="nm">Who manages it</span></div>
              <Choice label="Who manages it" value={managed ? "hired" : "self"} options={[["self", "You"], ["hired", "Hired Manager"]]} onPick={(value) => edit({ managed: value === "hired" })} /></div>
            {managed && <Control label="Manager's fee" suffix="%" value={inputs.managementPct} onChange={(value) => edit({ management: Math.min(100, value ?? 0) })} slider={{ min: 0, max: 15, step: 0.5 }}
              tag={tag(edits.management !== undefined, "Placeholder", "est")} note="Share of the rent kept after the set-aside. Use your manager's quote." />}
            <Control label="Utilities you pay, per year" prefix="$" value={edits.utilities ?? null} placeholder="None" onChange={(value) => edit({ utilities: value })}
              note="Left out until you enter it." />
        </>, `${allowance}% of the rent${edits.allowance === undefined ? ", the lender rule" : ""}`)}
        {loan !== "cash" && <div className="kyp-calc-line"><div className="kyp-calc-row"><span className="l">Loan payment{price && rate != null && <s>{usd(deal.loanAmount)} at {rate.toFixed(2)}%, {TERM_NAMES[term]}{deal.upfrontPremium > 0 ? `, with FHA's ${usd(deal.upfrontPremium)} premium` : ""}</s>}</span><span className="v">{price ? usd(-deal.principalInterest) : "—"}</span><span className="ed" /></div></div>}
        {deal.mortgageInsurance > 0 && <div className="kyp-calc-line"><div className="kyp-calc-row"><span className="l">Mortgage insurance<s>{loan === "fha" ? "FHA's set rate" : "about $50 for each $100,000, under 20% down"}</s></span><span className="v">{usd(-deal.mortgageInsurance)}</span><span className="ed" /></div></div>}
        {line("taxes", "Property taxes", taxes == null ? "Unknown" : usd(-deal.taxes), <>
          <Control label="Property taxes, per year" prefix="$" value={taxes} placeholder="Unknown" onChange={(value) => edit({ taxes: value })}
            tag={tag(edits.taxes !== undefined, atPrice ? "At your price" : tax.amount ? "County bill" : null, atPrice ? "est" : undefined)}
            note={!props.taxBill?.amount ? "No full tax bill was found." : <>{props.taxBill.year ? `${props.taxBill.year} bill` : "Last full bill"}: {usd(props.taxBill.amount)}.
              {tax.removed.length > 0 && <> We added back {usd(tax.addedBack)}: the {tax.removed.join(" and ").toLowerCase()} exemption{tax.removed.length > 1 ? "s belong" : " belongs"} to the current owner.</>}
              {tax.unknown.length > 0 && <> The current owner also has: {tax.unknown.join(", ").toLowerCase()} (amount not published), so your bill may be higher.</>}
              {taxLater && tax.amount != null && <span data-testid="tax-at-price"> <Picks picks={[
                { label: `${usd(tax.amount)} at first`, on: taxes === tax.amount, pick: () => edit({ taxes: tax.amount }) },
                { label: `${usd(taxLater.amount)} at your price`, on: taxes === taxLater.amount, pick: () => edit({ taxes: taxLater.amount }) },
              ]} />{" "}If the County values the home at {usd(taxLater.price)}, a year's tax would be about {usd(taxLater.amount)}{taxLater.homeowner > 0 && <>, with your own homeowner exemption of about {usd(taxLater.homeowner)}</>}.
                {props.reassessed && <> A sale alone doesn't change the County's value. Chicago is next reassessed in {props.reassessed}, and that value first reaches the bill finished in {props.reassessed + 1}.</>}
                {" "}Estimate: ((price × 10% × the State's {taxLater.year} factor of {STATE_FACTOR[taxLater.year]}){taxLater.homeowner > 0 && " − $10,000 exemption"}) × this property's {taxLater.year} tax rate of {(taxLater.rate * 100).toFixed(2)}%.</span>}</>} />
          </>, edits.taxes !== undefined ? "your number" : taxes == null ? "no full bill found" : atPrice ? `estimate, if the County values it at ${usd(taxLater!.price)}` : `${props.taxBill?.year ?? "last"} county bill${tax.removed.length ? ", without the owner's exemptions" : ""}`)}
        {line("insurance", "Home insurance", insurance == null ? "Unknown" : usd(-deal.insurance), <>
          <Control label="Home insurance, per year" prefix="$" value={insurance} placeholder="Unknown" onChange={(value) => edit({ insurance: value })} tag={tag(edits.insurance !== undefined, typical ? isCondo ? "Census" : "ZIP average" : null, "est")}
            note={<>{typical && <><Picks picks={[{ label: `${usd(typical.now)}${isCondo ? "" : " average"}`, on: insurance === typical.now, pick: () => edit({ insurance: undefined }) }]} />{" "}
              {isCondo ? `Half of Chicago condo owners paid less than ${usd(typical.recorded)} in ${typical.year}, by their own answers to the Census.`
                : `Insurers' records put the average policy in ${props.typicalInsurance!.zip} at ${usd(typical.recorded)} in ${typical.year}, for owners living there.`}
              {typical.now !== typical.recorded && ` Raised ${Math.round((typical.now / typical.recorded - 1) * 100)}% for price increases since then.`} </>}
              {use === "rent" && "A landlord's policy usually costs more. "}
              {isCondo ? "The association insures the building; this covers the inside. Ask for a quote." : "An older or larger building, or past claims, can cost far more. Ask for a quote."}</>} />
          </>, guessed ? <b>Estimate: {isCondo ? "typical for Chicago condos" : `the average in ${props.typicalInsurance!.zip}`}, not a quote for this property.</b> : insurance == null ? "not counted yet. Get a quote." : "your number", guessed || insurance == null ? "guess" : "")}
        {showDues && line("hoa", "HOA or condo dues", hoa == null ? "Unknown" : usd(-deal.hoa), <>
          <Control label="HOA or condo dues, per month" prefix="$" value={hoa} placeholder="Unknown" onChange={(value) => edit({ hoa: value })} tag={tag(edits.hoa !== undefined, props.listingMonthlyHoa != null ? "Listing" : null)}
            note={hoa == null ? "No listing states the dues. Ask the seller or the association." : undefined} />
          </>, edits.hoa !== undefined ? "your number" : props.listingMonthlyHoa != null ? "from the listing" : hoa == null ? "not counted yet" : "none entered")}
        {!showDues && count === 1 && <button type="button" className="kyp-calc-add" onClick={() => setOpen("hoa")}>Townhouse or HOA? Add the dues</button>}
        <LedgerRow label="Full payment" detail={price && without ? without : undefined} variant={earns ? "sub" : "total"} value={price ? usd(earns ? -deal.payment : deal.payment) : "—"} />
        {earns && <LedgerRow label={use === "live" ? "Your cost after rent" : "Cash flow"} variant="total" value={!price || (use === "rent" && !flows) ? "—" : usd(use === "live" ? afterRent : deal.monthlyCashFlow)} />}
      </div>

      <div className="kyp-ledger kyp-calc-ledger kyp-calc-cash">
        <div className="lh">Cash to buy</div>
        <LedgerRow label={loan === "cash" ? "Price" : "Down payment"} value={price ? usd(deal.down) : "—"} />
        <LedgerRow label="City transfer tax, buyer's share" detail="$3.75 for each $500 of the price" value={usd(deal.transferTax)} />
        {line("repairs", "Repairs & improvements", usd(edits.improvements ?? 0), <>
          <Control label="Repairs & improvements" prefix="$" value={edits.improvements ?? 0} onChange={(value) => edit({ improvements: value ?? 0 })} slider={{ min: 0, max: 300_000, step: 5000 }}
            note="Paid in cash on top of the down payment." />
          </>)}
        <LedgerRow label="Cash needed" detail="before lender, title and moving costs" variant="total" value={price ? usd(deal.cashNeeded) : "—"} />
        {use === "rent" && count > 1 && <><LedgerRow label="Cash-on-cash return" detail="a year's cash flow on the cash put in" value={deal.cashOnCash == null ? "—" : pct(deal.cashOnCash)} />
          <LedgerRow label="Return before the loan" detail="cap rate on the price" value={deal.capRate == null ? "—" : pct(deal.capRate)} /></>}
      </div>
    </div>
    {saved && <div className="kyp-homesaved" role="status">{saved === "saving" ? "Saving…" : saved === "saved" ? "Saved with this report." : "Not saved. Your numbers stay until you close the page."}</div>}

    {checks.length > 0 && <>
      {step(2, "Loan Check", loan === "fha" ? "FHA rules" : "conventional rules")}
      <div className="kyp-ledger" data-testid="home-loan-check">{checks.map((check) =>
        <div className="kyp-lrow" key={check.rule}><div className="l">{check.rule}<s>{check.detail}</s></div><span /><span className={`kyp-pill ${check.state}`}>{check.word}</span></div>)}</div>
    </>}
    <div className="kyp-src">
      Sources: Cook County tax bill and exemptions; <a href="https://fred.stlouisfed.org/series/MORTGAGE30US" target="_blank" rel="noopener noreferrer">Freddie Mac</a> and <a href="https://fred.stlouisfed.org/series/OBMMIFHA30YF" target="_blank" rel="noopener noreferrer">Optimal Blue</a> average rates, through the St. Louis Fed; <a href="https://www.freddiemac.com/research/indices/adjustable-rate-mortgage" target="_blank" rel="noopener noreferrer">adjustable rates</a>, Freddie Mac; <a href="https://fred.stlouisfed.org/series/BRMARM01" target="_blank" rel="noopener noreferrer">largest banks' five-year rate</a>, Bankrate; <a href="https://ffiec.cfpb.gov/data-browser/" target="_blank" rel="noopener noreferrer">rates paid in Cook County</a>, federal mortgage records; {isCondo ? <><a href="https://www.census.gov/programs-surveys/acs/microdata.html" target="_blank" rel="noopener noreferrer">condo insurance</a>, Census survey</> : <><a href="https://home.treasury.gov/news/press-releases/jy2791" target="_blank" rel="noopener noreferrer">home insurance by ZIP</a>, U.S. Treasury</>}, raised by the <a href="https://fred.stlouisfed.org/series/PCU9241269241262" target="_blank" rel="noopener noreferrer">federal insurance price index</a>; <a href="https://selling-guide.fanniemae.com/sel/b3-6-04/qualifying-payment-requirements" target="_blank" rel="noopener noreferrer">adjustable-rate limits</a>, Fannie Mae; <a href="https://apps.hud.gov/pub/chums/file_layouts.html" target="_blank" rel="noopener noreferrer">HUD's county loan limits</a>; <a href="https://www.hud.gov/sites/default/files/Housing/documents/40001-hsgh-Update-18.pdf" target="_blank" rel="noopener noreferrer">FHA handbook</a> and <a href="https://www.hud.gov/sites/default/files/OCHCO/documents/2023-05hsgml.pdf" target="_blank" rel="noopener noreferrer">insurance premiums</a>; <a href="https://sf.freddiemac.com/general/maximum-ltv-tltv-htltv-ratio-requirements-for-conforming-and-super-conforming-mortgages" target="_blank" rel="noopener noreferrer">conventional down payments</a> and <a href="https://myhome.freddiemac.com/buying/breaking-down-pmi" target="_blank" rel="noopener noreferrer">mortgage insurance</a>, Freddie Mac; <a href="https://selling-guide.fanniemae.com/sel/b3-3.8-02/rental-income-subject-property" target="_blank" rel="noopener noreferrer">how lenders count rent</a>, Fannie Mae{earns ? "; rents from the listing, RentCast and HUD" : ""}. An estimate at the numbers shown, not a loan offer or advice.
    </div>
  </div>;
}

function Picks({ picks }: { picks: Array<{ label: string; on: boolean; pick: () => void }> }) {
  return <>{picks.map((item) => <button key={item.label} type="button" className={`kyp-pick ${item.on ? "on" : ""}`} aria-pressed={item.on} onClick={item.pick}>{item.label}</button>)}</>;
}
