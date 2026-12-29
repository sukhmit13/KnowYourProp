import { askCounty } from './askCounty';
import { getShared, putShared, watched } from './sharedCache';
import { classCode } from '@shared/assessorClasses';
import { cardUnits, commercialUnits, residentialUnits, type CountyBuilding, type CountyUnits } from '@shared/propertyUnits';

const COUNTY = 'https://datacatalog.cookcountyil.gov/resource';
const DAYS = 14;
type Row = Record<string, any>;

/** Everything the Assessor records about what stands on one parcel. Read once and shared by the whole report. */
export interface AssessorBuilding {
  propertyClass: string | null;
  taxYear: number | null;
  buildings: CountyBuilding[];
  units: CountyUnits | null;
  /** The main building's own record; its size, rooms and baths cover every building. */
  characteristics: Row | null;
  commercial: Row | null;
  /** Other lots the county ties to the same building. */
  lots: Array<{ pin: string; landSf: number | null }>;
  answered: boolean;
}

const number = (value: unknown): number | null => {
  const n = parseFloat(String(value ?? ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const whole = (value: unknown) => { const n = number(value); return n === null ? null : Math.floor(n); };
const text = (value: unknown) => (typeof value === 'string' && value && value !== 'None' ? value : undefined);
const yearOf = (row: Row | undefined | null) => (row ? parseInt(row.year, 10) || null : null);
const dashed = (pin: string) => pin.replace(/(\d{2})(\d{2})(\d{3})(\d{3})(\d{4})/, '$1-$2-$3-$4-$5');
const compact = (row: Row) => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined && value !== null));

async function rows(dataset: string, query: Record<string, string>): Promise<Row[]> {
  const response = await askCounty(`${COUNTY}/${dataset}.json?${new URLSearchParams(query)}`);
  const data = response.ok ? await response.json() : [];
  return Array.isArray(data) ? data : [];
}

const describe = (card: Row): CountyBuilding => ({
  propertyClass: classCode(card.class) || null, ...cardUnits(card), squareFeet: whole(card.char_bldg_sf), yearBuilt: whole(card.char_yrblt),
  type: text(card.char_type_resd) ?? null, bedrooms: whole(card.char_beds), fullBaths: whole(card.char_fbath), halfBaths: whole(card.char_hbath),
});

function residential(cards: Row[], buildings: CountyBuilding[]): Row {
  const main = cards[0];
  const total = (field: string) => cards.reduce((sum, card) => sum + (number(card[field]) ?? 0), 0) || undefined;
  return compact({
    yearBuilt: whole(main.char_yrblt), buildingSf: total('char_bldg_sf'), landSf: whole(main.char_land_sf),
    bedrooms: total('char_beds'), rooms: total('char_rooms'), fullBaths: total('char_fbath'), halfBaths: total('char_hbath'), fireplaces: total('char_frpl'),
    buildingType: text(main.char_type_resd), constructionQuality: text(main.char_cnst_qlty), use: text(main.char_use),
    garageSize: main.char_gar1_size === '0 cars' ? undefined : text(main.char_gar1_size), garageConstruction: text(main.char_gar1_cnst),
    // Said out loud, so an empty field is never read as "no garage".
    noGarage: main.char_gar1_size === '0 cars' && cards.every((card) => !text(card.char_gar1_size) || card.char_gar1_size === '0 cars') ? true : undefined,
    garageAttached: main.char_gar1_att === 'Yes' ? true : undefined,
    basement: text(main.char_bsmt), basementFinish: main.char_bsmt_fin === 'Unfinished' ? undefined : text(main.char_bsmt_fin),
    atticType: text(main.char_attic_type), atticFinish: text(main.char_attic_fnsh),
    exteriorWall: text(main.char_ext_wall), roofConstruction: text(main.char_roof_cnst), heating: text(main.char_heat),
    airConditioning: main.char_air === 'No Central A/C' ? undefined : text(main.char_air),
    repairCondition: text(main.char_repair_cnd), porch: text(main.char_porch),
    propertyClass: main.class, assessmentYear: main.year, buildingCount: buildings.length,
  });
}

function condominium(row: Row): Row {
  const yes = (value: unknown) => (value === true || value === 'true' ? true : undefined);
  const parcels = whole(row.char_building_pins);
  const other = whole(row.char_building_non_units);
  return compact({
    isCondo: true, use: 'Condominium', yearBuilt: whole(row.char_yrblt), buildingSf: whole(row.char_building_sf), unitSf: whole(row.char_unit_sf),
    landSf: whole(row.char_land_sf), bedrooms: whole(row.char_bedrooms), fullBaths: whole(row.char_full_baths), halfBaths: whole(row.char_half_baths),
    // The county's building total counts parking and storage parcels too.
    buildingUnits: parcels === null ? undefined : parcels - (other ?? 0), nonLivingParcels: other,
    prorationRate: number(row.tieback_proration_rate), tiebackKeyPin: row.tieback_key_pin,
    isParkingSpace: yes(row.is_parking_space), isCommonArea: yes(row.is_common_area), isMixedUse: yes(row.bldg_is_mixed_use),
    propertyClass: row.class, assessmentYear: row.year,
  });
}

/** The newest valuation, with size, land and age taken from the newest year that has them. */
export function commercialRecord(found: Row[]): Row | null {
  const newest = found[0];
  if (!newest) return null;
  const latest = (field: string) => number(found.find(row => number(row[field]) !== null)?.[field]) ?? undefined;
  const amount = (field: string) => number(newest[field]) ?? undefined;
  const withUnits = found.find(row => number(row.tot_units) || number(row._1brunits) || number(row._2brunits) || number(row._3brunits) || number(row.studiounits)) ?? newest;
  return compact({
    keypin: newest.keypin, pins: newest.pins, address: newest.address, assessmentYear: newest.year, township: newest.township, taxDistrict: newest.taxdist,
    // 2025 on names the use as "4:HOTELS-FULL SERVICE".
    propertyTypeUse: newest.property_type_use ?? newest.subclass2?.replace(/^\d+:\s*/, ''), sheet: newest.sheet,
    classEstimate: newest.class_es, investmentRating: newest.investmentrating,
    bldgSf: latest('bldgsf'), landSf: latest('landsf'), yearBuilt: latest('yearbuilt'), stories: latest('stories'),
    marketValue: amount('finalmarketvalue'), marketValuePerSf: amount('finalmarketvalue_sf'), marketValuePerUnit: amount('finalmarketvalue_unit'),
    noi: amount('noi'), egi: amount('egi'), pgi: amount('pgi'), expenseRatio: amount('exp'), totalExpenses: amount('totalexp'),
    capRate: amount('caprate'), vacancyRate: amount('vacancy'), adjustedRentPerSf: amount('adj_rent_sf'),
    commercialSf: amount('aprx_comm_sf'), excessLandArea: amount('excesslandarea'), excessLandValue: amount('excesslandval'),
    totalUnits: number(withUnits.tot_units), studioUnits: number(withUnits.studiounits), oneBrUnits: number(withUnits._1brunits),
    twoBrUnits: number(withUnits._2brunits), threeBrUnits: number(withUnits._3brunits), fourBrUnits: number(withUnits._4brunits),
    unitsYear: yearOf(withUnits), countyUnits: commercialUnits(withUnits, withUnits.property_type_use ?? withUnits.subclass2 ?? null, yearOf(withUnits)),
  });
}

/** Turns the county's rows into one answer. Old rows for a building that is gone or converted are left out. */
export function buildingFrom(found: { cards: Row[]; condo: Row[]; commercial: Row[]; assessed: Row[] }): Omit<AssessorBuilding, 'answered' | 'lots'> {
  const assessedYear = yearOf(found.assessed[0]);
  const cardYear = yearOf(found.cards[0]);
  const condoYear = yearOf(found.condo[0]);
  const latest = Math.max(assessedYear ?? 0, cardYear ?? 0, condoYear ?? 0);
  const current = (year: number | null) => year !== null && year >= latest - 1;
  const inYear = (year: number | null) => found.cards.filter(card => yearOf(card) === year).sort((a, b) => Number(a.card) - Number(b.card));

  const isCondo = current(condoYear) && condoYear! >= (cardYear ?? 0);
  const cards = !isCondo && current(cardYear) ? inYear(cardYear) : [];
  const buildings = cards.map(describe);
  // The Assessor values commercial property every three years, so an older one describes a former use.
  const commercialYear = yearOf(found.commercial[0]);
  const commercial = cards.length && commercialYear !== null && commercialYear < cardYear! - 3 ? null : commercialRecord(found.commercial);

  let units: CountyUnits | null = null;
  if (isCondo) {
    const row = found.condo[0];
    const home = !(row.is_parking_space === true || row.is_parking_space === 'true' || row.is_common_area === true || row.is_common_area === 'true');
    units = { dwellings: home ? 1 : null, commercial: null, year: condoYear, from: 'condo' };
  } else if (cards.length) {
    units = residentialUnits(buildings, cardYear);
    for (const year of Array.from(new Set(found.cards.map(yearOf))).filter((y): y is number => y !== null && y < cardYear! && y >= cardYear! - 5)) {
      const before = residentialUnits(inYear(year).map(describe), year).dwellings;
      if (before !== null && before !== units.dwellings) { units.previous = { dwellings: before, year }; break; }
    }
  } else units = commercial?.countyUnits ?? null;

  return {
    propertyClass: isCondo ? found.condo[0].class ?? null : cards[0]?.class ?? found.assessed[0]?.class ?? null,
    taxYear: isCondo ? condoYear : cards.length ? cardYear : assessedYear,
    buildings, units, commercial,
    characteristics: isCondo ? condominium(found.condo[0]) : cards.length ? residential(cards, buildings) : null,
  };
}

async function read(pin: string): Promise<AssessorBuilding> {
  const { value, allAnswered } = await watched(async () => {
    const newest = { pin, $order: 'year DESC', $limit: '1' };
    const [cards, condo, commercial, assessed] = await Promise.all([
      rows('x54s-btds', { pin, $order: 'year DESC, card ASC', $limit: '60' }),
      rows('3r7i-mrz4', newest),
      // By parcel number, never by address: this also finds buildings filed under another lot or street number.
      rows('csik-bsws', { $where: `keypin='${dashed(pin)}' OR pins like '%${dashed(pin)}%'`, $order: 'year DESC', $limit: '6' }),
      rows('uzyt-m557', { ...newest, $select: 'year,class' }),
    ]);
    const building = buildingFrom({ cards, condo, commercial, assessed });
    // One building across several lots is filed under one key lot, in the county's own record.
    const key = building.buildings.length ? cards[0].tieback_key_pin : null;
    const lots = key ? await rows('x54s-btds', { tieback_key_pin: key, year: cards[0].year, $select: 'pin,char_land_sf', $limit: '20' }) : [];
    return { ...building, lots: lots.filter((lot, i) => lots.findIndex(other => other.pin === lot.pin) === i).map(lot => ({ pin: lot.pin, landSf: whole(lot.char_land_sf) })) };
  });
  return { ...value, lots: value.lots.length > 1 ? value.lots : [], answered: allAnswered };
}

const lookups = new Map<string, { work: Promise<AssessorBuilding>; until: number }>();

/**
 * Complete answers are saved for every user. An incomplete one is reused for five minutes, as the
 * page asks every few seconds while a tax bill loads.
 */
export function assessorBuilding(pinInput: string, refresh = false): Promise<AssessorBuilding> {
  const pin = pinInput.replace(/\D/g, '').padEnd(14, '0');
  const current = lookups.get(pin);
  if (current && current.until > Date.now() && !refresh) return current.work;
  const entry = { work: null as unknown as Promise<AssessorBuilding>, until: Infinity };
  entry.work = (async () => {
    const saved = refresh ? null : await getShared<AssessorBuilding>('assessor-parcel', pin, DAYS);
    if (saved) return saved.body;
    const building = await read(pin);
    if (building.answered) await putShared('assessor-parcel', pin, building);
    return building;
  })();
  lookups.set(pin, entry);
  entry.work.then(() => {
    entry.until = Date.now() + 5 * 60 * 1000;
    if (lookups.size > 500) lookups.forEach((value, name) => { if (value.until <= Date.now()) lookups.delete(name); });
  }, () => { if (lookups.get(pin) === entry) lookups.delete(pin); });
  return entry.work;
}
