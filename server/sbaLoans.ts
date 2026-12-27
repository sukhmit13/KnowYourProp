import fs from 'fs';
import path from 'path';
import { createInterface } from 'readline';
import { Readable } from 'stream';
import { DATA_DIR, keepCurrent, onListChange, type KeptList, type ListFile } from './keptLists';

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
}
type LenderCounts = Record<string, { count: number; total: number; minYear: number; maxYear: number }>;
interface SbaFile extends ListFile { source: { csv7a: string; csv504: string }; loans: Record<Program, SbaLoan[]>; cookLenders: Record<Program, LenderCounts> }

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
  'JobsSupported', 'LoanStatus', 'ProjectCounty', 'ProjectState'] as const;
export function columnFinder(header: string[], program: Program): (cells: string[], name: (typeof COLUMNS)[number] | 'Lender') => string {
  const names = header.map((h) => h.replace(/^\uFEFF/, '').trim().toLowerCase());
  const at = new Map<string, number>();
  for (const name of [...COLUMNS, 'Lender' as const]) {
    const wanted = name === 'Lender' ? (program === '7a' ? 'bankname' : 'cdc_name') : name.toLowerCase();
    const i = names.indexOf(wanted);
    if (i < 0) throw new Error(`the SBA ${program} file has no ${wanted} column`);
    at.set(name, i);
  }
  return (cells, name) => cells[at.get(name)!] ?? '';
}

const DROPPED = /^(CANCLD|CANCELED|CANCELLED|NOT FUNDED)$/i;
export function readLoan(get: (name: (typeof COLUMNS)[number] | 'Lender') => string): SbaLoan {
  const day = new Date(get('ApprovalDate'));
  const status = get('LoanStatus');
  const county = get('ProjectCounty'), state = get('ProjectState');
  return {
    borrowerName: get('BorrName'), address: get('BorrStreet'), city: get('BorrCity'), zip: get('BorrZip').replace(/\D/g, '').slice(0, 5),
    amount: Number(get('GrossApproval')) || 0,
    approvalDate: Number.isNaN(day.getTime()) ? null : day.toISOString().slice(0, 10), approvalYear: Number(get('ApprovalFY')) || 0,
    naicsDescription: get('NaicsDescription'), jobsSupported: Math.round(Number(get('JobsSupported'))) || 0, lender: get('Lender'),
    pending: /^COMMIT$/i.test(status), dropped: DROPPED.test(status),
    projectElsewhere: county && !(/^cook$/i.test(county) && state === 'IL') ? `${county.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())} County, ${state}` : null,
  };
}

async function readFile(url: string, program: Program): Promise<{ loans: SbaLoan[]; lenders: LenderCounts }> {
  const res = await fetch(url, { signal: AbortSignal.timeout(180_000), headers: { Accept: 'text/csv, */*', 'User-Agent': 'property-report-site/1.0' } });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} from data.sba.gov`);
  const loans: SbaLoan[] = [];
  const lenders: LenderCounts = {};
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
    if (!loan.projectElsewhere && find(cells, 'ProjectState') === 'IL' && !loan.dropped && loan.lender && loan.approvalYear >= lenderSince) {
      const cur = lenders[loan.lender] ??= { count: 0, total: 0, minYear: loan.approvalYear, maxYear: loan.approvalYear };
      cur.count++; cur.total += loan.amount;
      cur.minYear = Math.min(cur.minYear, loan.approvalYear); cur.maxYear = Math.max(cur.maxYear, loan.approvalYear);
    }
  }
  // Today's files hold about 400,000 and 120,000 loans. Far fewer means the download was cut short.
  if (lines < (program === '7a' ? 200_000 : 60_000) || loans.length < 200) throw new Error(`the SBA ${program} file looks cut short (${lines} loans)`);
  return { loans, lenders };
}

const onDisk = (): SbaFile | null => {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), 'utf8')); } catch { return null; }
};
let held: SbaFile | null = null;
onListChange(FILE, () => { held = null; });

export const SBA_LOANS: KeptList = {
  key: 'sba-chicago-v1', files: [FILE], days: 7,
  build: async () => {
    const res = await fetch(PAGE, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} from data.sba.gov`);
    const source = sbaLinks(await res.text());
    const before = onDisk();
    const generatedAt = new Date().toISOString();
    // The same quarter's files as last week: nothing to download again.
    if (before && before.source.csv7a === source.csv7a && before.source.csv504 === source.csv504) return { [FILE]: { ...before, generatedAt } };
    const [a, b] = await Promise.all([readFile(source.csv7a, '7a'), readFile(source.csv504, '504')]);
    return { [FILE]: { generatedAt, source, loans: { '7a': a.loans, '504': b.loans }, cookLenders: { '7a': a.lenders, '504': b.lenders } } };
  },
};

let first: Promise<unknown> | null = null;
async function list(): Promise<SbaFile> {
  held ??= onDisk();
  if (!held) {
    first ??= keepCurrent(SBA_LOANS).finally(() => { first = null; });
    await first;
    held = onDisk();
  }
  if (!held) throw new Error('The SBA loan files could not be read');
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

export function loansForZip(file: Pick<SbaFile, 'loans' | 'source'>, zip: string) {
  const pick = (program: Program) => file.loans[program].filter((l) => l.zip === zip);
  const all7a = pick('7a'), all504 = pick('504');
  const newest = (loans: SbaLoan[]) => loans.filter((l) => !l.dropped).sort((a, b) => (b.approvalDate || '').localeCompare(a.approvalDate || ''));
  const loans7a = newest(all7a), loans504 = newest(all504);
  const sum = (loans: SbaLoan[]) => loans.reduce((n, l) => n + l.amount, 0);
  const asOf = file.source.csv7a.match(/asof_(\d\d)(\d\d)(\d\d)/i);
  return {
    zip, loans7a, loans504,
    summary: {
      total7aLoans: loans7a.length, total504Loans: loans504.length, total7aAmount: sum(loans7a), total504Amount: sum(loans504),
      totalLoans: loans7a.length + loans504.length, totalAmount: sum(loans7a) + sum(loans504),
      dropped: all7a.length + all504.length - loans7a.length - loans504.length,
      top7aLenders: topLenders(loans7a), top504Lenders: topLenders(loans504),
      asOf: asOf ? `20${asOf[1]}-${asOf[2]}-${asOf[3]}` : null,
    },
  };
}

export async function getSBALoans(zipCode: string) {
  const zip = zipCode.replace(/\D/g, '').slice(0, 5);
  return zip.length === 5 ? loansForZip(await list(), zip) : null;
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
