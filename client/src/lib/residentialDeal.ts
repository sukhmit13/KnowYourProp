import { calculatePMT, computeNoiModel, type ValuationMetrics } from "./valuation";
import { EXEMPTION_TYPES, exemptionAmount, exemptionReceived, type ExemptionRecord } from "@shared/exemptions";

/** Buying a house, a condo or a building of up to four homes. One set of numbers, whether it is lived in or rented out. */
export type HomeLoan = "conventional" | "fha" | "cash";
export type HomeUse = "live" | "rent";

/** HUD Handbook 4000.1 and Mortgagee Letter 2023-05. Neither is published as data, so a change has to be made here. */
export const FHA_MIN_DOWN = 3.5;
export const FHA_UPFRONT = 0.0175;
const FHA_PREMIUM_SPLIT = 726_200;
/** Fannie Mae counts 75% of the rent; the rest stands for empty months and upkeep. FHA takes off at least 25% too. */
export const RENT_ALLOWANCE = 25;
/** Freddie Mac: about $30 to $70 a month for each $100,000 borrowed. This is the middle. */
export const PMI_PER_100K = 50;
export const DEFAULT_DOWN: Record<HomeLoan, number> = { conventional: 20, fha: FHA_MIN_DOWN, cash: 100 };

/** The smallest down payment the loan type allows, in percent. 3% on a conventional loan is for first-time buyers and similar programs. */
export function minimumDown(loan: HomeLoan, use: HomeUse, homes: number, adjustable = false): number {
  if (loan === "cash") return 100;
  if (loan === "fha") return FHA_MIN_DOWN;
  if (use === "rent") return homes === 1 ? 15 : 25;
  // Fannie Mae allows less than 5% down on fixed-rate loans only.
  return homes === 1 && !adjustable ? 3 : 5;
}

/** Years an adjustable rate stays the same before it can change. */
export const ARM_YEARS = [5, 7, 10] as const;
export type ArmYears = typeof ARM_YEARS[number];
/** Fannie Mae's standard limits (Selling Guide B3-6-04), in points: the first change, and the most the rate can ever rise. */
const ARM_FIRST_CHANGE: Record<ArmYears, number> = { 5: 2, 7: 5, 10: 5 };
const ARM_MOST = 5;
/** The highest loan payment after the first change, and at the highest rate the loan allows, on what is still owed by then. */
export function armAfter(loanAmount: number, rate: number, fixedYears: ArmYears): { first: number; most: number } {
  const monthly = rate / 1200, paid = fixedYears * 12, left = 30 - fixedYears;
  const grown = Math.pow(1 + monthly, paid);
  const owed = monthly ? loanAmount * grown - calculatePMT(loanAmount, rate, 30) * (grown - 1) / monthly : loanAmount * left / 30;
  return { first: calculatePMT(owed, rate + ARM_FIRST_CHANGE[fixedYears], left), most: calculatePMT(owed, rate + ARM_MOST, left) };
}

/** FHA's yearly premium as a share of the loan. */
export function fhaAnnualPremium(baseLoan: number, loanToValue: number, years: number): number {
  const large = baseLoan > FHA_PREMIUM_SPLIT;
  const points = years > 15
    ? (loanToValue > 95 ? 55 : 50) + (large ? 20 : 0)
    : large ? (loanToValue > 90 ? 65 : loanToValue > 78 ? 40 : 15) : (loanToValue > 90 ? 40 : 15);
  return points / 10_000;
}

/** The buyer's share of Chicago's transfer tax: $3.75 for each $500 of the price, or part of it. */
export const cityTransferTax = (price: number) => (price > 0 ? Math.ceil(price / 500) * 3.75 : 0);

export interface HomeDealInputs {
  use: HomeUse; homes: number; price: number | null; improvements: number;
  loan: HomeLoan; downPct: number; rate: number | null; years: number;
  /** Null means nobody has said, which is not the same as zero. */
  annualTaxes: number | null; annualInsurance: number | null; monthlyHoa: number | null;
  /** Monthly rent for each home that is rented out. */
  rents: Array<number | null>;
  allowancePct: number; managementPct: number; annualUtilities: number | null;
}
export interface HomeDeal {
  /** What is still unknown. The totals leave these out and the page names them. */
  missing: string[];
  down: number; baseLoan: number; upfrontPremium: number; loanAmount: number; loanToValue: number;
  principalInterest: number; mortgageInsurance: number; taxes: number; insurance: number; hoa: number;
  payment: number; transferTax: number; cashNeeded: number;
  rent: number; allowance: number; management: number; utilities: number;
  /** Rent after the allowance, a manager and utilities you pay. */
  rentKept: number;
  noi: number; monthlyCashFlow: number; capRate: number | null; cashOnCash: number | null; coverage: number | null;
}

export function homeDeal(i: HomeDealInputs): HomeDeal {
  const price = i.price ?? 0;
  const down = i.loan === "cash" ? price : price * Math.min(100, Math.max(0, i.downPct)) / 100;
  const baseLoan = Math.max(0, price - down);
  const loanToValue = price > 0 ? baseLoan / price * 100 : 0;
  const upfrontPremium = i.loan === "fha" ? baseLoan * FHA_UPFRONT : 0;
  const loanAmount = baseLoan + upfrontPremium;
  const principalInterest = i.rate == null ? 0 : calculatePMT(loanAmount, i.rate, i.years);
  const mortgageInsurance = i.loan === "fha" ? baseLoan * fhaAnnualPremium(baseLoan, loanToValue, i.years) / 12
    : i.loan === "conventional" && loanToValue > 80 ? baseLoan / 100_000 * PMI_PER_100K : 0;
  const taxes = (i.annualTaxes ?? 0) / 12, insurance = (i.annualInsurance ?? 0) / 12, hoa = i.monthlyHoa ?? 0;
  const payment = principalInterest + mortgageInsurance + taxes + insurance + hoa;
  const transferTax = cityTransferTax(price);
  const cashNeeded = down + transferTax + Math.max(0, i.improvements);

  const model = computeNoiModel({
    residentialRentAnnual: i.rents.reduce<number>((sum, rent) => sum + (rent ?? 0), 0) * 12, commercialRentAnnual: 0, otherIncomeAnnual: 0,
    vacancyResiPct: i.allowancePct, vacancyCommPct: 0, managementPctOfEgi: i.managementPct,
    annualTaxes: i.annualTaxes ?? 0, annualInsurance: i.annualInsurance ?? 0, annualHoa: hoa * 12,
    repairsAnnual: 0, reservesAnnual: 0, utilitiesAnnual: i.rents.length ? i.annualUtilities ?? 0 : 0,
  });
  const rent = model.grossIncome / 12, allowance = model.vacancyLoss / 12, management = model.management / 12;
  const utilities = i.rents.length ? (i.annualUtilities ?? 0) / 12 : 0;
  const rentKept = rent - allowance - management - utilities;
  const debt = principalInterest + mortgageInsurance;
  const monthlyCashFlow = model.noi / 12 - debt;

  const missing = [
    ...(i.price ? [] : ["price"]), ...(i.loan !== "cash" && i.rate == null ? ["interest rate"] : []),
    ...(i.annualTaxes == null ? ["property taxes"] : []), ...(i.annualInsurance == null ? ["insurance"] : []),
    ...(i.monthlyHoa == null ? ["HOA dues"] : []),
    ...(i.rents.some(value => value == null) ? [i.rents.length > 1 ? "rent for every unit" : "rent"] : []),
  ];
  // A return needs every number behind it; a payment can still be shown with the gaps named.
  const known = missing.length === 0;
  return {
    missing, down, baseLoan, upfrontPremium, loanAmount, loanToValue, principalInterest, mortgageInsurance, taxes, insurance, hoa, payment,
    transferTax, cashNeeded, rent, allowance, management, utilities, rentKept, noi: model.noi, monthlyCashFlow,
    capRate: known && i.rents.length ? model.noi / price * 100 : null,
    cashOnCash: known && i.rents.length && cashNeeded > 0 ? monthlyCashFlow * 12 / cashNeeded * 100 : null,
    coverage: known && i.rents.length && debt > 0 ? model.noi / 12 / debt : null,
  };
}

/** The same numbers in the shape the saved report and the Insight Report read. */
export function dealMetrics(i: HomeDealInputs, d: HomeDeal): ValuationMetrics {
  const debt = (d.principalInterest + d.mortgageInsurance) * 12;
  const costs = (d.taxes + d.insurance + d.hoa) * 12;
  return {
    purchasePrice: i.price ?? 0, downPayment: d.down, loanAmount: d.loanAmount, annualDebtService: debt,
    sbaBusinessMonthly: 0, sbaRealEstateMonthly: 0, annualTaxes: d.taxes * 12, annualInsurance: d.insurance * 12, annualOperatingCosts: costs,
    monthlyPI: d.principalInterest, monthlyTaxes: d.taxes, monthlyInsurance: d.insurance,
    monthlyPITI: d.principalInterest + d.mortgageInsurance + d.taxes + d.insurance, annualHoa: d.hoa * 12, monthlyHoa: d.hoa,
    monthlyHousingCost: d.payment, annualCashFlow: d.monthlyCashFlow * 12, dscr: d.coverage ?? 0, capRate: d.capRate ?? 0, roi: d.cashOnCash ?? 0,
    hasNoi: i.rents.length > 0, noiCoversExpenses: true,
  };
}

export interface TaxStart { amount: number | null; addedBack: number; removed: string[]; unknown: string[] }
/**
 * The last full tax bill without the savings that belong to the person who owns it now. Someone moving in can
 * claim the homeowner exemption, so that one stays for them; a landlord cannot.
 */
export function taxesForNewOwner(bill: number | null, record: ExemptionRecord | null | undefined, use: HomeUse): TaxStart {
  const start: TaxStart = { amount: bill, addedBack: 0, removed: [], unknown: [] };
  if (!bill || !record) return start;
  for (const [key, name] of EXEMPTION_TYPES) {
    // A home improvement exemption follows the work, not the person.
    if (key === "homeImprovement" || (key === "homeowner" && use === "live") || !exemptionReceived(record, key)) continue;
    const dollars = record.billed?.[key] ?? exemptionAmount(record, key);
    if (dollars == null) start.unknown.push(name);
    else if (dollars > 0) { start.addedBack += dollars; start.removed.push(name); }
  }
  start.amount = Math.round(bill + start.addedBack);
  return start;
}
