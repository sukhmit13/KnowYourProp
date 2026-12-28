/** What the Cook County Clerk's delinquent file says about one property's past tax sales and older unpaid taxes. */
export type TaxSaleOutcome = "open" | "paid" | "deed" | "canceled";
export interface TaxSale {
  kind: "annual" | "scavenger";
  /** The tax year sold at an annual sale. For a scavenger sale, the sale's own year. */
  year: number;
  /** Scavenger sales cover a run of tax years. */
  from?: number;
  to?: number;
  outcome: TaxSaleOutcome;
  /** Month of the sale while it is open, otherwise the month it ended. YYYY-MM. */
  date: string | null;
}
export interface TaxSaleHistory {
  asOf: string;
  /** First and last tax year of the annual sales the file covers in full. */
  covers: [number, number];
  sales: TaxSale[];
  unpaid: { years: number[]; total: number } | null;
}

const OUTCOMES: TaxSaleOutcome[] = ["open", "paid", "deed", "canceled"];

/** One line of the packed file: `A2017.1.202007 S2019-2007-2017.2.202109|2021:17275 2022:32129`. */
export function readTaxSaleLine(line: string, asOf: string): Pick<TaxSaleHistory, "sales" | "unpaid"> {
  const [sold = "", owed = ""] = line.split("|");
  const sales = sold.split(" ").filter(Boolean).map((part): TaxSale => {
    const [head, outcome, when] = part.split(".");
    const [year, from, to] = head.slice(1).split("-").map(Number);
    const date = when ? `${when.slice(0, 4)}-${when.slice(4, 6)}` : null;
    return {
      kind: head[0] === "S" ? "scavenger" : "annual", year, ...(from ? { from, to } : {}),
      // The County's file holds a few dates later than the file itself.
      outcome: OUTCOMES[Number(outcome)], date: date && date <= asOf.slice(0, 7) ? date : null,
    };
  }).sort((a, b) => b.year - a.year);
  const rows = owed.split(" ").filter(Boolean).map((part) => part.split(":").map(Number));
  return {
    sales,
    unpaid: rows.length ? { years: rows.map(([year]) => year).sort((a, b) => a - b), total: rows.reduce((sum, [, cents]) => sum + cents, 0) / 100 } : null,
  };
}

const month = (date: string) => new Date(`${date}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
export const saleName = (sale: TaxSale) => sale.kind === "annual" ? `${sale.year} taxes`
  : sale.from ? sale.from === sale.to ? `${sale.from} taxes` : `${sale.from}–${sale.to} taxes` : `${sale.year} scavenger sale`;

export function saleEnding(sale: TaxSale, asOf: string): string {
  const when = sale.date ? `, ${month(sale.date)}` : "";
  if (sale.outcome === "paid") return `Paid back${when}`;
  if (sale.outcome === "deed") return `Tax deed issued${when}`;
  if (sale.outcome === "canceled") return `Sale canceled${when}`;
  return `Not paid back as of ${month(asOf.slice(0, 7))}`;
}

/** 2019, 2020, 2022 → "2019–2020, 2022" */
export function yearRuns(years: number[]): string {
  const runs: number[][] = [];
  for (const year of years) {
    const last = runs[runs.length - 1];
    if (last && last[last.length - 1] === year - 1) last.push(year); else runs.push([year]);
  }
  return runs.map((run) => run.length > 1 ? `${run[0]}–${run[run.length - 1]}` : String(run[0])).join(", ");
}
