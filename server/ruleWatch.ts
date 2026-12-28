import fs from "fs";
import path from "path";
import { DATA_DIR, onListChange, type KeptList, type ListFile } from "./keptLists";
import { alsoPassed, flagRules, readerFlags, type CodeChange, type ReaderFlag, type RuleFlag } from "../shared/ruleBook";

/**
 * A daily copy of every Municipal Code amendment in the City Clerk's records, so a rule on this site that City Council
 * has since changed is caught. The Clerk files them under one category (checked December 2026: none of 110 were filed elsewhere).
 */
const API = "https://api.chicityclerkelms.chicago.gov/matter";
const FILE = "code_changes.json", PAGE = 100;
/** Older than this and the page says the check has stopped. */
export const STALE_DAYS = 4;

interface Matter { recordNumber?: string; matterId?: string; title?: string; status?: string; subStatus?: string | null; introductionDate?: string | null; finalActionDate?: string | null }
export interface ChangeList extends ListFile { changes: CodeChange[] }

const day = (value?: string | null) => /^\d{4}-\d\d-\d\d/.test(value ?? "") ? value!.slice(0, 10) : null;

/** Passed and signed ordinances, and ones still before Council. Failed, vetoed and withdrawn ones changed nothing. */
export function readMatters(rows: Matter[]): CodeChange[] {
  return rows.flatMap((row) => {
    const { recordNumber: record, matterId, title } = row, introduced = day(row.introductionDate), final = /^90/.test(row.status ?? "");
    if (!record || !matterId || !title || !introduced) return [];
    const outcome = row.subStatus ?? "";
    if (final && !/^(Passed|Signed|Published)/i.test(outcome)) return [];
    if (!final && /fail|veto|withdrawn|placed on file/i.test(outcome)) return [];
    // A finished ordinance with no vote date still counts, dated from the day it was introduced.
    return [{ record, matterId, title: title.replace(/\s+/g, " ").trim(), introduced, passed: final ? day(row.finalActionDate) ?? introduced : null }];
  });
}

async function page(skip: number): Promise<{ data: Matter[]; meta: { count: number } }> {
  const query = new URLSearchParams({ filter: "matterCategory eq 'MUNICIPAL CODE AMENDMENTS'", top: String(PAGE), skip: String(skip), sort: "introductionDate desc" });
  const res = await fetch(`${API}?${query}`, { headers: { "User-Agent": "property-report-site/1.0" }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`City Clerk: HTTP ${res.status}`);
  const body = await res.json();
  if (!Array.isArray(body?.data) || !Number.isInteger(body?.meta?.count)) throw new Error("City Clerk: unexpected reply");
  return body;
}

export async function collectChanges(get = page): Promise<CodeChange[]> {
  const first = await get(0), rows = [...first.data];
  for (let skip = PAGE; skip < first.meta.count; skip += PAGE) rows.push(...(await get(skip)).data);
  if (rows.length < Math.max(400, first.meta.count)) throw new Error(`City Clerk: ${rows.length} of ${first.meta.count} records`);
  return readMatters(rows);
}

export const CODE_CHANGES: KeptList = {
  key: "code-changes-v1", files: [FILE], days: 1,
  build: async () => ({ [FILE]: { generatedAt: new Date().toISOString(), changes: await collectChanges() } }),
};

let list: ChangeList | null | undefined;
onListChange(FILE, () => { list = undefined; });
function read(): ChangeList | null {
  if (list === undefined) try { list = JSON.parse(fs.readFileSync(path.join(DATA_DIR, FILE), "utf8")) as ChangeList; } catch { list = null; }
  return list;
}

export interface RuleCheck { checkedAt: string | null; stale: boolean; rules: RuleFlag[]; also: CodeChange[] }
export function ruleCheck(now = new Date(), saved = read()): RuleCheck {
  return {
    checkedAt: saved?.generatedAt ?? null, stale: !saved || now.getTime() - Date.parse(saved.generatedAt) > STALE_DAYS * 86_400_000,
    rules: flagRules(saved?.changes ?? [], now.toISOString().slice(0, 10)), also: alsoPassed(saved?.changes ?? []),
  };
}
export const readerRuleFlags = (): ReaderFlag[] => readerFlags(ruleCheck().rules);
