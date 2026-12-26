import type { AppealAttorney, AppealAttorneyList, AppealKind } from "../shared/taxAppealAttorneys";
import type { KeptList, ListFile } from "./keptLists";

/**
 * Attorneys of record on Cook County Board of Review appeals that ended in a lower assessment.
 *
 * The Board's file has one row per parcel (PIN) per tax year, so everything here counts parcels,
 * not appeals: one appeal for a 200-unit condo building is 200 rows. Attorneys are told apart by
 * the Board's own attorney number. No success rate is worked out.
 */
const SOURCE = "https://datacatalog.cookcountyil.gov/resource/7pny-nedm.json";
export const APPEAL_YEARS = 6;

const KIND: Record<string, AppealKind> = {
  "Residential": "residential",
  "Multi Family": "multifamily", "Multi Family Incentive": "multifamily",
  "Commercial and Industrial": "commercial", "Commercial Incentive": "commercial",
  "Commercial/Industrial Incentive": "commercial", "Industrial Incentive and Industrial Brownfield": "commercial",
};

export function sortAppealAttorneys(rows: any[], firstYear: number, generatedAt: string): AppealAttorneyList & ListFile {
  const found = new Map<string, AppealAttorney>();
  let unnamedParcels = 0;
  for (const row of rows) {
    const kind = KIND[row.majorclass];
    if (!kind || row.attorneycode !== "Attorney") continue;
    const parcels = Number(row.parcels);
    const name = [row.attorney_firstname, row.attorney_lastname].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    if (!name || !row.attny) { unnamedParcels += parcels; continue; }
    const last = Number(row.last_year);
    const one = found.get(row.attny) ?? { id: String(row.attny), name, firm: "", lastYear: 0, by: {} };
    // A renamed firm keeps its number: show the newest name.
    if (last >= one.lastYear) { one.name = name; one.firm = String(row.attorney_firmname ?? "").trim(); one.lastYear = last; }
    const tally = one.by[kind] ??= { parcels: 0, reduction: 0 };
    tally.parcels += parcels;
    tally.reduction += Math.round(Number(row.assessor) - Number(row.board));
    found.set(row.attny, one);
  }
  const attorneys = Array.from(found.values());
  if (attorneys.length < 200) throw new Error(`Board of Review returned only ${attorneys.length} attorneys`);
  return { generatedAt, firstYear, lastYear: Math.max(...attorneys.map((a) => a.lastYear)), unnamedParcels, attorneys };
}

export const TAX_APPEAL_ATTORNEYS: KeptList = {
  key: "tax-appeal-attorneys-v1", files: ["tax_appeal_attorneys.json"], days: 14,
  build: async () => {
    const firstYear = new Date().getFullYear() - APPEAL_YEARS + 1;
    const names = "attny,attorneycode,attorney_firstname,attorney_lastname,attorney_firmname,majorclass";
    const query = new URLSearchParams({
      $select: `${names},count(1) as parcels,sum(assessor_totalvalue) as assessor,sum(bor_totalvalue) as board,max(tax_year) as last_year`,
      $where: `result='Decrease' and tax_year>='${firstYear}'`, $group: names, $order: names, $limit: "20000",
    });
    const res = await fetch(`${SOURCE}?${query}`, { signal: AbortSignal.timeout(180_000) });
    if (!res.ok) throw new Error(`Board of Review HTTP ${res.status}`);
    const rows = await res.json();
    if (rows.length >= 20_000) throw new Error("Board of Review answer was cut off");
    return { "tax_appeal_attorneys.json": sortAppealAttorneys(rows, firstYear, new Date().toISOString()) };
  },
};
