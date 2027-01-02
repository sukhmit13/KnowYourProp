import { DEFAULT_DAYS, recent, remember } from './sharedCache';
import fs from 'fs';
import path from 'path';
import { stripCensusUnitArtifact } from './utils/addressNormalize';
import { normalizeProName } from '../shared/normalizeProName';
import { permitStatus } from '../shared/buildingRecords';
import { ONLY_APPLICANT, PERMIT_CONTACTS, permitRole } from '../shared/permitContacts';

interface ContractorInfo {
  type: string;
  name: string;
  city?: string;
}

interface BuildingPermit {
  id: string;
  permitNumber: string;
  permitType: string;
  workDescription: string;
  issueDate: string;
  estimatedCost: number | null;
  status: string;
  /** The City's latest step for the permit, such as a certificate of occupancy. */
  milestone?: string;
  /** Only on the Cook County Assessor's list, not in the City's file. */
  fromCounty?: boolean;
  /** The ten-digit parcel numbers the City put on the permit, if any. */
  parcels?: string[];
  /** The City put another property's parcel number on a permit filed at this address. */
  otherParcel?: { pin: string; address: string };
  sourceAddress?: string;
  filedAt?: string;
  streetNumber: string;
  streetDirection: string;
  streetName: string;
  ownerName: string | null;
  architectName: string | null;
  architectType: string | null;
  expediterName: string | null;
  contractors: ContractorInfo[];
  /** Everyone the permit names who did the work, drew it or filed it. Owners and applicants are left out. */
  contacts?: ContractorInfo[];
}

interface BuildingViolation {
  id: string;
  violationDate: string;
  violationCode: string;
  violationDescription: string;
  violationStatus: string;
  statusDate: string;
  /** When the City last touched this row. */
  lastUpdated?: string;
  /** What the inspector wrote down. */
  comments?: string;
  inspectionStatus?: string;
  /** PERMIT for a visit about permitted work, COMPLAINT or PERIODIC otherwise. */
  inspectionCategory?: string;
  bureau?: string;
  inspectionNumber?: string;
  sourceAddress?: string;
  filedAt?: string;
  streetNumber: string;
  streetDirection: string;
  streetName: string;
}

export interface PermitSummary {
  totalPermits: number;
  mostRecent: {
    date: string;
    type: string;
    status: string;
    cost: number | null;
  } | null;
  byType: {
    newConstruction: number;
    renovation: number;
    repair: number;
    demolition: number;
    other: number;
  };
  totalEstimatedCost: number;
  expiredOrIncomplete: number;
  permits: BuildingPermit[];
  olderPermitsSummary?: {
    count: number;
    earliestYear: number;
    latestYear: number;
    totalEstimatedCost: number;
  } | null;
  olderPermits?: BuildingPermit[];
  constructionTypeInferred?: string | null;
  parseError?: boolean;
  apiError?: boolean;
}

export interface ViolationSummary {
  /** Every violation the City still lists as open, whatever its age. */
  openViolations: number;
  totalViolationsLast5Years: number;
  statusBreakdown: { open: number; complied: number; other: number };
  /** Every violation on file, newest first. */
  violations: BuildingViolation[];
  parseError?: boolean;
  apiError?: boolean;
}

interface ParsedAddress {
  streetNumber: string;
  streetDirection: string;
  streetName: string;
}

const SUFFIX_MAP: Record<string, string> = {
  'STREET': 'ST', 'AVENUE': 'AVE', 'DRIVE': 'DR', 'ROAD': 'RD',
  'BOULEVARD': 'BLVD', 'COURT': 'CT', 'PLACE': 'PL', 'LANE': 'LN',
  'TERRACE': 'TER', 'CIRCLE': 'CIR', 'PARKWAY': 'PKWY', 'HIGHWAY': 'HWY',
  'WAY': 'WAY', 'PATH': 'PATH', 'TRAIL': 'TRL', 'PLAZA': 'PLZ'
};

function normalizeSuffix(streetName: string): string {
  for (const [full, abbr] of Object.entries(SUFFIX_MAP)) {
    const fullPattern = new RegExp(`\\s+${full}\\.?$`, 'i');
    if (fullPattern.test(streetName)) {
      return streetName.replace(fullPattern, ` ${abbr}`);
    }
  }
  return streetName.replace(/\.$/, '');
}

function parseAddress(address: string): ParsedAddress | null {
  if (!address || address.trim().length < 3) {
    return null;
  }

  // "1941 West Division Street" is 1941 W Division. Streets whose own name starts with a direction, such as South Shore Dr, are left alone.
  const cleanAddress = address.trim().toUpperCase()
    .replace(/^(\d+\s+)(NORTH|SOUTH|EAST|WEST)\s+(?!(?:SHORE|PARK|BRANCH|END|VIEW|WATER|RIVERSIDE|ST|STREET|AVE|AVENUE)\b)(?=[A-Z0-9])/, (whole, number, side, at, all) =>
      side === 'SOUTH' && /^CHICAGO\s+AV/.test(all.slice(whole.length)) ? whole : `${number}${side[0]} `);
  
  const patterns = [
    /^(\d+)\s+([NSEW]\.?)\s+(.+?)(?:,|\s+CHICAGO|\s+IL\b|$)/i,
    /^(\d+)\s+([NSEW])\s+(.+?)(?:\s+(?:ST|AVE|BLVD|DR|RD|CT|PL|WAY|LN|PKWY|TER|CIR)\.?)(?:,|\s+CHICAGO|\s+IL\b|$|\s)/i,
    /^(\d+)\s+([NSEW])\.?\s+(.+?)(?:,|\s+CHICAGO|\s+IL\b|$)/i,
    /^(\d+)\s+(.+?)(?:,|\s+CHICAGO|\s+IL\b|$)/i,
  ];

  for (const pattern of patterns) {
    const match = cleanAddress.match(pattern);
    if (match) {
      const streetNumber = match[1];
      let streetDirection = '';
      let streetName = '';
      
      if (match.length === 4) {
        streetDirection = match[2].replace('.', '').trim();
        streetName = match[3].trim();
      } else {
        const possibleDir = match[2].trim().split(/\s+/)[0];
        if (/^[NSEW]\.?$/.test(possibleDir)) {
          streetDirection = possibleDir.replace('.', '');
          streetName = match[2].trim().substring(possibleDir.length).trim();
        } else {
          streetName = match[2].trim();
        }
      }
      
      streetName = streetName.replace(/\s+/g, ' ').trim();
      streetName = normalizeSuffix(streetName);
      
      if (streetNumber && streetName) {
        return { streetNumber, streetDirection, streetName };
      }
    }
  }
  
  return null;
}

export function categorizePermitType(workType: string, workDescription: string): keyof PermitSummary['byType'] {
  const type = (workType || '').toLowerCase();
  const desc = (workDescription || '').toLowerCase();
  
  if (type.includes('new') || desc.includes('new construction') || desc.includes('erect')) {
    return 'newConstruction';
  }
  if (type.includes('alteration') || type.includes('renovation') || desc.includes('remodel') || desc.includes('alteration')) {
    return 'renovation';
  }
  if (type.includes('repair') || desc.includes('repair')) {
    return 'repair';
  }
  if (type.includes('wrecking') || type.includes('demolition') || desc.includes('demolish')) {
    return 'demolition';
  }
  return 'other';
}

function inferConstructionTypeFromPermits(allPermits: BuildingPermit[]): string | null {
  // Prioritize new construction permits, then fall back to all permits
  const newConst = allPermits.filter(p =>
    /new construction|new building|erect/i.test(p.permitType + ' ' + p.workDescription)
  );
  const candidates = newConst.length > 0 ? newConst : allPermits;

  const rules: Array<{ pattern: RegExp; label: string }> = [
    { pattern: /steel\s*frame|structural\s*steel|metal\s*frame/i,        label: 'Steel frame' },
    { pattern: /reinforced\s*concrete|r\.?c\.?\s*frame|concrete\s*frame/i, label: 'Reinforced concrete frame' },
    { pattern: /precast|pre-cast/i,                                        label: 'Precast concrete' },
    { pattern: /concrete\s*block|cmu|concrete\s*masonry/i,                 label: 'Concrete masonry (CMU)' },
    { pattern: /heavy\s*timber|timber\s*frame/i,                           label: 'Heavy timber frame' },
    { pattern: /wood\s*frame|frame\s*construction|balloon\s*frame|platform\s*frame/i, label: 'Wood frame' },
    { pattern: /\bmasonry\b|\bbrick\b|\bblock\b/i,                         label: 'Masonry' },
    { pattern: /pre-?engineered\s*metal|metal\s*building/i,                label: 'Pre-engineered metal building' },
    { pattern: /\bconcrete\b/i,                                             label: 'Concrete' },
  ];

  for (const permit of candidates) {
    const text = (permit.permitType + ' ' + permit.workDescription).trim();
    for (const rule of rules) {
      if (rule.pattern.test(text)) {
        return rule.label;
      }
    }
  }
  return null;
}

const quote = (text: string) => `'${text.replace(/'/g, "''")}'`;
const inList = (texts: string[]) => `(${texts.map(quote).join(',')})`;

/** City files spell a few streets differently from the mailing address, and from each other. */
function streetSpellings(name: string): string[] {
  if (/\bMARTIN L(UTHER)?\.? KING\b/.test(name) || name === 'KING') {
    return ['DR MARTIN L KING JR', 'DR MARTIN LUTHER KING JR', 'DR. MARTIN L KING', 'DR MARTIN L LUTHER KING JR'];
  }
  if (/\bLAKE SHORE$/.test(name)) return ['LAKE SHORE', 'DUSABLE LAKE SHORE', 'JEAN BAPTISTE POINTE DUSABLE LAKE SHORE'];
  if (/^LA ?SALLE$/.test(name)) return ['LA SALLE', 'LASALLE'];
  const mc = name.match(/^MC ?(\w.*)$/);
  if (mc) return [`MC${mc[1]}`, `MC ${mc[1]}`];
  return [name.replace(/^SAINT /, 'ST ')];
}

/** How the City's files write this address. St and Pl of the same name are different streets. */
export function cityAddress(address: string) {
  const parsed = parseAddress(stripCensusUnitArtifact(address).replace(/,?\s+unit\s+[a-z]{1,4}(?!\w*\d)/gi, '').trim());
  if (!parsed) return null;
  const typed = parsed.streetName.match(/^(.+?)\s+(ST|AVE|DR|RD|BLVD|CT|PL|LN|TER|CIR|PKWY|HWY|WAY|PATH|TRL|PLZ)$/);
  const type = typed?.[2] ?? null;
  return { number: parsed.streetNumber, direction: parsed.streetDirection, type, names: streetSpellings(typed?.[1] ?? parsed.streetName) };
}
type CityAddress = NonNullable<ReturnType<typeof cityAddress>>;

const numberAndSide = (at: CityAddress) =>
  `street_number=${quote(at.number)}${at.direction ? ` AND street_direction=${quote(at.direction)}` : ''}`;
/** Violation and hearing files keep the street type in its own column, blank for a few records. */
const typedStreet = (at: CityAddress) =>
  `${numberAndSide(at)} AND street_name IN ${inList(at.names)}${at.type ? ` AND (street_type=${quote(at.type)} OR street_type IS NULL)` : ''}`;
/** The permit file writes the type as part of the name. */
const permitStreet = (at: CityAddress) =>
  `${numberAndSide(at)} AND street_name IN ${inList(at.type ? at.names.flatMap(name => [`${name} ${at.type}`, name]) : at.names)}`;

const PAGE = 5000;
const COUNTY_PERMITS = '6yjf-dfxs', COUNTY_ADDRESSES = '3723-97qp';
async function cityRows(dataset: string, params: Record<string, string>): Promise<any[]> {
  const query = new URLSearchParams({ $limit: String(PAGE), ...params });
  const response = await fetch(`https://${dataset === COUNTY_PERMITS || dataset === COUNTY_ADDRESSES ? 'datacatalog.cookcountyil.gov' : 'data.cityofchicago.org'}/resource/${dataset}.json?${query}`, {
    headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Dataset ${dataset} answered ${response.status}`);
  return response.json() as Promise<any[]>;
}

/** The page asks again as it learns the parcel's other addresses. The first address is only looked up once. */
const recentCityRows = (dataset: string, params: Record<string, string>): Promise<any[]> =>
  recent([dataset, params], () => cityRows(dataset, params));

const PERMIT_COLUMNS = ['id', 'permit_', 'pin_list', 'permit_type', 'work_description', 'issue_date', 'reported_cost', 'permit_status', 'permit_milestone',
  'street_number', 'street_direction', 'street_name', ...Array.from({ length: PERMIT_CONTACTS }, (_, i) => i + 1).flatMap(n => ['type', 'name', 'city', 'state'].map(field => `contact_${n}_${field}`))].join(',');

function readPermit(p: any): BuildingPermit {
  const listed = Array.from({ length: PERMIT_CONTACTS }, (_, i) => i + 1).map(n => ({
    type: String(p[`contact_${n}_type`] || ''), name: String(p[`contact_${n}_name`] || ''),
    city: [p[`contact_${n}_city`], p[`contact_${n}_state`]].filter(Boolean).join(', ') || undefined,
  })).filter(contact => contact.name);
  const ownerName = listed.find(contact => /^(BUILDING OWNER|OWNER|OWNER OCCUPIED)$/i.test(contact.type))?.name ?? null;
  let contacts = listed.filter(contact => permitRole(contact.type));
  if (!contacts.length) {
    const owners = new Set(listed.filter(contact => /OWN/i.test(contact.type)).map(contact => normalizeProName(contact.name)));
    contacts = listed.filter(contact => /APPLICANT$/i.test(contact.type) && !owners.has(normalizeProName(contact.name))).map(contact => ({ ...contact, type: ONLY_APPLICANT }));
  }
  const architect = contacts.find(contact => permitRole(contact.type)!.role.endsWith('Architect'));
  const contractors: ContractorInfo[] = [];
  for (const { name, type } of contacts) {
    const { kind, role } = permitRole(type)!;
    if (kind !== 'contractors' || type === ONLY_APPLICANT) continue;
    // An owner listed as their own general contractor is not a hired one.
    const label = role === 'General Contractor' && ownerName && name.toUpperCase().trim() === ownerName.toUpperCase().trim() ? 'Owner as General Contractor' : role;
    if (!contractors.some(c => c.name === name && c.type === label)) contractors.push({ type: label, name });
  }

  return {
    id: p.id || p.permit_ || '',
    permitNumber: p.permit_ || '',
    permitType: p.permit_type || '',
    workDescription: p.work_description || '',
    issueDate: p.issue_date || '',
    estimatedCost: p.reported_cost ? parseFloat(p.reported_cost) : null,
    status: p.permit_status || '',
    milestone: p.permit_milestone || '',
    streetNumber: p.street_number || '',
    streetDirection: p.street_direction || '',
    streetName: p.street_name || '',
    parcels: (String(p.pin_list ?? '').match(/\d{10}/g) ?? []).filter(pin => !/^0+$/.test(pin)),
    ownerName,
    architectName: architect?.name ?? null,
    architectType: architect ? (/SELF/i.test(architect.type) ? 'Self-Certified' : 'Architect') : null,
    expediterName: contacts.find(contact => permitRole(contact.type)!.kind === 'expediters')?.name ?? null,
    contractors,
    contacts,
  };
}

const readViolation = (v: any): BuildingViolation => ({
  id: v.id || '',
  violationDate: v.violation_date || '',
  violationCode: v.violation_code || '',
  violationDescription: v.violation_description || '',
  violationStatus: v.violation_status || '',
  statusDate: v.violation_status_date || '',
  lastUpdated: v.violation_last_modified_date || '',
  comments: v.violation_inspector_comments || '',
  inspectionStatus: v.inspection_status || '',
  inspectionCategory: v.inspection_category || '',
  bureau: v.department_bureau || '',
  inspectionNumber: v.inspection_number || '',
  streetNumber: v.street_number || '',
  streetDirection: v.street_direction || '',
  streetName: v.street_name || '',
});

const newest = <T>(rows: T[], date: (row: T) => string) => rows.sort((a, b) => date(b).localeCompare(date(a)));
const fiveYearsAgo = () => { const d = new Date(); d.setFullYear(d.getFullYear() - 5); return d.getTime(); };

function summarizePermits(all: BuildingPermit[]): PermitSummary {
  newest(all, p => p.issueDate);
  const cutoff = fiveYearsAgo();
  const permits = all.filter(p => new Date(p.issueDate).getTime() >= cutoff);
  const olderPermits = all.filter(p => !(new Date(p.issueDate).getTime() >= cutoff));
  const cost = (rows: BuildingPermit[]) => rows.reduce((sum, p) => sum + (p.estimatedCost || 0), 0);
  const byType: PermitSummary['byType'] = { newConstruction: 0, renovation: 0, repair: 0, demolition: 0, other: 0 };
  for (const p of permits) byType[categorizePermitType(p.permitType, p.workDescription)]++;
  const years = olderPermits.map(p => new Date(p.issueDate).getFullYear()).filter(y => !isNaN(y));
  const latest = permits[0];
  return {
    totalPermits: permits.length,
    mostRecent: latest ? { date: latest.issueDate, type: latest.permitType || latest.workDescription.substring(0, 50), status: latest.status, cost: latest.estimatedCost } : null,
    byType,
    totalEstimatedCost: cost(permits),
    expiredOrIncomplete: all.filter(p => permitStatus(p).tone === 'stopped').length,
    permits,
    olderPermitsSummary: olderPermits.length ? { count: olderPermits.length, earliestYear: Math.min(...years), latestYear: Math.max(...years), totalEstimatedCost: cost(olderPermits) } : null,
    olderPermits,
    constructionTypeInferred: inferConstructionTypeFromPermits(all),
  };
}

function summarizeViolations(violations: BuildingViolation[]): ViolationSummary {
  newest(violations, v => v.violationDate);
  const cutoff = fiveYearsAgo();
  const statusBreakdown = { open: 0, complied: 0, other: 0 };
  for (const v of violations) statusBreakdown[/^open$/i.test(v.violationStatus) ? 'open' : /^complied$/i.test(v.violationStatus) ? 'complied' : 'other']++;
  return {
    openViolations: statusBreakdown.open,
    totalViolationsLast5Years: violations.filter(v => new Date(v.violationDate).getTime() >= cutoff).length,
    statusBreakdown, violations,
  };
}

/** One record per id across every address, remembering which address it came from. */
async function gather<T extends { id: string }>(addresses: string[], load: (at: CityAddress) => Promise<T[]>) {
  const missed: string[] = [];
  let unreadable = 0;
  const found = await Promise.all(addresses.map(async address => {
    const at = cityAddress(address);
    if (!at) { unreadable++; missed.push(address); return []; }
    try { return (await load(at)).map(row => ({ ...row, sourceAddress: address })); }
    catch (error) { console.error('[permits]', (error as Error).message); missed.push(address); return []; }
  }));
  const seen = new Map<string, T>();
  for (const row of found.flat()) if (!seen.has(row.id)) seen.set(row.id, row);
  const failed = missed.length === addresses.length;
  return { rows: Array.from(seen.values()), missed,
    failure: failed ? (unreadable === addresses.length ? { parseError: true } : { apiError: true }) : {} };
}

const loadPermits = (at: CityAddress) =>
  recentCityRows('ydr8-5enu', { $select: PERMIT_COLUMNS, $where: permitStreet(at) }).then(rows => rows.map(readPermit));
const loadViolations = (at: CityAddress) =>
  recentCityRows('22u3-xenr', {
    $select: 'id,violation_date,violation_code,violation_description,violation_status,violation_status_date,violation_last_modified_date,violation_inspector_comments,inspection_status,inspection_number,inspection_category,department_bureau,street_number,street_direction,street_name',
    $where: typedStreet(at),
  }).then(rows => rows.map(readViolation));

/** The City records a parcel number on about half its permits, always the first ten digits. It finds work
 * filed under another address of the lot. The rest carry none, so the address search is still needed. */
async function permitsByPin(parcels: string[]): Promise<BuildingPermit[]> {
  if (!parcels.length) return [];
  const rows = await recentCityRows('ydr8-5enu', { $select: PERMIT_COLUMNS, $where: parcels.map(pin => `pin_list like ${quote(`%${pin}%`)}`).join(' OR ') });
  return rows.map(readPermit).map(placed);
}

/**
 * Renovation and new-construction permits at several properties, in one question to the City. Found by parcel number and
 * by address, because the City puts a parcel number on only about half. A condo's permits are its building's.
 */
export async function workNear(places: { pin: string; address: string }[], since: string): Promise<Map<string, { type: 'Renovation' | 'New Construction'; date: string; cost: number | null }[]>> {
  const asked = places.map(({ pin, address }) => ({ pin, ten: pin.slice(0, 10), at: address ? cityAddress(address) : null }));
  const either = asked.flatMap(({ ten, at }) => [`pin_list like ${quote(`%${ten}%`)}`, ...(at ? [`(${permitStreet(at)})`] : [])]);
  if (!either.length) return new Map();
  const rows = await cityRows('ydr8-5enu', {
    $select: 'permit_type,issue_date,reported_cost,pin_list,street_number,street_direction,street_name', $order: 'issue_date DESC',
    $where: `issue_date>='${since}' AND (permit_type like '%RENOVATION%' OR permit_type like '%NEW CONSTRUCTION%') AND (${either.join(' OR ')})`,
  });
  return new Map(asked.map(({ pin, ten, at }) => [pin, rows.filter((row) => String(row.pin_list ?? '').replace(/-/g, '').includes(ten)
    || (at && row.street_number === at.number && (!at.direction || row.street_direction === at.direction) && at.names.some((name) => row.street_name === name || row.street_name === `${name} ${at.type}`)))
    .map((row) => ({ type: /NEW CONSTRUCTION/.test(row.permit_type) ? 'New Construction' as const : 'Renovation' as const, date: String(row.issue_date).slice(0, 10), cost: Number(row.reported_cost) > 1 ? Number(row.reported_cost) : null }))]));
}

const parcelNumbers = (pins: string[]) =>
  Array.from(new Set(pins.map(pin => pin.replace(/\D/g, '').slice(0, 10)).filter(pin => pin.length === 10 && !/^0+$/.test(pin)))).sort();

/** The same permit number in both files: the City adds a letter to demolitions, and the county drops the leading 100 on 2020 permits. */
export const permitDigits = (number: string) => { const n = number.replace(/\D/g, ''); return n.length === 6 ? `100${n}` : n; };

/** City permit numbers have nine digits; a few county rows hold something else, such as the cost, and cannot be matched. */
const isPermitNumber = (digits: string) => /^\d{9}$/.test(digits);

/**
 * The Assessor's list of permits, each tied to a parcel the Assessor confirmed (Chicago from 2020). Its "open"
 * and "closed" describe the Assessor's own paperwork, so they are never shown as the permit's status.
 */
async function countyPermits(parcels: string[]): Promise<{ county: any[]; city: BuildingPermit[] }> {
  if (!parcels.length) return { county: [], city: [] };
  const rows = await recentCityRows(COUNTY_PERMITS, {
    $select: 'local_permit_number,date_issued,amount,work_description,property_address,applicant_name',
    $where: `municipality='CITY OF CHICAGO' AND local_permit_number IS NOT NULL AND (${parcels.map(pin => `pin like ${quote(`${pin}%`)}`).join(' OR ')})`,
  });
  const county = Array.from(new Map(rows.filter(row => isPermitNumber(permitDigits(row.local_permit_number))).map(row => [permitDigits(row.local_permit_number), row])).values());
  // The City's own record of the same permits, asked for in parts that fit in one web address.
  const numbers = county.map(row => permitDigits(row.local_permit_number)).sort();
  const parts = Array.from({ length: Math.ceil(numbers.length / 50) }, (_, i) => numbers.slice(i * 50, i * 50 + 50));
  const city = (await Promise.all(parts.map(part => recentCityRows('ydr8-5enu', {
    $select: PERMIT_COLUMNS, $where: `permit_ IN ${inList(part.flatMap(n => [n, `W${n}`, `B${n}`, `ER${n}`]))}`,
  })))).flat().map(readPermit).map(placed);
  return { county, city };
}

const placed = (p: BuildingPermit): BuildingPermit => ({ ...p, sourceAddress: [p.streetNumber, p.streetDirection, p.streetName].join(' ') });

/** One list: every City record once, then the county's record of any permit the City does not have. */
function combinePermits(city: BuildingPermit[], county: any[]): BuildingPermit[] {
  const byId = new Map<string, BuildingPermit>();
  for (const permit of city) if (!byId.has(permit.id)) byId.set(permit.id, permit);
  const inCity = new Set(city.map(p => permitDigits(p.permitNumber)));
  return [...Array.from(byId.values()), ...county.filter(row => !inCity.has(permitDigits(row.local_permit_number))).map(row => ({
    ...readPermit({ id: `county-${permitDigits(row.local_permit_number)}`, permit_: permitDigits(row.local_permit_number), issue_date: row.date_issued,
      work_description: row.work_description, reported_cost: Number(row.amount) > 1 ? row.amount : null,
      contact_1_type: 'APPLICANT', contact_1_name: row.applicant_name }),
    fromCounty: true, sourceAddress: row.property_address || undefined,
  }))];
}

/** The address on the City's record, when it is not the one the report is about. */
function filedElsewhere(row: { streetNumber: string; streetDirection: string; streetName: string }, primary: CityAddress | null) {
  if (!primary || !row.streetNumber) return {};
  const name = row.streetName.toUpperCase();
  const same = row.streetNumber === primary.number && primary.names.some(n => name === n || name === `${n} ${primary.type}`);
  return same ? {} : { filedAt: [row.streetNumber, row.streetDirection, row.streetName].filter(Boolean).join(' ') };
}

/** Every permit the City has published for the address, back to 2006. */
export async function fetchPermitHistory(address: string): Promise<PermitSummary> {
  const { rows, failure } = await gather([address], loadPermits);
  return { ...summarizePermits(rows), ...failure };
}

export interface HearingCase {
  id: string;
  hearingDate: string | null;
  /** The City's own word for how the case stands. Null until one is recorded. */
  disposition: string | null;
  /** As the City lists it. A case repeats its fine on every row, so rows are never added up. */
  fine: { low: number; high: number } | null;
  violationDate: string | null;
  violations: string[];
  /** Each violation's code and date, which the violations file also carries. */
  cited: { code: string; date: string }[];
  sourceAddress?: string;
}

/** A case is one row per violation. */
export function readHearingCases(rows: any[]): HearingCase[] {
  const cases = new Map<string, any[]>();
  for (const row of rows) {
    const id = row.docket_number || row.nov_number;
    if (id) cases.set(id, [...(cases.get(id) ?? []), row]);
  }
  return newest(Array.from(cases, ([id, all]) => {
    const each = Array.from(new Map(all.map(row => [row.id, row])).values());
    const dispositions = Array.from(new Set(each.map(row => row.case_disposition).filter(Boolean)));
    const fines = each.map(row => Number(row.imposed_fine)).filter(n => n > 0);
    const day = (name: string) => newest(each.map(row => String(row[name] ?? '').slice(0, 10)).filter(d => /^(19|20)\d\d-/.test(d)), d => d)[0] ?? null;
    return { id, hearingDate: day('hearing_date'), disposition: dispositions.join(' and ') || null,
      fine: fines.length ? { low: Math.min(...fines), high: Math.max(...fines) } : null, violationDate: day('violation_date'),
      violations: Array.from(new Set(each.map(row => row.violation_description).filter(Boolean))) as string[],
      cited: each.filter(row => row.violation_code && row.violation_date).map(row => ({ code: String(row.violation_code), date: String(row.violation_date).slice(0, 10) })), sourceAddress: each[0].sourceAddress };
  }), c => c.hearingDate ?? c.violationDate ?? '');
}

const loadHearings = (at: CityAddress) =>
  recentCityRows('awqx-tuwv', {
    $select: 'id,docket_number,nov_number,hearing_date,case_disposition,imposed_fine,violation_date,violation_code,violation_description', $where: typedStreet(at),
  });

export interface ScofflawCheck { latestList: string; lists: string[]; caseNumber: string | null }

/** Whether "7000-7010 S SANGAMON ST" or "7000 S SANGAMON ST" covers the address. */
export function scofflawCovers(listed: string | null | undefined, at: CityAddress): boolean {
  const range = (listed ?? '').toUpperCase().match(/^(\d+)(?:\s*-\s*(\d+))?\s+(.+)$/);
  if (!range) return false;
  const [low, number] = [Number(range[1]), Number(at.number)];
  const high = Math.max(low, Number(range[2] ?? low));
  if (number < low || number > high || number % 2 !== low % 2) return false;
  const other = cityAddress(`${range[1]} ${range[3]}`);
  return !!other && other.direction === at.direction && (!other.type || !at.type || other.type === at.type) && other.names.some(name => at.names.includes(name));
}

/** The City publishes this short list twice a year, so the whole list is read once. */
async function checkScofflaws(addresses: string[]): Promise<ScofflawCheck> {
  const rows = await recentCityRows('crg5-4zyp', { $select: 'address,secondary_address,tertiary_address,circuit_court_case_number,building_list_date' });
  if (!rows.length) throw new Error('Scofflaw list came back empty');
  const at = addresses.map(cityAddress).filter((a): a is CityAddress => !!a);
  const mine = newest(rows.filter(row => at.some(a => [row.address, row.secondary_address, row.tertiary_address].some(listed => scofflawCovers(listed, a)))),
    row => row.building_list_date);
  return { latestList: newest(rows.map(row => String(row.building_list_date).slice(0, 10)), d => d)[0],
    lists: Array.from(new Set(mine.map(row => String(row.building_list_date).slice(0, 10)))), caseNumber: mine[0]?.circuit_court_case_number ?? null };
}

/**
 * The parcel number is the control. A permit carrying only another property's number, which the county confirms has its
 * own address, is left out when it was filed at one of the lot's other addresses. Filed at the report's own address it
 * stays and says so, because the City's two fields disagree. A number the county does not know is a typing error.
 */
async function checkParcels(permits: BuildingPermit[], parcels: string[], county: any[]): Promise<BuildingPermit[]> {
  const ours = new Set(parcels), countyHas = new Set(county.map(row => permitDigits(row.local_permit_number)));
  const elsewhere = (p: BuildingPermit) => ours.size > 0 && !!p.parcels?.length && !p.parcels.some(pin => ours.has(pin)) && !countyHas.has(permitDigits(p.permitNumber));
  const others = Array.from(new Set(permits.filter(elsewhere).flatMap(p => p.parcels!))).sort();
  if (!others.length) return permits;
  const rows = await recentCityRows(COUNTY_ADDRESSES, { $select: 'pin10,prop_address_full,max(year) as latest', $group: 'pin10,prop_address_full', $where: `pin10 IN ${inList(others)} AND prop_address_full IS NOT NULL`, $order: 'latest' })
    .catch(error => { console.error('[permit parcels]', error.message); return []; });
  const addressOf = new Map(rows.map(row => [String(row.pin10), String(row.prop_address_full)]));
  return permits.flatMap(p => {
    const pin = elsewhere(p) ? p.parcels!.find(other => addressOf.has(other)) : undefined;
    return !pin ? [p] : p.filedAt ? [] : [{ ...p, otherParcel: { pin: pin.replace(/^(..)(..)(...)(...)$/, '$1-$2-$3-$4'), address: addressOf.get(pin)! } }];
  });
}

/** Permits, violations, hearings and the scofflaw list for every address of the property. Everything is asked for at once. */
export async function fetchBuildingRecords(primaryAddress: string, pins: string[] = [], otherAddresses: Promise<string[]> = Promise.resolve([])) {
  const primary = cityAddress(primaryAddress);
  const parcels = parcelNumbers(pins);
  const orNull = <T>(what: string, work: Promise<T>) => work.catch(error => { console.error(`[${what}]`, error.message); return null; });
  // Neither the parcel searches nor the report's own address wait for the parcel's other addresses.
  const parcelSearches = Promise.all([orNull('permits by PIN', permitsByPin(parcels)), orNull('county permits', countyPermits(parcels))]);
  if (primary) for (const load of [loadPermits, loadViolations, loadHearings]) load(primary).catch(() => {});
  const addresses = Array.from(new Set([primaryAddress, ...await otherAddresses]));
  const [{ permits, byPin, county, allPermits }, violations, hearings, scofflaw] = await Promise.all([
    Promise.all([gather(addresses, loadPermits), parcelSearches]).then(async ([permits, [byPin, county]]) => {
      // Compared with the county only when the City's own lists loaded, so a City outage never makes a permit look county-only.
      const cityComplete = !!byPin && !!county && !permits.missed.length;
      const found = combinePermits([...permits.rows, ...(byPin ?? []), ...(county?.city ?? [])], cityComplete ? county.county : []);
      return { permits, byPin, county, allPermits: await checkParcels(found.map(p => ({ ...p, ...filedElsewhere(p, primary) })), parcels, county?.county ?? []) };
    }),
    gather(addresses, loadViolations), gather(addresses, loadHearings), orNull('scofflaw', checkScofflaws(addresses)),
  ]);
  const missedPermits = [...permits.missed, ...(byPin ? [] : ['this parcel number']), ...(county ? [] : ['the county permit list'])];
  return {
    addresses,
    permits: { ...summarizePermits(allPermits), missedAddresses: missedPermits, ...(allPermits.length ? {} : permits.failure) },
    violations: { ...summarizeViolations(violations.rows.map(v => ({ ...v, ...filedElsewhere(v, primary) }))), missedAddresses: violations.missed, ...violations.failure },
    // Null means it could not be checked, which is not the same as none found.
    hearings: hearings.missed.length ? null : readHearingCases(hearings.rows),
    scofflaw,
  };
}
