
import { db } from './db';
import { zbaCases } from '../shared/schema';
import { ilike, or, sql } from 'drizzle-orm';
import { casesAt, casesWhere, citywideCount, coverage as sourceCoverage, windowStart } from './zoningCases/store';
import { canonicalAttorney, readableName } from './zoningCases/application';
import type { Outcome, ZoningCase } from './zoningCases/sources';

export interface ZoningContact {
  name: string;
  firm?: string;
  email?: string;
  /** Filings citywide in the last five years that name this person. */
  citywide?: number;
  citywideSince?: number;
}

export interface ZoningHistoryItem {
  type: 'legistar' | 'zba';
  date: string;
  /** City Council filing and disposition dates are deliberately distinct. */
  introducedDate?: string;
  passedDate?: string;
  status?: string;
  actionType?: string;
  title: string;
  description: string;
  ordinanceId?: string;
  applicationNumber?: string;
  recordUrl?: string;
  attachmentUrl?: string;
  fromZone?: string;
  toZone?: string;
  presentZoning?: string;
  proposedZoning?: string;
  applicationReason?: string;
  proposedUse?: string;
  existingPropertyContext?: string;
  /** Address named as the development site in the application, when extracted. */
  developmentAddress?: string;
  zoningAttorney?: ZoningContact;
  architect?: ZoningContact;
  applicant?: string;
  /** False means this filing was outside the bounded enrichment pass. */
  enriched?: boolean;
  /** Earlier hearing dates for a case whose final disposition is also present. */
  hearingDates?: string[];
  decision?: string;
  /** Exact address in the source record that matched this property. */
  matchedAddress?: string;
  /** "map" means the lot sits inside the area the city drew for the case. */
  matchedBy?: 'address' | 'map';
  /** Who filed, when it was not a named attorney. */
  filedBy?: string;
  source: string;
}

export interface ZoningHistoryCoverage {
  generatedAt: string;
  cityCouncil: {
    complete: boolean;
    note: string;
  };
  zba: {
    complete: boolean;
    checked?: boolean;
    earliestIndexedDate?: string;
    latestIndexedDate?: string;
    note: string;
  };
}

function normalizeStreetForSearch(address: string): { num: string; dir: string; street: string } | null {
  const cleaned = address
    .replace(/,.*$/, '')
    .replace(/\s+(?:unit|apt|apartment|suite|ste|floor|fl|bldg|building)\b.*$/i, '')
    .replace(/\s*#\s*[a-z0-9-]+.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length < 2) return null;
  const num = parts[0];
  if (!/^\d+$/.test(num)) return null;

  const SUFFIXES = /^(Avenue|Ave|Street|St|Road|Rd|Boulevard|Blvd|Drive|Dr|Place|Pl|Court|Ct|Lane|Ln|Way|Wy|Parkway|Pkwy)\.?$/i;
  const DIRECTIONS_FULL: Record<string, string> = {
    north: 'N', south: 'S', east: 'E', west: 'W',
  };
  const DIRECTIONS: Record<string, string> = { n: 'N', s: 'S', e: 'E', w: 'W' };

  let idx = 1;
  let dir = '';

  const maybeDir = parts[idx];
  if (maybeDir) {
    const low = maybeDir.toLowerCase().replace(/\.$/, '');
    if (DIRECTIONS_FULL[low]) { dir = DIRECTIONS_FULL[low]; idx++; }
    else if (DIRECTIONS[low] && low.length === 1) { dir = DIRECTIONS[low]; idx++; }
  }

  const streetParts: string[] = [];
  for (let i = idx; i < parts.length; i++) {
    if (!SUFFIXES.test(parts[i])) {
      streetParts.push(parts[i].charAt(0).toUpperCase() + parts[i].slice(1).toLowerCase());
    }
  }

  if (!streetParts.length) return null;
  return { num, dir, street: streetParts.join(' ') };
}

function normalizeAddressForMatch(addr: string): string {
  return addr.toUpperCase()
    .replace(/[,#]/g, ' ')
    .replace(/\bNORTH\b/g, 'N')
    .replace(/\bSOUTH\b/g, 'S')
    .replace(/\bEAST\b/g, 'E')
    .replace(/\bWEST\b/g, 'W')
    .replace(/\b(AVENUE|AVE|STREET|ST|ROAD|RD|BOULEVARD|BLVD|DRIVE|DR|PLACE|PL|COURT|CT|LANE|LN|FLOOR|FL|SUITE|STE|UNIT)\b\.?/g, '')
    .replace(/(\d)\s*[\u2013\u2014/]\s*(\d)/g, '$1-$2') // en/em-dash or slash between numbers → hyphen
    .replace(/[^A-Z0-9 -]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** True when house number `target` is covered by `token` — a plain number
 *  ("522") or a Chicago-style range ("520-524", abbreviated "520-22").
 *  Ranges only cover the same side of the street (even/odd parity). */
export function houseNumberMatches(target: number, token: string): boolean {
  if (!isFinite(target)) return false;
  const m = token.match(/^(\d+)\s*-\s*(\d+)$/);
  if (!m) {
    const n = parseInt(token, 10);
    return isFinite(n) && n === target;
  }
  const lo = parseInt(m[1], 10);
  let hi = parseInt(m[2], 10);
  // Abbreviated upper bound: "520-22" means 520–522 — borrow the leading digits
  if (m[2].length < m[1].length) hi = parseInt(m[1].slice(0, m[1].length - m[2].length) + m[2], 10);
  if (!isFinite(lo) || !isFinite(hi) || hi < lo || hi - lo > 200) return false;
  // Reject cross-parity ranges ("520-21" spans both street sides — malformed)
  if (lo % 2 !== hi % 2) return false;
  return target >= lo && target <= hi && (target - lo) % 2 === 0;
}

/** Either side may be a range: "522" matches "520-22" and vice versa. */
export function houseTokensMatch(a: string, b: string): boolean {
  if (a === b) return true;
  if (/^\d+$/.test(a)) return houseNumberMatches(parseInt(a, 10), b);
  if (/^\d+$/.test(b)) return houseNumberMatches(parseInt(b, 10), a);
  return false;
}

export function addressesMatch(a: string, b: string): boolean {
  const na = normalizeAddressForMatch(a);
  const nb = normalizeAddressForMatch(b);
  if (!na || !nb) return false;
  const partsA = na.split(' ').filter(Boolean);
  const partsB = nb.split(' ').filter(Boolean);
  if (!houseTokensMatch(partsA[0], partsB[0])) return false;
  const directionA = /^[NSEW]$/.test(partsA[1]) ? partsA[1] : '';
  const directionB = /^[NSEW]$/.test(partsB[1]) ? partsB[1] : '';
  // A source record may omit the direction, but when both records include it,
  // N/S/E/W describe distinct Chicago streets and must agree.
  if (directionA && directionB && directionA !== directionB) return false;
  const streetA = partsA.slice(directionA ? 2 : 1).join(' ');
  const streetB = partsB.slice(directionB ? 2 : 1).join(' ');
  if (!streetA || !streetB) return false;
  return streetA.startsWith(streetB) || streetB.startsWith(streetA) || streetA.includes(streetB) || streetB.includes(streetA);
}

function isoDate(value: unknown): string | undefined {
  if (!value) return undefined;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString().slice(0, 10);
}

function zbaDecisionLabel(outcome: string | null | undefined): string {
  const normalized = String(outcome || '').toLowerCase();
  if (normalized === 'approved') return 'Approved';
  if (normalized === 'denied') return 'Denied';
  if (normalized === 'withdrawn') return 'Withdrawn';
  if (normalized === 'continued') return 'Continued';
  return 'Recorded';
}

function zbaReliefSummary(rawText: string | null | undefined): string | undefined {
  if (!rawText) return undefined;
  const text = rawText.replace(/\s+/g, ' ').trim();
  const nature = text.match(
    /\bNATURE\s+OF\s+REQUEST\s*:?\s*(.*?)(?=\s+\bACTION\s+OF\s+(?:THE\s+)?BOARD\b|\s+\bTHE\s+RESOLUTION\b|\s+\bWHEREAS\b|$)/i,
  )?.[1]?.trim();
  if (!nature) return undefined;
  return nature.length > 520 ? `${nature.slice(0, 517).trimEnd()}…` : nature;
}

function canonicalZbaAddress(address: string | null | undefined): string {
  if (!address) return '';
  const parsed = normalizeStreetForSearch(address);
  if (parsed) return `${parsed.num}|${parsed.dir}|${parsed.street.toUpperCase()}`;
  return normalizeAddressForMatch(address);
}

interface ZbaLookup { items: ZoningHistoryItem[]; coverage: ZoningHistoryCoverage['zba'] }

async function fetchAddressZba(addresses: string[]): Promise<ZbaLookup> {
  const streetTerms = Array.from(new Set(
    addresses
      .map(normalizeStreetForSearch)
      .filter((parsed): parsed is NonNullable<typeof parsed> => !!parsed)
      .map(parsed => parsed.street),
  ));
  const defaultCoverage: ZoningHistoryCoverage['zba'] = {
    complete: false,
    checked: false,
    note: 'No searchable street address was supplied for the Zoning Board of Appeals archive.',
  };
  if (!streetTerms.length) return { items: [], coverage: defaultCoverage };
  let historicRows: Array<typeof zbaCases.$inferSelect> = [];
  let earliestIndexedDate: string | undefined;
  let latestIndexedDate: string | undefined;
  let historicError: string | undefined;
  try {
    const conditions = streetTerms.map(street => ilike(zbaCases.propertyAddress, `%${street}%`));
    const [rows, bounds] = await Promise.all([
      db.select().from(zbaCases).where(or(...conditions)),
      db.select({
        earliest: sql<unknown>`min(${zbaCases.decisionDate})`,
        latest: sql<unknown>`max(${zbaCases.decisionDate})`,
      }).from(zbaCases),
    ]);
    historicRows = rows;
    earliestIndexedDate = isoDate(bounds[0]?.earliest);
    latestIndexedDate = isoDate(bounds[0]?.latest);
  } catch (error) {
    historicError = error instanceof Error ? error.message : 'The historic ZBA index could not be read.';
  }

  let currentRows: Awaited<ReturnType<typeof import('./zbaApprovals')['getAllZbaApprovals']>> = [];
  let currentError: string | undefined;
  try {
    const { getAllZbaApprovals, getAllZbaActivitySnapshot } = await import('./zbaApprovals');
    currentRows = await getAllZbaApprovals();
    if (getAllZbaActivitySnapshot().coverage.status === 'unavailable') {
      currentError = 'The current ZBA decisions source is unavailable; an empty response is not a no-match finding.';
    }
  } catch (error) {
    currentError = error instanceof Error ? error.message : 'The current ZBA decisions could not be read.';
  }

  const items: ZoningHistoryItem[] = [];
  const seen = new Set<string>();
  const addItem = (item: ZoningHistoryItem) => {
    // Historic rows can contain legitimate continuation and final-decision
    // events for the same case, so their source date remains part of the key.
    const key = `${item.ordinanceId || item.title}|${item.date}|${canonicalZbaAddress(item.matchedAddress)}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push(item);
  };

  for (const row of historicRows) {
    if (!row.propertyAddress || !addresses.some(address => addressesMatch(row.propertyAddress!, address))) continue;
    const decision = zbaDecisionLabel(row.outcome);
    const relief = zbaReliefSummary(row.rawCaseText);
    addItem({
      type: 'zba',
      date: isoDate(row.decisionDate) || '',
      title: row.caseId ? `ZBA Case ${row.caseId}` : 'ZBA decision',
      description: relief || 'Historic Zoning Board of Appeals decision record.',
      ordinanceId: row.caseId || undefined,
      attachmentUrl: row.pdfUrl,
      decision,
      enriched: true,
      zoningAttorney: representative(row.representativeRaw, row.applicantName),
      matchedAddress: row.propertyAddress,
      source: 'Chicago Zoning Board of Appeals (historic resolution)',
    });
  }

  for (const row of currentRows) {
    if (!addresses.some(address => addressesMatch(row.address, address))) continue;
    const canonicalAddress = canonicalZbaAddress(row.address);
    // The monthly feed may use a fallback meeting date while the signed
    // resolution carries its actual date. Prefer the signed resolution when
    // it records the same case and decision; keep a distinct continued/final
    // pair because those are separate timeline events.
    const alreadyInHistoricArchive = items.some(item =>
      item.ordinanceId === row.caseNumber
      && canonicalZbaAddress(item.matchedAddress) === canonicalAddress
      && item.decision === row.decision,
    );
    if (alreadyInHistoricArchive) continue;
    addItem({
      type: 'zba',
      date: row.meetingDate || '',
      title: row.subject || `ZBA Case ${row.caseNumber}`,
      description: row.subject || 'Current Zoning Board of Appeals decision record.',
      ordinanceId: row.caseNumber,
      attachmentUrl: row.sourceUrl,
      decision: row.decision,
      applicant: row.applicant || undefined,
      enriched: true,
      matchedAddress: row.address,
      source: 'Chicago Zoning Board of Appeals (current monthly decisions)',
    });
  }

  const indexRange = earliestIndexedDate && latestIndexedDate
    ? `${earliestIndexedDate} through ${latestIndexedDate}`
    : 'an unknown date range';
  const issues = [historicError, currentError].filter(Boolean);
  return {
    items,
    coverage: {
      complete: false,
      checked: issues.length === 0,
      earliestIndexedDate,
      latestIndexedDate,
      note: issues.length
        ? `ZBA coverage is partial: ${issues.join(' ')}`
        : `Historic ZBA decisions are indexed from ${indexRange}; current monthly decisions are checked separately. The City's public archive does not establish complete coverage before the earliest indexed date.`,
    },
  };
}

const DECISIONS: Partial<Record<Outcome, string>> = { granted: 'Approved', denied: 'Denied', withdrawn: 'Withdrawn', continued: 'Continued', dismissed: 'Dismissed' };

function filedBy(c: ZoningCase): string | undefined {
  if (c.nameStatus === 'alderman') return `Filed by the alderperson${c.applicant ? `, ${c.applicant}` : ''}`;
  if (c.nameStatus === 'unreadable') return 'The attorney line could not be read on the scanned application';
  if (c.nameStatus === 'self') return 'Filed without an attorney';
  return undefined;
}

/** "520 North Claremont" on the form for a case at 520-522 N Claremont Ave is 520 N Claremont Ave. */
function dividedLot(c: ZoningCase): string | undefined {
  const [, number, direction, name] = c.statement?.dividesLotFor?.match(/^(\d+) ([NSEW])\S* (.+)$/) ?? [];
  const street = c.address?.match(/\b[NSEW] .+$/)?.[0];
  return number && street?.toUpperCase().startsWith(`${direction} ${name.toUpperCase()}`) ? `${number} ${street}` : undefined;
}

function councilItem(c: ZoningCase, by: 'address' | 'map'): ZoningHistoryItem {
  const onMapOnly = c.record.startsWith('Map change');
  const application = c.description?.match(/App(?:lication)?\.?\s*(?:No|#)\.?\s*([\w-]+)\s*$/i)?.[1];
  return {
    type: 'legistar',
    date: c.decided || c.filed || String(c.year),
    introducedDate: c.filed ?? undefined,
    passedDate: c.outcome === 'passed' ? c.decided ?? undefined : undefined,
    status: { passed: 'Passed', withdrawn: 'Withdrawn', failed: 'Not passed', repealed: 'Repealed' }[c.outcome as string] ?? 'No final action recorded',
    actionType: 'Rezoning',
    title: 'Zoning reclassification',
    description: `${c.toZone ? `Rezoning to ${c.toZone}` : 'Rezoning'}${c.address ? ` at ${c.address}` : ''}${onMapOnly ? ', as drawn on the city zoning map' : ''}`,
    ordinanceId: onMapOnly ? undefined : c.record,
    applicationNumber: application,
    recordUrl: c.url ?? undefined,
    attachmentUrl: c.docUrl ?? undefined,
    fromZone: c.fromZone ?? undefined,
    toZone: c.toZone ?? undefined,
    zoningAttorney: c.nameStatus === 'named' ? { name: c.attorney ?? c.firm!, firm: c.attorney ? c.firm ?? undefined : undefined } : undefined,
    applicant: c.nameStatus === 'alderman' ? undefined : readableName(c.applicant) ?? undefined,
    filedBy: filedBy(c),
    existingPropertyContext: c.statement?.currentUse,
    applicationReason: c.statement?.reason,
    proposedUse: c.statement?.proposedUse,
    developmentAddress: dividedLot(c),
    matchedAddress: c.address ?? undefined,
    matchedBy: by,
    enriched: !!c.docUrl,
    source: onMapOnly ? 'City of Chicago zoning map' : 'Office of the City Clerk',
  };
}

/** Case numbers in the signed resolutions can lose their first digits. */
const sameCase = (docket: string, other: string | undefined) => {
  const [a, b] = [docket, String(other ?? '').toUpperCase().replace(/\s/g, '')].map((id) => id.match(/^(\d+)-(.+)$/));
  return !!a && !!b && a[2] === b[2] && a[1].endsWith(b[1]);
};

/** The attorney a signed resolution names under "Appearance for". */
function representative(raw: string | null | undefined, applicant: string | null | undefined): ZoningContact | undefined {
  const name = readableName(raw);
  if (!name || /^(SELF|SAME AS|NONE|N\/A)/i.test(name) || name.toUpperCase() === String(applicant ?? '').trim().toUpperCase()) return undefined;
  return { name: canonicalAttorney(name) };
}

/** A scan can cut "372-17-Z" to "72-17-Z", which is another property's case. Such a number is not shown. */
export function dropBorrowedNumbers(signed: ZoningHistoryItem[], docketed: Set<string>, here: Set<string>): void {
  for (const item of signed) {
    const id = item.ordinanceId?.toUpperCase();
    if (!id || here.has(id) || !docketed.has(id)) continue;
    item.title = `Zoning Board case, number cut off in the scan (reads ${item.ordinanceId})`;
    item.ordinanceId = undefined;
  }
}

/** Everything the shared city record holds for the lot, as far back as each source goes. */
export async function getZoningHistory(params: {
  address: string;
  lat?: number | null;
  lon?: number | null;
  /** Co-parcel / companion addresses (verified assemblage) searched alongside the subject. */
  altAddresses?: string[];
}): Promise<{ items: ZoningHistoryItem[]; address: string; coverage: ZoningHistoryCoverage }> {
  const { address, altAddresses, lat, lon } = params;
  const targets = [address, ...(altAddresses || [])].filter(Boolean).slice(0, 4);
  const places = targets.map((target, i) => (i === 0 ? { address: target, lat, lon } : { address: target }));

  const [record, resolutions] = await Promise.allSettled([
    Promise.all([casesAt(places), sourceCoverage()]),
    fetchAddressZba(targets),
  ]);
  if (record.status === 'rejected') console.error('[zoning-history] shared record:', record.reason);
  const [cases, covered] = record.status === 'fulfilled' ? record.value : [[], null];
  const signed = resolutions.status === 'fulfilled' ? resolutions.value.items : [];

  const items: ZoningHistoryItem[] = [];
  for (const { found: c, by } of cases) {
    if (c.kind === 'rezoning') { items.push(councilItem(c, by)); continue; }
    const orders = signed.filter((item) => sameCase(c.record, item.ordinanceId));
    for (const order of orders) {
      order.ordinanceId = c.record;
      if (/^(Historic|Current) Zoning Board/.test(order.description) && c.description) order.description = c.description;
      if (c.nameStatus === 'named') order.zoningAttorney = { name: c.attorney!, firm: c.firm ?? undefined };
    }
    // The docket's own result stands when no signed resolution was found, or only a continuance was.
    const decision = DECISIONS[c.outcome] ?? 'Recorded';
    if (!orders.some((order) => order.decision === decision) && (!orders.length || c.outcome !== 'not recorded')) items.push({
      type: 'zba', date: c.decided && !orders.length ? c.decided : String(c.year), title: `ZBA Case ${c.record}`,
      description: [c.record.endsWith('-S') ? 'Special use' : c.record.endsWith('-A') ? 'Appeal' : 'Variation', c.description].filter(Boolean).join(': '),
      ordinanceId: c.record, decision, attachmentUrl: c.docUrl ?? undefined, enriched: true, matchedAddress: c.address ?? undefined, matchedBy: by,
      applicant: c.applicant ?? undefined, zoningAttorney: c.nameStatus === 'named' ? { name: c.attorney!, firm: c.firm ?? undefined } : undefined,
      source: 'City of Chicago Zoning Board docket',
    });
  }
  const here = new Set(cases.map(({ found }) => found.record));
  const unmatched = Array.from(new Set(signed.flatMap((item) => (item.ordinanceId && !here.has(item.ordinanceId.toUpperCase()) ? [item.ordinanceId.toUpperCase()] : []))));
  if (covered && unmatched.length) {
    const elsewhere = await casesWhere(sql`kind = 'zba' AND record IN (SELECT jsonb_array_elements_text(${JSON.stringify(unmatched)}::jsonb))`);
    dropBorrowedNumbers(signed, new Set(elsewhere.map((c) => c.record)), here);
  }
  items.push(...signed);

  const names = Array.from(new Set(items.flatMap((item) => (item.zoningAttorney ? [item.zoningAttorney.name] : []))));
  const counts = new Map(await Promise.all(names.map(async (name) => [name, await citywideCount(name)] as const)));
  for (const item of items) if (item.zoningAttorney) {
    item.zoningAttorney = { ...item.zoningAttorney, citywide: counts.get(item.zoningAttorney.name), citywideSince: windowStart() };
  }

  items.sort((a, b) => (!a.date ? 1 : !b.date ? -1 : b.date.localeCompare(a.date)));
  return {
    items,
    address,
    coverage: {
      generatedAt: new Date().toISOString(),
      cityCouncil: covered
        ? { complete: true, note: `City Clerk records back to ${covered.council}, and changes drawn on the city zoning map back to ${covered.map}. The map keeps only the newest change for each area, so an older rezoning can be missing.` }
        : { complete: false, note: 'The City Council record could not be searched.' },
      zba: covered
        ? { complete: false, checked: true, note: `city docket back to ${covered.board}. Early dockets are incomplete.` }
        : { complete: false, checked: false, note: 'The Zoning Board docket could not be searched.' },
    },
  };
}
