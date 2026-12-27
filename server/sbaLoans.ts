import fs from 'fs';
import path from 'path';
import { createInterface } from 'readline';
import { Readable } from 'stream';
import { DATA_DIR, keepCurrent, onListChange, type KeptList, type ListFile } from './keptLists';
import { purchasesFor } from './sbaPurchases';
import { remember } from './sharedCache';
import { likelyRealEstate, sbaUse, type BusinessTypeRow, type LenderGroup, type LenderRow, type LendingNeed, type LoanPurchase } from '../shared/sbaUses';

/**
 * SBA-backed business loans approved since fiscal 2020 to borrowers in Chicago ZIPs, from the SBA's public loan files.
 *
 * The two files hold every loan in the country (about 250 MB) and come out quarterly, so the Chicago part
 * is kept as one list. The files list approvals: a loan the SBA marks canceled or never funded is still in
 * them, and is left out of every count, total and ranking here.
 */
const PAGE = 'https://data.sba.gov/dataset/7a-504-foia';
const FILE = 'sba_chicago.json';
const FIRST_YEAR = 2020;
const LENDER_YEARS = 5;
/** Chicago ZIPs, with a few shared with suburbs next door. */
const CHICAGO_ZIP = /^(606|607|608)\d\d$|^60827$/;

type Program = '7a' | '504';
export interface SbaLoan {
  borrowerName: string; address: string; city: string; zip: string; amount: number;
  approvalDate: string | null; approvalYear: number; naicsDescription: string; jobsSupported: number; lender: string;
  /** Approved, and the SBA does not show the money as paid out yet. */
  pending: boolean;
  dropped: boolean;
  /** Set when the project the loan pays for is outside Cook County. */
  projectElsewhere: string | null;
  naics: string; months: number; age: string;
  /** Starting rate, on 7(a) loans only. */
  rate: number | null; variable: boolean;
  /** On a 504 loan, the bank that lends beside the nonprofit, and how much. */
  bank: string; bankAmount: number;
}
/** One loan for a Cook County project, without the borrower: all that the lender lists need. */
export type CookLoan = Pick<SbaLoan, 'lender' | 'amount' | 'approvalDate' | 'naics' | 'months' | 'age' | 'rate' | 'variable' | 'bank' | 'bankAmount'>;
type LenderCounts = Record<string, { count: number; total: number; minYear: number; maxYear: number }>;
interface SbaFile extends ListFile { source: { csv7a: string; csv504: string }; loans: Record<Program, SbaLoan[]>; cookLenders: Record<Program, LenderCounts>; cook: Record<Program, CookLoan[]> }

/** The SBA renames its files every quarter, so the current names are read from its page. */
export function sbaLinks(html: string): { csv7a: string; csv504: string } {
  const csv7a = html.match(/https:\/\/data\.sba\.gov\/[^"']*FOIA[_-]7a[_-]FY2020[_-]Present[^"']*\.csv/i)?.[0];
  const csv504 = html.match(/https:\/\/data\.sba\.gov\/[^"']*FOIA[_-]504[_-]FY2010[_-]Present[^"']*\.csv/i)?.[0];
  if (!csv7a || !csv504) throw new Error('the SBA page no longer lists both loan files');
  return { csv7a, csv504 };
}

export function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cell = '', quotedCell = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && quotedCell && line[i + 1] === '"') { cell += '"'; i++; }
    else if (ch === '"') quotedCell = !quotedCell;
    else if (ch === ',' && !quotedCell) { cells.push(cell.trim()); cell = ''; }
    else cell += ch;
  }
  cells.push(cell.trim());
  return cells;
}

// Columns are found by name: the SBA has moved them before, and reading by position silently read the wrong ones.
const COLUMNS = ['BorrName', 'BorrStreet', 'BorrCity', 'BorrZip', 'GrossApproval', 'ApprovalDate', 'ApprovalFY', 'NaicsDescription',
  'JobsSupported', 'LoanStatus', 'ProjectCounty', 'ProjectState', 'NaicsCode', 'TermInMonths', 'BusinessAge'] as const;
/** Columns only one of the two files has. */
const OWN = { '7a': ['InitialInterestRate', 'FixedorVariableInterestInd'], '504': ['ThirdPartyLender_Name', 'ThirdPartyDollars'] } as const;
type Column = (typeof COLUMNS)[number] | 'Lender' | (typeof OWN)[Program][number];
export function columnFinder(header: string[], program: Program): (cells: string[], name: Column) => string {
  const names = header.map((h) => h.replace(/^\uFEFF/, '').trim().toLowerCase());
  const at = new Map<string, number>();
  for (const name of [...COLUMNS, 'Lender' as const, ...OWN[program]]) {
    const wanted = name === 'Lender' ? (program === '7a' ? 'bankname' : 'cdc_name') : name.toLowerCase();
    const i = names.indexOf(wanted);
    if (i < 0) throw new Error(`the SBA ${program} file has no ${wanted} column`);
    at.set(name, i);
  }
  return (cells, name) => cells[at.get(name) ?? -1] ?? '';
}

/** "U.S. Bank, National Association" and "US Bank" are one lender. */
export function lenderName(raw: string): string {
  const name = raw.trim().replace(/(?:, *| +)(A Division of .*|National Association|N\.? ?A\.?|LLC|L\.L\.C\.?|Inc\.?)$/i, '').replace(/,$/, '').replace(/^US Bank$/i, 'U.S. Bank').replace(/^Newtek/i, 'Newtek');
  return name === name.toUpperCase() && / /.test(name) ? name.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\bOf\b/g, 'of').replace(/^Smbc\b/, 'SMBC') : name;
}

const DROPPED = /^(CANCLD|CANCELED|CANCELLED|NOT FUNDED)$/i;
export function readLoan(get: (name: Column) => string): SbaLoan {
  const day = new Date(get('ApprovalDate'));
  const status = get('LoanStatus');
  const county = get('ProjectCounty'), state = get('ProjectState');
  return {
    borrowerName: get('BorrName'), address: get('BorrStreet'), city: get('BorrCity'), zip: get('BorrZip').replace(/\D/g, '').slice(0, 5),
    amount: Number(get('GrossApproval')) || 0,
    approvalDate: Number.isNaN(day.getTime()) ? null : day.toISOString().slice(0, 10), approvalYear: Number(get('ApprovalFY')) || 0,
    naicsDescription: get('NaicsDescription'), jobsSupported: Math.round(Number(get('JobsSupported'))) || 0, lender: lenderName(get('Lender')),
    pending: /^COMMIT$/i.test(status), dropped: DROPPED.test(status),
    projectElsewhere: county && !(/^cook$/i.test(county) && state === 'IL') ? `${county.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())} County, ${state}` : null,
    naics: get('NaicsCode'), months: Math.round(Number(get('TermInMonths'))) || 0, age: get('BusinessAge'),
    rate: Number(get('InitialInterestRate')) || null, variable: /^V/i.test(get('FixedorVariableInterestInd')),
    bank: lenderName(get('ThirdPartyLender_Name')), bankAmount: Number(get('ThirdPartyDollars')) || 0,
  };
}

async function readFile(url: string, program: Program): Promise<{ loans: SbaLoan[]; lenders: LenderCounts; cook: CookLoan[] }> {
  const res = await fetch(url, { signal: AbortSignal.timeout(180_000), headers: { Accept: 'text/csv, */*', 'User-Agent': 'property-report-site/1.0' } });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} from data.sba.gov`);
  const loans: SbaLoan[] = [];
  const lenders: LenderCounts = {};
  const cook: CookLoan[] = [];
  const lenderSince = new Date().getFullYear() - LENDER_YEARS;
  let column: ReturnType<typeof columnFinder> | null = null, lines = 0;
  for await (const line of createInterface({ input: Readable.fromWeb(res.body as any), crlfDelay: Infinity })) {
    if (!column) { column = columnFinder(parseCsvLine(line), program); continue; }
    lines++;
    if (!/cook|60[678]\d\d|60827/i.test(line)) continue;
    const cells = parseCsvLine(line), find = column;
    const loan = readLoan((name) => find(cells, name));
    if (loan.approvalYear < FIRST_YEAR) continue;
    if (CHICAGO_ZIP.test(loan.zip)) loans.push(loan);
    if (loan.projectElsewhere || find(cells, 'ProjectState') !== 'IL' || loan.dropped) continue;
    const { lender, amount, approvalDate, naics, months, age, rate, variable, bank, bankAmount } = loan;
    cook.push({ lender, amount, approvalDate, naics, months, age, rate, variable, bank, bankAmount });
    if (loan.lender && loan.approvalYear >= lenderSince) {
      const cur = lenders[loan.lender] ??= { count: 0, total: 0, minYear: loan.approvalYear, maxYear: loan.approvalYear };
      cur.count++; cur.total += loan.amount;
      cur.minYear = Math.min(cur.minYear, loan.approvalYear); cur.maxYear = Math.max(cur.maxYear, loan.approvalYear);
    }
  }
  // Today's files hold about 400,000 and 120,000 loans. Far fewer means the download was cut short.
  if (lines < (program === '7a' ? 200_000 : 60_000) || loans.length < 200) throw new Error(`the SBA ${program} file looks cut short (${lines} loans)`);
  return { loans, lenders, cook };
}

const onDisk = (): SbaFile | null => {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), 'utf8')); } catch { return null; }
};
let held: SbaFile | null = null;
onListChange(FILE, () => { held = null; });

export const SBA_LOANS: KeptList = {
  key: 'sba-chicago-v2', files: [FILE], days: 7,
  build: async () => {
    const res = await fetch(PAGE, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} from data.sba.gov`);
    const source = sbaLinks(await res.text());
    const before = onDisk();
    const generatedAt = new Date().toISOString();
    // The same quarter's files as last week: nothing to download again.
    if (before?.cook && before.source.csv7a === source.csv7a && before.source.csv504 === source.csv504) return { [FILE]: { ...before, generatedAt } };
    const [a, b] = await Promise.all([readFile(source.csv7a, '7a'), readFile(source.csv504, '504')]);
    return { [FILE]: { generatedAt, source, loans: { '7a': a.loans, '504': b.loans }, cookLenders: { '7a': a.lenders, '504': b.lenders }, cook: { '7a': a.cook, '504': b.cook } } };
  },
};

let first: Promise<unknown> | null = null;
async function list(): Promise<SbaFile> {
  held ??= onDisk();
  // A list saved before the lenders by kind of loan were kept is collected again.
  if (!held?.cook) {
    first ??= keepCurrent(SBA_LOANS).finally(() => { first = null; });
    await first;
    held = onDisk();
  }
  if (!held?.cook) throw new Error('The SBA loan files could not be read');
  return held;
}

function topLenders(loans: SbaLoan[]) {
  const map = new Map<string, { count: number; totalAmount: number }>();
  for (const loan of loans) {
    const cur = map.get(loan.lender || 'Unknown') ?? { count: 0, totalAmount: 0 };
    map.set(loan.lender || 'Unknown', { count: cur.count + 1, totalAmount: cur.totalAmount + loan.amount });
  }
  return Array.from(map, ([name, s]) => ({ name, ...s })).sort((a, b) => b.count - a.count || b.totalAmount - a.totalAmount);
}

export function loansForZip(file: Pick<SbaFile, 'loans' | 'source' | 'generatedAt'>, zip: string) {
  const pick = (program: Program) => file.loans[program].filter((l) => l.zip === zip);
  const all7a = pick('7a'), all504 = pick('504');
  const newest = (loans: SbaLoan[]) => loans.filter((l) => !l.dropped).sort((a, b) => (b.approvalDate || '').localeCompare(a.approvalDate || ''));
  const loans7a = newest(all7a), loans504 = newest(all504);
  const sum = (loans: SbaLoan[]) => loans.reduce((n, l) => n + l.amount, 0);
  return {
    zip, loans7a, loans504,
    summary: {
      total7aLoans: loans7a.length, total504Loans: loans504.length, total7aAmount: sum(loans7a), total504Amount: sum(loans504),
      totalLoans: loans7a.length + loans504.length, totalAmount: sum(loans7a) + sum(loans504),
      dropped: all7a.length + all504.length - loans7a.length - loans504.length,
      top7aLenders: topLenders(loans7a), top504Lenders: topLenders(loans504),
      asOf: endOf(file),
    },
  };
}

const median = (values: number[]) => {
  const v = [...values].sort((a, b) => a - b), mid = v.length >> 1;
  return v.length ? (v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2) : 0;
};
const lastOf = (loans: { approvalDate: string | null }[]) => loans.reduce((d, l) => ((l.approvalDate ?? '') > d ? l.approvalDate! : d), '');
const ROWS = 15;

/** Who made these loans, those with loans to the report's kind of business first. */
function lenderGroup(loans: { name: string; amount: number; loan: CookLoan }[], isUse: ((naics: string) => boolean) | null, asOf: string): LenderGroup {
  const map = new Map<string, typeof loans>();
  for (const l of loans) if (l.name) map.set(l.name, [...(map.get(l.name) ?? []), l]);
  const facts = (rows: typeof loans) => ({ count: rows.length, typical: Math.round(median(rows.map((r) => r.amount))), last: lastOf(rows.map((r) => r.loan)) });
  const same = isUse ? loans.filter((l) => l.name && isUse(l.loan.naics)) : [];
  const rows: LenderRow[] = Array.from(map, ([name, all]) => {
    const own = isUse ? all.filter((l) => isUse(l.loan.naics)) : [];
    return { name, ...facts(all), ...(own.length ? { use: facts(own) } : {}) };
  }).sort((a, b) => (b.use?.count ?? 0) - (a.use?.count ?? 0) || b.count - a.count || b.last.localeCompare(a.last));
  const yearBefore = `${Number(asOf.slice(0, 4)) - 1}${asOf.slice(4)}`;
  const recent = loans.filter((l) => l.loan.rate && (l.loan.approvalDate ?? '') > yearBefore).map((l) => l.loan);
  return {
    loans: loans.length, lenders: map.size, typical: Math.round(median(loans.map((l) => l.amount))),
    rate: recent.length >= 5 ? { median: median(recent.map((l) => l.rate!)), variable: recent.filter((l) => l.variable).length, of: recent.length } : null,
    use: isUse ? { loans: same.length, lenders: rows.filter((r) => r.use).length, typical: Math.round(median(same.map((l) => l.amount))) } : null,
    rows: rows.slice(0, ROWS),
  };
}

const endOf = (file: Pick<SbaFile, 'source' | 'generatedAt'>) => {
  const d = file.source.csv7a.match(/asof_(\d\d)(\d\d)(\d\d)/i);
  return d ? `20${d[1]}-${d[2]}-${d[3]}` : file.generatedAt.slice(0, 10);
};

/** Cook County's SBA lenders by what the money was for. With a project use, lenders who financed that kind of business come first. */
export function lendersByNeed(file: Pick<SbaFile, 'cook' | 'source' | 'generatedAt'>, projectUse?: string | null) {
  const wanted = sbaUse(projectUse), isUse = wanted?.matches ?? null, asOf = endOf(file);
  const a = file.cook['7a'], b = file.cook['504'];
  const own = (loans: CookLoan[]) => lenderGroup(loans.map((loan) => ({ name: loan.lender, amount: loan.amount, loan })), isUse, asOf);
  const realEstate = (l: CookLoan) => likelyRealEstate(l.months, l.amount);
  const change = (l: CookLoan) => /change of ownership/i.test(l.age), fresh = (l: CookLoan) => /^(startup|new business)/i.test(l.age);
  const groups: Record<LendingNeed, LenderGroup> = {
    bank504: lenderGroup(b.filter((l) => l.bank && l.bankAmount > 0).map((loan) => ({ name: loan.bank, amount: loan.bankAmount, loan })), isUse, asOf),
    cdc504: own(b), realEstate7a: own(a.filter(realEstate)),
    other7a: own(a.filter((l) => !realEstate(l))), new7a: own(a.filter(fresh)), change7a: own(a.filter(change)),
  };
  const all = [...a, ...b], same = isUse ? all.filter((l) => isUse(l.naics)) : [];
  return {
    asOf, groups, total: { loans7a: a.length, loans504: b.length },
    use: wanted && { one: wanted.one, many: wanted.many, loans: same.length, last: lastOf(same) },
  };
}

// The industry codes were renumbered in 2022. The old and new number of one trade are counted together.
const SAME_TRADE: Record<string, string> = { '445310': '445320', '447110': '457110', '447190': '457120', '446110': '456110', '448140': '458110', '448110': '458110', '448120': '458110', '453910': '459910', '442110': '449110', '443142': '449210', '445299': '445298' };

/** What kinds of businesses got the loans in a ZIP: how many each, and how much a loan usually was. */
export function businessTypes(loans: SbaLoan[], projectUse?: string | null): BusinessTypeRow[] {
  const isUse = sbaUse(projectUse)?.matches;
  const map = new Map<string, SbaLoan[]>();
  for (const l of loans) { const k = SAME_TRADE[l.naics] ?? l.naics; map.set(k, [...(map.get(k) ?? []), l]); }
  return Array.from(map, ([code, group]) => {
    const amounts = group.map((l) => l.amount), last = lastOf(group);
    return {
      type: group.find((l) => l.naics === code && l.approvalDate === last)?.naicsDescription || group.find((l) => l.naicsDescription)?.naicsDescription || 'Type not given',
      count: group.length, typical: Math.round(median(amounts)), low: Math.min(...amounts), high: Math.max(...amounts), last, use: !!isUse?.(code),
    };
  }).sort((a, b) => Number(b.use) - Number(a.use) || b.count - a.count || b.typical - a.typical);
}

export async function getSBALoans(zipCode: string, projectUse?: string | null) {
  const zip = zipCode.replace(/\D/g, '').slice(0, 5);
  if (zip.length !== 5) return null;
  const file = await list(), near = loansForZip(file, zip);
  // Null when the state did not answer: the loans still show, and the page says the sales were not checked.
  const purchases = near.loans7a.length === 0 ? [] : await remember<(LoanPurchase | null)[]>('sba-purchases', [zip, file.source.csv7a, near.loans7a.length], 7, () => purchasesFor(zip, near.loans7a))
    .catch((err) => { console.error('[SBA] Sale filings not read:', err.message); return null; });
  return { ...near, loans7a: near.loans7a.map((loan, i) => ({ ...loan, purchase: purchases?.[i] ?? null })), salesChecked: !!purchases, types: businessTypes([...near.loans7a, ...near.loans504], projectUse), lending: lendersByNeed(file, projectUse) };
}

const ranked = (lenders: LenderCounts, by: 'count' | 'avg', fewest = 1) => Object.entries(lenders)
  .filter(([, s]) => s.count >= fewest)
  .map(([name, s]) => ({
    name, dealCount: s.count, totalAmount: s.total, avgAmount: Math.round(s.total / s.count),
    yearRange: s.minYear === s.maxYear ? `${s.minYear}` : `${s.minYear}–${s.maxYear}`,
  }))
  .sort((a, b) => (by === 'count' ? b.dealCount - a.dealCount : b.avgAmount - a.avgAmount)).slice(0, 25);

export async function getCookCountyCommercialLenders() {
  const { cookLenders, generatedAt } = await list();
  const deals = (lenders: LenderCounts) => Object.values(lenders).reduce((n, l) => n + l.count, 0);
  const year = new Date(generatedAt).getFullYear();
  return {
    by7aDeals: ranked(cookLenders['7a'], 'count'), by504Deals: ranked(cookLenders['504'], 'count'),
    by7aAvg: ranked(cookLenders['7a'], 'avg', 3), by504Avg: ranked(cookLenders['504'], 'avg', 2),
    summary: {
      total7aLenders: Object.keys(cookLenders['7a']).length, total504Lenders: Object.keys(cookLenders['504']).length,
      total7aDeals: deals(cookLenders['7a']), total504Deals: deals(cookLenders['504']), yearsRange: `${year - LENDER_YEARS}–${year}`,
    },
    builtAt: generatedAt,
  };
}
