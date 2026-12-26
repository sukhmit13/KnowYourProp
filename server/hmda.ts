import fs from "fs";
import path from "path";
import type { LenderRankings, LenderTotals } from "../shared/hmda";
import { eachLine, fetchAgain } from "./bigDownloads";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";

/**
 * Every home-loan record lenders reported for Cook County (Home Mortgage Disclosure Act), added up by
 * census tract, community area and lender. One file per year; the newest three years are shown.
 */
const API = "https://ffiec.cfpb.gov/v2/data-browser-api/view";
const COUNTY = "17031";
const fileOf = (year: number) => `hmda_${year}.json`;

const ACTIONS: Record<string, string> = {
  "1": "Originated", "2": "Approved Not Accepted", "3": "Denied", "4": "Withdrawn", "5": "Incomplete", "6": "Purchased",
  "7": "Preapproval Denied", "8": "Preapproval Approved Not Accepted",
};
const LOAN_TYPES: Record<string, string> = { "1": "Conventional", "2": "FHA", "3": "VA", "4": "USDA" };
const OCCUPANCY: Record<string, string> = { "1": "Principal Residence", "2": "Second Residence", "3": "Investment Property" };
const DENIALS: Record<string, string> = {
  "1": "Debt-to-income ratio", "2": "Employment history", "3": "Credit history", "4": "Collateral", "5": "Insufficient cash",
  "6": "Unverifiable information", "7": "Credit application incomplete", "8": "Mortgage insurance denied", "9": "Other",
};
const VALUES: [string, number][] = [["<$100k", 1e5], ["$100k-$200k", 2e5], ["$200k-$300k", 3e5], ["$300k-$500k", 5e5], ["$500k-$750k", 7.5e5], ["$750k-$1M", 1e6], [">$1M", Infinity]];
const INCOMES: [string, number][] = [["<$50k", 50], ["$50k-$75k", 75], ["$75k-$100k", 100], ["$100k-$150k", 150], ["$150k-$200k", 200], [">$200k", Infinity]];
const DTIS: [string, number][] = [["<20%", 20], ["20%-36%", 36], ["36%-43%", 43], ["43%-50%", 50], [">50%", Infinity]];
const band = (bands: [string, number][], value: number) => bands.find(([, under]) => value < under)![0];

type Counts = Record<string, number>;
const FIELDS = ["byAction", "byProductType", "byOccupancy", "byLoanType", "byEthnicity", "byDwellingCategory", "byRace", "byAge", "bySex", "byDenialReason", "byDti"] as const;
type Field = typeof FIELDS[number];
const LABELS: Partial<Record<Field, Record<string, string>>> = { byAction: ACTIONS, byLoanType: LOAN_TYPES, byOccupancy: OCCUPANCY, byDenialReason: DENIALS };

interface Tally { total: number; counts: Record<Field, Counts>; incomes: number[]; values: number[] }
interface Lender { applications: number; closed: number; fha: number; subordinate: number; rateSum: number; rated: number }
interface Area extends Tally { originated: Tally; denied: Tally; lenders: Record<string, { count: number; closed: number; denied: number; rates: number[] }>; rates: number[] }
const tally = (): Tally => ({ total: 0, counts: Object.fromEntries(FIELDS.map((f) => [f, {}])) as Record<Field, Counts>, incomes: [], values: [] });
const area = (): Area => ({ ...tally(), originated: tally(), denied: tally(), lenders: {}, rates: [] });

interface Loan { tract: string; lei: string | null; action: string; lien: string; loanType: string; rate: number | null; income: number | null; value: number | null; facts: Partial<Record<Field, string>> }

const known = (v: string | undefined) => (v && v !== "NA" && v !== "Exempt" ? v : undefined);
const positive = (v: string | undefined) => { const n = Number(known(v) ?? NaN); return n > 0 ? n : null; };
/** Reported as a whole percent, or as a range such as "30%-<36%". */
export function dtiBand(raw: string | undefined): string | undefined {
  if (!known(raw)) return undefined;
  if (raw === "<20%") return "<20%";
  const low = parseFloat(raw!.replace(/^>/, ""));
  return Number.isFinite(low) ? band(DTIS, low) : undefined;
}

export function loanReader(head: string): (line: string) => Loan {
  const names = head.split(",");
  const at = (name: string) => { const i = names.indexOf(name); if (i < 0) throw new Error(`The mortgage file has no ${name} column`); return i; };
  const col = Object.fromEntries(["census_tract", "lei", "action_taken", "lien_status", "loan_type", "interest_rate", "income", "property_value", "derived_loan_product_type",
    "occupancy_type", "derived_ethnicity", "derived_dwelling_category", "derived_race", "applicant_age", "derived_sex", "denial_reason-1", "debt_to_income_ratio"].map((n) => [n, at(n)]));
  return (line) => {
    const cells = line.split(",");
    if (cells.length !== names.length) throw new Error("Unreadable mortgage record");
    const get = (name: string) => cells[col[name]].trim();
    const age = known(get("applicant_age")), denial = known(get("denial_reason-1")), income = positive(get("income"));
    return {
      tract: get("census_tract"), lei: known(get("lei")) ?? null, action: get("action_taken"), lien: get("lien_status"), loanType: get("loan_type"),
      rate: positive(get("interest_rate")), income: income != null && income < 10_000 ? income : null, value: positive(get("property_value")),
      facts: {
        byAction: known(get("action_taken")), byProductType: known(get("derived_loan_product_type")), byOccupancy: known(get("occupancy_type")),
        byLoanType: known(get("loan_type")), byEthnicity: known(get("derived_ethnicity")), byDwellingCategory: known(get("derived_dwelling_category")),
        byRace: known(get("derived_race")), byAge: age === "8888" || age === "9999" ? undefined : age, bySex: get("derived_sex") === "Sex Not Available" ? undefined : known(get("derived_sex")),
        byDenialReason: denial && DENIALS[denial] ? denial : undefined, byDti: dtiBand(get("debt_to_income_ratio")),
      },
    };
  };
}

const add = (counts: Counts, key: string) => { counts[key] = (counts[key] ?? 0) + 1; };
function count(to: Tally, loan: Loan) {
  to.total++;
  for (const field of FIELDS) if (loan.facts[field]) add(to.counts[field], loan.facts[field]!);
  if (loan.income != null) to.incomes.push(loan.income);
  if (loan.value != null) to.values.push(loan.value);
}
/** Rates are averaged over loans that closed on a first mortgage, never offers turned down or loans bought later. */
const closedFirst = (loan: Loan) => loan.action === "1" && loan.lien === "1" && loan.rate != null;
function countIn(to: Area, loan: Loan) {
  count(to, loan);
  if (loan.action === "1") count(to.originated, loan);
  if (loan.action === "3") count(to.denied, loan);
  if (closedFirst(loan)) to.rates.push(loan.rate!);
  if (!loan.lei) return;
  const lender = to.lenders[loan.lei] ??= { count: 0, closed: 0, denied: 0, rates: [] };
  lender.count++;
  if (loan.action === "1") lender.closed++;
  if (loan.action === "3") lender.denied++;
  if (closedFirst(loan)) lender.rates.push(loan.rate!);
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
const mean = (values: number[]) => (values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 1000) / 1000 : null);
const middle = (values: number[]) => (values.length ? [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] : null);
const bands = (list: [string, number][], values: number[], whole: number) => list
  .map(([key]) => ({ key, label: key, count: values.filter((v) => band(list, v) === key).length }))
  .filter((b) => b.count).map((b) => ({ ...b, pct: pct(b.count, whole) }));

function summary(t: Tally) {
  const lists = Object.fromEntries(FIELDS.map((field) => [field, Object.entries(t.counts[field]).sort((a, b) => b[1] - a[1])
    .map(([key, n]) => ({ key, label: LABELS[field]?.[key] ?? key, count: n, pct: pct(n, t.total) }))]));
  return {
    total: t.total, ...lists, byIncomeBin: bands(INCOMES, t.incomes, t.total), medianIncome: middle(t.incomes),
    byPropertyValueBin: bands(VALUES, t.values, t.values.length), medianPropertyValue: middle(t.values),
  };
}
const areaSummary = (a: Area, names: Record<string, string>) => ({
  ...summary(a), avgFirstLienRate: mean(a.rates), firstLienRateCount: a.rates.length,
  originated: a.originated.total ? summary(a.originated) : null, denied: a.denied.total ? summary(a.denied) : null,
  byLender: Object.entries(a.lenders).sort((x, y) => y[1].count - x[1].count).map(([lei, l]) => ({
    lei, name: names[lei] ?? lei, count: l.count, pct: pct(l.count, a.total), avgFirstLienRate: mean(l.rates), closedCount: l.closed, deniedCount: l.denied,
  })),
});
export type HmdaArea = ReturnType<typeof areaSummary> & Record<string, any>;
export interface HmdaYearFile extends ListFile {
  year: number; byTract: Record<string, HmdaArea>; byCommunity: Record<string, HmdaArea>; lenders: Record<string, Lender & { name: string }>;
}

/** Adds up one year. Feed it every line of the file, then ask for the result. */
export function yearCounter(year: number, communityOf: Record<string, string>) {
  let read: ReturnType<typeof loanReader> | null = null, rows = 0;
  const tracts: Record<string, Area> = {}, communities: Record<string, Area> = {}, lenders: Record<string, Lender> = {};
  return {
    line(line: string) {
      if (!read) { read = loanReader(line.replace(/^\uFEFF/, "")); return; }
      const loan = read(line);
      rows++;
      if (loan.tract.startsWith(COUNTY)) {
        countIn(tracts[loan.tract] ??= area(), loan);
        const community = communityOf[loan.tract]?.toUpperCase();
        if (community) countIn(communities[community] ??= area(), loan);
      }
      if (!loan.lei) return;
      const lender = lenders[loan.lei] ??= { applications: 0, closed: 0, fha: 0, subordinate: 0, rateSum: 0, rated: 0 };
      if (loan.action !== "6") lender.applications++;
      if (loan.action !== "1") return;
      lender.closed++;
      if (loan.loanType === "2") lender.fha++;
      if (loan.lien === "2") lender.subordinate++;
      if (closedFirst(loan)) { lender.rateSum += loan.rate!; lender.rated++; }
    },
    rows: () => rows,
    result: (names: Record<string, string>, generatedAt: string): HmdaYearFile => ({
      generatedAt, year,
      byTract: Object.fromEntries(Object.entries(tracts).map(([id, a]) => [id, areaSummary(a, names)])) as Record<string, HmdaArea>,
      byCommunity: Object.fromEntries(Object.entries(communities).map(([id, a]) => [id, areaSummary(a, names)])) as Record<string, HmdaArea>,
      lenders: Object.fromEntries(Object.entries(lenders).map(([lei, l]) => [lei, { ...l, name: names[lei] ?? lei }])),
    }),
  };
}

async function build(year: number): Promise<Record<string, HmdaYearFile>> {
  const filers = await fetchAgain(`${API}/filers?counties=${COUNTY}&years=${year}`);
  if (!filers.ok) throw new Error(`${year} mortgage records are not published (HTTP ${filers.status})`);
  const list: { lei: string; name: string; count: number }[] = (await filers.json()).institutions ?? [];
  const expected = list.reduce((sum, f) => sum + Number(f.count || 0), 0);
  if (expected < 50_000) throw new Error(`Only ${expected} mortgage records are published for ${year}`);
  const counter = yearCounter(year, tractCommunities());
  await eachLine(`${API}/csv?years=${year}&counties=${COUNTY}&actions_taken=1,2,3,4,5,6,7,8`, counter.line);
  if (counter.rows() !== expected) throw new Error(`Received ${counter.rows()} of ${expected} mortgage records for ${year}`);
  return { [fileOf(year)]: counter.result(Object.fromEntries(list.map((f) => [f.lei, f.name])), new Date().toISOString()) };
}

/** A year's records come out the following March, and lenders' corrections are added for a while after. */
export function hmdaLists(now = new Date()): KeptList[] {
  const newest = now.getUTCMonth() >= 2 ? now.getUTCFullYear() - 1 : now.getUTCFullYear() - 2;
  return [newest, newest - 1, newest - 2].map((year) => ({ key: `hmda-${year}-v1`, files: [fileOf(year)], days: 30, build: () => build(year) }));
}

let map: Record<string, string> | null = null;
export const tractCommunities = (): Record<string, string> => map ??= JSON.parse(fs.readFileSync(path.join(DATA_DIR, "hmda_tract_community_map.json"), "utf8"));

/** Newest first. An older year stays until the newest one has arrived. */
export const hmdaYears = (): number[] => fs.readdirSync(DATA_DIR).map((f) => Number(f.match(/^hmda_(\d{4})\.json$/)?.[1])).filter(Boolean).sort((a, b) => b - a).slice(0, 3);
const kept = new Map<number, HmdaYearFile>(), watched = new Set<number>();
export function hmdaYear(year: number): HmdaYearFile | null {
  if (!kept.has(year)) {
    try { kept.set(year, JSON.parse(fs.readFileSync(path.join(DATA_DIR, fileOf(year)), "utf8"))); }
    catch (err: any) { console.error(`[hmda] ${year}:`, err?.message); return null; }
    if (!watched.has(year)) { watched.add(year); onListChange(fileOf(year), () => { kept.delete(year); }); }
  }
  return kept.get(year)!;
}

/** The average closed first-mortgage rate for each year, and for all years together. */
export function hmdaRates(find: (file: HmdaYearFile) => HmdaArea | undefined) {
  const years = hmdaYears().flatMap((year) => {
    const found = hmdaYear(year), a = found && find(found);
    return a?.avgFirstLienRate != null ? [{ year, avgFirstLienRate: a.avgFirstLienRate, firstLienRateCount: a.firstLienRateCount }] : [];
  });
  if (!years.length) return null;
  const n = years.reduce((sum, y) => sum + y.firstLienRateCount, 0);
  return {
    avgFirstLienRate: Math.round((years.reduce((sum, y) => sum + y.avgFirstLienRate * y.firstLienRateCount, 0) / n) * 1000) / 1000, firstLienRateCount: n,
    ...Object.fromEntries(years.map(({ year, ...rate }) => [`y${year}`, rate])),
  } as { avgFirstLienRate: number; firstLienRateCount: number } & Record<string, any>;
}

const MIN_RATED = { year: 50, combined: 100 };
export function rankLenders(files: Pick<HmdaYearFile, "year" | "lenders">[]): LenderRankings {
  const totals = (from: typeof files): LenderTotals[] => {
    const sums = new Map<string, Lender & { name: string }>();
    for (const { lenders } of from) for (const [lei, l] of Object.entries(lenders)) {
      const sum = sums.get(lei);
      if (!sum) sums.set(lei, { ...l });
      else for (const key of ["applications", "closed", "fha", "subordinate", "rateSum", "rated"] as const) sum[key] += l[key];
    }
    return Array.from(sums, ([lei, l]) => ({
      rank: 0, lei, name: l.name, applications: l.applications, closed: l.closed, closedPct: Math.round(pct(l.closed, l.applications)),
      fhaClosed: l.fha, fhaPct: Math.round(pct(l.fha, l.closed)), subordinateClosed: l.subordinate, subordinatePct: Math.round(pct(l.subordinate, l.closed)),
      avgFirstLienRate: l.rated ? Math.round((l.rateSum / l.rated) * 1000) / 1000 : null, firstLienRateCount: l.rated,
    }));
  };
  const top = (list: LenderTotals[], by: (l: LenderTotals) => number, keep: number) => [...list].filter((l) => by(l) > 0).sort((a, b) => by(b) - by(a)).slice(0, keep).map((l, i) => ({ ...l, rank: i + 1 }));
  const cheapest = (list: LenderTotals[], least: number) => list.filter((l) => l.firstLienRateCount >= least)
    .sort((a, b) => a.avgFirstLienRate! - b.avgFirstLienRate!).slice(0, 25).map((l, i) => ({ ...l, rank: i + 1 }));
  const newestFirst = [...files].sort((a, b) => b.year - a.year), all = totals(newestFirst);
  return {
    years: newestFirst.map((f) => f.year), minRated: MIN_RATED,
    byClosed: top(all, (l) => l.closed, 100), byFhaClosed: top(all, (l) => l.fhaClosed, 25), bySubordinate: top(all, (l) => l.subordinateClosed, 25),
    byLowestRate: { combined: cheapest(all, MIN_RATED.combined), ...Object.fromEntries(newestFirst.map((f) => [f.year, cheapest(totals([f]), MIN_RATED.year)])) },
  };
}
export const lenderRankings = () => rankLenders(hmdaYears().map(hmdaYear).filter((f): f is HmdaYearFile => !!f));
