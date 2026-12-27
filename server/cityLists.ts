import { CRIME_BY_AREA } from "./crime";
import fs from "fs";
import path from "path";
import * as turf from "@turf/turf";
import { titleCase } from "../shared/professionalRollUp";
import { DATA_DIR, type KeptList, type ListFile } from "./keptLists";
import { ALDER_RECORD } from "./alderRecord";
import { AREA_INDEX } from "./areaIndex";
import { CHILDCARE_PROVIDERS } from "./childcareProviders";
import { CHILDCARE_PRICES } from "./childcarePrices";
import { CHILDCARE_CHILDREN } from "./childcareSupply";
import { COMMUNITY_PROFILE } from "./communityProfile";
import { CONTRACTOR_INDEX } from "./contractorIndex";
import { ELECTIONS } from "./elections";
import { JAMES_BEARD } from "./jamesBeard";
import { LODES } from "./lodes";
import { CITY_MAPS } from "./cityMaps";
import { MAIN_STREETS } from "./mainStreets";
import { NEIGHBORHOOD_BUSINESSES } from "./newBusinesses";
import { NEARBY_PLACES } from "./placesNearby";
import { CPS_SCHOOLS } from "./schoolsNearby";
import { TAX_APPEAL_ATTORNEYS } from "./taxAppealAttorneys";
import { ZIP_LANGUAGES } from "./zipLanguages";

const CITY = "https://data.cityofchicago.org/resource";

async function getJson(url: string, ms = 90_000, tries = 3): Promise<any> {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (res.status >= 500 && tries > 1) {
    await new Promise((done) => setTimeout(done, 3_000));
    return getJson(url, ms, tries - 1);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res.json();
}

// ── Licensed businesses ──────────────────────────────────────────────
// The City's "Business Licenses - Current Active" set: only licenses whose term has not ended.
// The full license set also holds every closed business and every past renewal.
// Categories come from the activity on the license. License names such as "Hotel" and
// "Pet Shop" were retired by the City in 2011 and 2017, so asking for them finds nothing current.
export interface License {
  license_id?: string; account_number?: string; site_number?: string; doing_business_as_name?: string; legal_name?: string;
  address?: string; city?: string; state?: string; zip_code?: string; latitude?: string; longitude?: string;
  community_area_name?: string; neighborhood?: string; license_description?: string; business_activity?: string; license_number?: string;
}
const name = (l: License) => (l.doing_business_as_name || l.legal_name || "").trim();
const does = (l: License, activity: RegExp) => activity.test(l.business_activity ?? "");
const is = (l: License, ...types: string[]) => types.includes(l.license_description ?? "");

const FOOD = "Retail Food Establishment";
const MEALS = /Preparation of Food and Dining on Premises|Sale of Food Prepared Onsite|Expedited Restaurant/i;
const DRINKS = /Preparation and Sale of Coffee|Preparation of Food, Coffee or Drinks/i;
const COFFEE_NAME = /COFFEE|\bCAFE\b|CAFFE|ROASTER|ESPRESSO|STARBUCKS|DUNKIN|CAPPUCCINO|TEA HOUSE/i;
const BREWERY_NAME = /\b(BREWERY|BREWERIES|BREWING|BREWPUB|BREWHOUSE|TAPROOM|DISTILLERY|DISTILLING|DISTILLERS|WINERY|CIDERY|MEADERY)\b/i;
const isCoffee = (l: License) => is(l, FOOD) && (does(l, MEALS) || does(l, DRINKS)) && !BREWERY_NAME.test(name(l))
  && (COFFEE_NAME.test(name(l)) || (/Preparation and Sale of Coffee/i.test(l.business_activity ?? "") && !does(l, MEALS)));

export const BUSINESS_LISTS: Record<string, { min: number; match: (l: License) => boolean }> = {
  "restaurants.json": { min: 2500, match: (l) => is(l, FOOD) && does(l, MEALS) && !isCoffee(l) },
  "coffee_shops.json": { min: 250, match: isCoffee },
  "bars.json": { min: 300, match: (l) => is(l, "Tavern") },
  "liquor_stores.json": { min: 400, match: (l) => is(l, "Package Goods") },
  "nightclubs.json": { min: 40, match: (l) => is(l, "Late Hour") },
  "event_venues.json": { min: 250, match: (l) => is(l, "Public Place of Amusement") },
  "breweries.json": { min: 10, match: (l) => BREWERY_NAME.test(name(l)) && is(l, "Tavern", "Consumption on Premises - Incidental Activity", "Package Goods", "Manufacturing Establishments", FOOD) },
  "hotels.json": { min: 80, match: (l) => does(l, /Hotel - 7 or More Sleeping Rooms/i) },
  "vet_clinics.json": { min: 40, match: (l) => does(l, /Operate a Veterinary Hospital/i) },
  "pet_stores.json": { min: 10, match: (l) => does(l, /Operate a Pet Shop/i) || (does(l, /Animal Treats and Animal Food/i) && !does(l, /Veterinary|Grooming|Boarding|Day Care/i)) },
  "massage_spas.json": { min: 60, match: (l) => does(l, /Full Body Massage/i) },
  "auto_repair_shops.json": { min: 400, match: (l) => does(l, /Motor Vehicle Repair/i) },
  "gas_stations.json": { min: 150, match: (l) => is(l, "Filling Station") },
  "day_care_centers.json": { min: 300, match: (l) => is(l, "Children's Services Facility License") && does(l, /Supervision of, and Care for,? Children/i) },
};

const squash = (s: string | undefined) => (s ?? "").toUpperCase().replace(/\s+/g, " ").trim();
const building = (l: License) => squash(l.address).match(/^\S+ [NSEW] .+? (?:ST|AVE|BLVD|RD|DR|PL|PKWY|CT|TER|HWY|LN|WAY|SQ|PLZ)\b/)?.[0] ?? squash(l.address);

/** Every business list from one download, one row per business at each address. */
export function sortBusinesses(licenses: License[], generatedAt: string): Record<string, ListFile> {
  // A few licenses carry no map position; another license in the same building supplies it.
  const placed = new Map<string, License>();
  for (const l of licenses) if (l.latitude && l.longitude && !placed.has(building(l))) placed.set(building(l), l);
  const files: Record<string, ListFile> = {};
  for (const [file, { min, match }] of Object.entries(BUSINESS_LISTS)) {
    const seen = new Set<string>();
    const locations = licenses.filter(match).flatMap((l) => {
      const spot = l.latitude && l.longitude ? l : placed.get(building(l));
      const id = `${squash(name(l))}|${squash(l.address)}`;
      if (!spot || seen.has(id)) return [];
      seen.add(id);
      return [{
        id: l.license_id ?? "", name: name(l), address: squash(l.address), city: "CHICAGO", state: "IL", zip: (l.zip_code ?? spot.zip_code ?? "").slice(0, 5),
        latitude: Number(spot.latitude), longitude: Number(spot.longitude), licenseNumber: l.license_number ?? "", licenseDescription: l.license_description ?? "",
        communityArea: squash(l.community_area_name ?? spot.community_area_name), neighborhood: l.neighborhood ?? spot.neighborhood ?? "",
      }];
    });
    if (locations.length < min) throw new Error(`${file}: only ${locations.length} licenses, expected at least ${min}`);
    files[file] = file === "gas_stations.json"
      ? { generatedAt, totalLocations: locations.length, stations: locations }
      : { generatedAt, totalLocations: locations.length, locations };
  }
  return files;
}

async function buildBusinesses(): Promise<Record<string, ListFile>> {
  const page = 50_000;
  const rows: License[] = [];
  for (;;) {
    const next: License[] = await getJson(`${CITY}/uupf-x98q.json?${new URLSearchParams({
      $where: "city='CHICAGO' AND license_status='AAI'", $order: "license_id", $limit: String(page), $offset: String(rows.length),
      $select: "license_id,doing_business_as_name,legal_name,address,zip_code,latitude,longitude,community_area_name,neighborhood,license_description,business_activity,license_number",
    })}`);
    rows.push(...next);
    if (next.length < page) break;
  }
  if (rows.length < 30_000) throw new Error(`the City returned only ${rows.length} active licenses`);
  return sortBusinesses(rows, new Date().toISOString());
}

// ── Grocery stores ───────────────────────────────────────────────────
// USDA's list of stores authorized to accept SNAP, updated about every two weeks. The City's own
// grocery lists stopped in 2013 and 2020 and still name chains that closed.
const SNAP = "https://services1.arcgis.com/RLQu0rK7h4kbsBq5/arcgis/rest/services/snap_retailer_location_data/FeatureServer/0/query";

export function sortGroceries(rows: any[], areas: any, generatedAt: string): Record<string, ListFile> {
  const seen = new Set<string>();
  const stores = rows.flatMap((r) => {
    const storeName = String(r.Store_Name ?? "").replace(/\s+/g, " ").trim();
    const address = [r.Store_Street_Address, r.Additonal_Address].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    const id = `${storeName}|${address}`.toUpperCase();
    const [latitude, longitude] = [Number(r.Latitude), Number(r.Longitude)];
    if (!storeName || !latitude || !longitude || seen.has(id)) return [];
    seen.add(id);
    const area = areas.features.find((f: any) => turf.booleanPointInPolygon([longitude, latitude], f));
    return [{
      id: `snap-${r.Record_ID}`, name: storeName, address, city: "Chicago", state: "IL", zip: String(r.Zip_Code ?? "").slice(0, 5), latitude, longitude,
      communityArea: area ? String(area.properties.community).toUpperCase() : null, communityAreaNumber: area ? Number(area.properties.area_numbe) || null : null,
      storeType: r.Store_Type as string, squareFeet: null, isNewStore: false,
    }];
  });
  if (stores.length < 300) throw new Error(`only ${stores.length} grocery stores`);
  const byZip: Record<string, any> = {}, byArea: Record<string, any> = {};
  for (const s of stores) {
    const row = { name: s.name, address: s.address, squareFeet: null, storeType: s.storeType };
    if (s.zip) (byZip[s.zip] ??= { zip: s.zip, storeCount: 0, stores: [] }).stores.push(row);
    if (s.communityArea) (byArea[s.communityArea] ??= { communityArea: s.communityArea, communityAreaNumber: s.communityAreaNumber, storeCount: 0, stores: [] }).stores.push(row);
  }
  for (const group of [...Object.values(byZip), ...Object.values(byArea)]) group.storeCount = group.stores.length;
  return {
    "grocery_stores.json": { generatedAt, totalStores: stores.length, stores },
    "grocery_by_zip.json": { generatedAt, totalZips: Object.keys(byZip).length, data: byZip },
    "grocery_by_community_area.json": { generatedAt, totalCommunityAreas: Object.keys(byArea).length, data: byArea },
  };
}

async function buildGroceries(): Promise<Record<string, ListFile>> {
  const rows: any[] = [];
  for (;;) {
    const page = await getJson(`${SNAP}?${new URLSearchParams({
      where: "State='IL' AND UPPER(City)='CHICAGO' AND Store_Type IN ('Supermarket','Super Store','Grocery Store')",
      outFields: "Record_ID,Store_Name,Store_Street_Address,Additonal_Address,Zip_Code,Store_Type,Latitude,Longitude,ObjectId",
      orderByFields: "ObjectId", resultOffset: String(rows.length), returnGeometry: "false", f: "json",
    })}`, 45_000);
    if (page.error || !Array.isArray(page.features)) throw new Error(page.error?.message ?? "USDA store list unavailable");
    rows.push(...page.features.map((f: any) => f.attributes));
    if (!page.exceededTransferLimit || !page.features.length) break;
  }
  return sortGroceries(rows, JSON.parse(fs.readFileSync(path.join(DATA_DIR, "chicago_community_areas.geojson"), "utf8")), new Date().toISOString());
}

// ── Cannabis dispensaries ────────────────────────────────────────────
// The State's license list is a PDF replaced in place about once a month.
const CANNABIS_PDF = "https://idfpr.illinois.gov/content/dam/soi/en/web/idfpr/forms/cannabis/all-cannabis-licenses.pdf";
export interface Placed { x: number; y: number; text: string }

/** Text of one column, line by line. The PDF splits words and numbers into pieces, so a line is joined exactly as printed. */
function columnLines(items: Placed[], from: number, to: number): Array<{ y: number; text: string }> {
  const lines: Array<{ y: number; parts: Placed[] }> = [];
  for (const i of items.filter((p) => p.x >= from && p.x < to && p.text)) {
    const line = lines.find((l) => Math.abs(l.y - i.y) < 3);
    if (line) line.parts.push(i); else lines.push({ y: i.y, parts: [i] });
  }
  return lines.sort((a, b) => b.y - a.y).map((l) => ({ y: l.y, text: l.parts.sort((a, b) => a.x - b.x).map((p) => p.text).join("").trim() })).filter((l) => l.text);
}

/** Rows of one page of the table: each issue date marks a row, and the text nearest to it belongs to it. */
export function dispensaryRows(items: Placed[]): Array<{ holder: string; name: string; address: string; zip: string; phone: string; credential: string }> {
  const rows = columnLines(items, 380, 470).filter((l) => /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(l.text)).map((l) => ({ y: l.y, parts: [] as Placed[] }));
  if (!rows.length) return [];
  for (const i of items) {
    const row = rows.reduce((best, r) => (Math.abs(r.y - i.y) < Math.abs(best.y - i.y) ? r : best));
    if (Math.abs(row.y - i.y) < 40) row.parts.push(i);
  }
  const text = (parts: Placed[], from: number, to: number) => columnLines(parts, from, to).map((l) => l.text).join(" ").replace(/\s+/g, " ").trim();
  return rows.flatMap(({ parts }) => {
    // The State leaves out "IL" or writes "IL." on some rows.
    const place = text(parts, 240, 390).match(/^(.*?),?\s*\b(?:(?:IL|Illinois)\b)?\.?,?\s*(\d{4,5})(?:\s*-\s*\d{4})?\s*(\(?\d{3}\).*)?$/i);
    const credential = text(parts, 470, 700).replace(/\s+/g, "").match(/\d{3}[.-]\d{5,7}-?AUDO/)?.[0];
    return place && credential ? [{ holder: text(parts, 0, 135), name: text(parts, 135, 240), address: place[1], zip: place[2], phone: place[3] ?? "", credential }] : [];
  });
}

export function sortDispensaries(pages: Placed[][], generatedAt: string): Record<string, ListFile> {
  const text = pages.map((p) => p.map((i) => i.text).join("")).join(" ");
  const expected = Number(text.match(/Total Number of\s*Active Adult Use Dispensing Organization Licenses\s*:\s*(\d+)/)?.[1]);
  const updated = text.match(/Updated:\s*([A-Z][a-z]+ \d{1,2}, \d{4})/)?.[1] ?? null;
  const rows = pages.flatMap(dispensaryRows);
  if (!expected || rows.length < expected * 0.97 || rows.length > expected * 1.03) throw new Error(`read ${rows.length} of ${expected || "?"} dispensaries`);
  const byZip: Record<string, { count: number; locations: any[] }> = {};
  let totalCount = 0;
  for (const r of rows) {
    const street = r.address.match(/^(.*?),?\s+Chicago,?$/i)?.[1];
    if (!street) continue;
    totalCount++;
    const group = (byZip[r.zip] ??= { count: 0, locations: [] });
    group.locations.push({ name: r.name || r.holder, address: street, city: "Chicago", state: "IL", zip: r.zip, phone: r.phone, licenseHolder: r.holder });
    group.count++;
  }
  if (totalCount < 20) throw new Error(`only ${totalCount} Chicago dispensaries`);
  return { "cannabis_dispensaries.json": { generatedAt, listDated: updated, totalCount, source: "Illinois Department of Financial and Professional Regulation", sourceUrl: CANNABIS_PDF, byZip } };
}

async function buildDispensaries(): Promise<Record<string, ListFile>> {
  const res = await fetch(CANNABIS_PDF, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from idfpr.illinois.gov`);
  const { PDFParse } = await import("pdf-parse") as any;
  const parser = new PDFParse({ data: Buffer.from(await res.arrayBuffer()) });
  try {
    const doc = await parser.load();
    const pages: Placed[][] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      pages.push(items.filter((i: any) => typeof i.str === "string").map((i: any) => ({ x: i.transform[4], y: i.transform[5], text: i.str })));
    }
    return sortDispensaries(pages, new Date().toISOString());
  } finally { await parser.destroy?.(); }
}

// ── EV chargers ──────────────────────────────────────────────────────
async function buildChargers(): Promise<Record<string, ListFile>> {
  const rows: any[] = await getJson(`${CITY}/fi3z-jc3f.json?${new URLSearchParams({ $limit: "5000", $where: "fuel_type_code='ELEC' AND status_code='E'" })}`, 45_000);
  const ports = (value: unknown) => (value ? parseInt(String(value), 10) : null);
  const stations = rows.filter((r) => r.latitude && r.longitude).map((r) => ({
    id: r.id || r.station_id || "", name: (r.station_name || "").trim(), address: (r.street_address || "").trim(), city: r.city || "Chicago", state: r.state || "IL",
    zip: (r.zip || "").slice(0, 5), latitude: parseFloat(r.latitude), longitude: parseFloat(r.longitude), phone: r.station_phone || "", accessDays: r.access_days_time || "",
    evNetwork: r.ev_network || "Non-Networked", evLevel2Count: ports(r.ev_level2_evse_num), dcFastCount: ports(r.ev_dc_fast_count),
  }));
  if (stations.length < 150) throw new Error(`only ${stations.length} chargers`);
  return { "ev_stations.json": { generatedAt: new Date().toISOString(), totalStations: stations.length, stations } };
}

// ── Michelin Guide ───────────────────────────────────────────────────
// Michelin offers no download. This open copy of its guide is rebuilt about monthly, and every row
// links to the restaurant's own page on guide.michelin.com. Only names, places and awards are used.
const MICHELIN = "https://raw.githubusercontent.com/ngshiheng/michelin-my-maps/main/data/michelin_my_maps.csv";

export function sortMichelin(rows: Record<string, string>[], areas: any, generatedAt: string): Record<string, ListFile> {
  const restaurants = rows.filter((r) => r.Location === "Chicago, IL, USA").map((r) => {
    const [lat, lon] = [Number(r.Latitude), Number(r.Longitude)];
    const area = areas.features.find((f: any) => turf.booleanPointInPolygon([lon, lat], f));
    return {
      name: r.Name, address: r.Address.split(",")[0].trim(), zip: r.Address.match(/\b606\d\d\b/)?.[0] ?? "", rating: r.Award.replace("Selected Restaurants", "Selected"),
      cuisine: r.Cuisine, price: r.Price, neighborhood: area ? titleCase(area.properties.community) : "", lat, lon, url: r.Url,
      googleUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.Name}, ${r.Address}`)}`,
    };
  }).filter((r) => r.lat && r.lon && r.url?.startsWith("https://guide.michelin.com/"));
  if (restaurants.length < 60 || !restaurants.some((r) => /Star/.test(r.rating))) throw new Error(`only ${restaurants.length} Chicago restaurants in the Michelin list`);
  return { "michelin.json": { generatedAt, restaurants } };
}

async function buildMichelin(): Promise<Record<string, ListFile>> {
  const res = await fetch(MICHELIN, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`Michelin list HTTP ${res.status}`);
  const { parseCsv } = await import("./airbnbStats");
  return sortMichelin(parseCsv(await res.text()), JSON.parse(fs.readFileSync(path.join(DATA_DIR, "chicago_community_areas.geojson"), "utf8")), new Date().toISOString());
}

// ── Alderpeople ──────────────────────────────────────────────────────
export function sortAlderpeople(rows: any[], generatedAt: string): Record<string, ListFile> {
  const wards: Record<string, unknown> = {};
  for (const r of rows) {
    // "La Spata, Daniel" or "Cardona, Jr., Felix"
    const parts = String(r.alderman ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!r.ward || !parts.length || /vacant/i.test(parts[0])) continue; // a vacant seat has no name to show
    const first = parts.length > 1 ? parts.pop()! : "";
    wards[r.ward] = {
      name: `${first} ${parts.join(", ")}`.trim(), phone: r.ward_phone, email: r.email,
      wardOffice: r.address ? [r.address, r.city, r.state, r.zipcode].filter(Boolean).join(", ") : undefined,
      website: r.website?.url, cityHallAddress: r.city_hall_address, cityHallPhone: r.city_hall_phone,
    };
  }
  if (rows.length !== 50 || Object.keys(wards).length < 45) throw new Error(`the City listed ${Object.keys(wards).length} of 50 wards`);
  return { "aldermen.json": { generatedAt, wards } };
}

// ── Metra, all lines together ────────────────────────────────────────
// Metra reports its monthly trips to the Federal Transit Administration. This is the only Metra
// count a program may collect: Metra's own site and the regional data hub refuse automated visits.
export function sortMetra(rows: any[], generatedAt: string): Record<string, ListFile> {
  const months: Record<string, number> = {};
  for (const r of rows) {
    const month = String(r.date ?? "").slice(0, 7), trips = Number(r.upt);
    if (month && trips > 0) months[month] = (months[month] ?? 0) + trips;
  }
  if (Object.keys(months).length < 24) throw new Error("too few months of Metra trips");
  return { "metra_system_ridership.json": { generatedAt, months } };
}

// ── SBA loan files ───────────────────────────────────────────────────
// The SBA renames its loan files every quarter, so the current names are read from its page.
async function buildSbaLinks(): Promise<Record<string, ListFile>> {
  const existing = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "sba_config.json"), "utf8"));
  const res = await fetch(existing.datasetPage || "https://data.sba.gov/dataset/7a-504-foia", { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from data.sba.gov`);
  return { "sba_config.json": { ...existing, ...sbaLinks(await res.text()), generatedAt: new Date().toISOString(), updatedAt: new Date().toISOString() } };
}
export function sbaLinks(html: string): { csv7a: string; csv504: string } {
  const csv7a = html.match(/https:\/\/data\.sba\.gov\/[^"']*FOIA[_-]7a[_-]FY2020[_-]Present[^"']*\.csv/i)?.[0];
  const csv504 = html.match(/https:\/\/data\.sba\.gov\/[^"']*FOIA[_-]504[_-]FY2010[_-]Present[^"']*\.csv/i)?.[0];
  if (!csv7a || !csv504) throw new Error("the SBA page no longer lists both loan files");
  return { csv7a, csv504 };
}

export const CITY_LISTS: KeptList[] = [
  ...CITY_MAPS,
  { key: "businesses-v1", files: Object.keys(BUSINESS_LISTS), days: 14, build: buildBusinesses },
  { key: "groceries-v1", files: ["grocery_stores.json", "grocery_by_zip.json", "grocery_by_community_area.json"], days: 14, build: buildGroceries },
  { key: "dispensaries-v1", files: ["cannabis_dispensaries.json"], days: 14, build: buildDispensaries },
  { key: "chargers-v1", files: ["ev_stations.json"], days: 14, build: buildChargers },
  {
    key: "alderpeople-v1", files: ["aldermen.json"], days: 14,
    build: async () => sortAlderpeople(await getJson(`${CITY}/htai-wnw4.json?$limit=60`, 30_000), new Date().toISOString()),
  },
  {
    key: "metra-system-v1", files: ["metra_system_ridership.json"], days: 14,
    build: async () => sortMetra(await getJson(`https://data.transportation.gov/resource/8bui-9xvu.json?${new URLSearchParams({
      $select: "date,upt", $where: "ntd_id='50118' AND mode='CR'", $order: "date DESC", $limit: "2000",
    })}`, 60_000), new Date().toISOString()),
  },
  { key: "sba-links-v1", files: ["sba_config.json"], days: 7, build: buildSbaLinks },
  TAX_APPEAL_ATTORNEYS,
  CONTRACTOR_INDEX,
  ALDER_RECORD,
  COMMUNITY_PROFILE,
  ZIP_LANGUAGES,
  LODES,
  MAIN_STREETS,
  NEIGHBORHOOD_BUSINESSES,
  NEARBY_PLACES,
  AREA_INDEX,
  CRIME_BY_AREA,
  CPS_SCHOOLS,
  CHILDCARE_CHILDREN, CHILDCARE_PRICES, CHILDCARE_PROVIDERS,
  ELECTIONS,
  { key: "michelin-v1", files: ["michelin.json"], days: 14, build: buildMichelin },
  JAMES_BEARD,
];
