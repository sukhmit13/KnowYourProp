import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { listingSearch, mapsSearch } from "@shared/mapLink";
import { UPDATE_NOTES } from "@shared/updateNotes";
import { districtIntro } from "@shared/lotRules";
import { PostedPrices } from "../PostedPrice";
import { StationRiders } from "./StationRiders";
import { TitleCompanies } from "./TitleCompanies";
import { SECTION_META } from "./sectionRegistry";

(globalThis as any).React = React;
const html = (el: React.ReactElement) => renderToStaticMarkup(el);

test("map and listing links name the place and the city once", () => {
  assert.equal(decodeURIComponent(mapsSearch("Sample Cafe", "100 N Sample St, Chicago, IL 60600")).split("query=")[1], "Sample Cafe, 100 N Sample St, Chicago, IL");
  assert.match(decodeURIComponent(listingSearch("100 N Sample St, Chicago, IL 60600", "for rent")), /"100 N Sample St" Chicago for rent$/);
});

test("title companies are named with a link, and silence is explained", () => {
  assert.match(html(<TitleCompanies sales={[]} />), /None on record/);
  const named = html(<TitleCompanies sales={[{ saleDate: "2020-05-01", closing: { company: "Sample Title", escrow: "20-1" } as any }]} />);
  assert.match(named, /google\.com\/maps[^"]*Sample%20Title/);
  assert.match(html(<TitleCompanies sales={[{ saleDate: "2020-05-01", closing: { escrow: "20-1" } as any }]} />), /does not name one/);
});

test("nearby daycare prices say when there are none and never claim an unfinished check", () => {
  const center = (status: string) => ({ name: "Sample Care", address: "1 Sample St", status, prices: [] }) as any;
  const posted = (status: string) => ({ centers: [center(status)], most: 10, miles: 1 }) as any;
  assert.match(html(<PostedPrices posted={posted("none")} />), /None of the 1 closest centers/);
  assert.match(html(<PostedPrices posted={posted("checking")} />), /Checking the closest/);
  assert.match(html(<PostedPrices failed />), /could not be checked/);
});

test("every station gets its riders and rank", () => {
  const stops = [1, 2, 3].map((i) => ({ stopName: `Stop ${i}`, stationId: `${i}`, distance: i, routes: ["Blue"] }));
  const stations = stops.map((s, i) => ({ stationId: s.stationId, latest: { weekday: 1000 * (i + 1), saturday: 5, sunday: 4 }, weekdayRank: 9 - i, totalStationsRanked: 143, trendPct: 5, since2019Pct: -30 }));
  const page = html(<StationRiders stops={stops} stations={stations} month="October 2026" />);
  assert.equal(page.match(/of 143/g)?.length, 3);
  assert.match(page, /3,000/);
  assert.match(page, /-30%/);
});

test("every bus route gets its riders and rank, named as a route", () => {
  const stops = [1, 2, 3].map((i) => ({ stopName: `${i} Sample`, stationId: `${i}`, distance: i, routes: [`Sample & ${i}`] }));
  const stations = stops.map((s, i) => ({ stationId: s.stationId, latest: { weekday: 1000 * (i + 1), saturday: 5, sunday: 4 }, weekdayRank: 9 - i, totalStationsRanked: 127, trendPct: 5, since2019Pct: -30 }));
  const page = html(<StationRiders kind="route" stops={stops} stations={stations} month="October 2026" />);
  assert.equal(page.match(/of 127/g)?.length, 3);
  assert.match(page, /Riders on the whole route/);
  assert.match(page, /CTA%20bus%20stop|CTA\+bus\+stop/);
});

test("a district is introduced only where the lot is in one", () => {
  assert.equal(districtIntro(undefined as any), null);
});

test("every section says how often it updates", () => {
  for (const id of Object.keys(SECTION_META)) assert.ok(UPDATE_NOTES[id] || ["historic", "entCulture"].includes(id), id);
});
