import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { NewsReport, ReportStory } from "@shared/newsReport";
import { InTheNewsSection } from "./InTheNewsSection";

const story = (over: Partial<ReportStory> = {}): ReportStory => ({ headline: "A cafe opened", summary: "It serves coffee.", kind: "food", status: "open", date: "2026-07-01", address: "1819 W Division St", homes: null, sources: [{ name: "x", url: "https://chicago.eater.com/a", title: "" }], newsroom: true, miles: 0.2, mainStreet: null, place: "East Village", cityRecord: null, ...over });
const search = (part: "property" | "scene" | "change" | "development", checked = true) => ({ part, label: `${part} search`, why: "why", stories: 0, checked });
const news = (over: Partial<NewsReport> = {}): NewsReport => ({ status: "ready", done: 4, of: 4, checkedAt: "2026-12-26T12:00:00Z", address: "1941 W Division St", neighborhood: "East Village", wider: null, use: "", property: [], neighborhoodNews: [story()], development: [], searches: [search("property"), search("scene"), search("change"), search("development")], missedRecords: [], summary: [], takeaway: { headline: "Food leads the news." }, ...over });
const html = (n?: NewsReport, over: object = {}) => renderToStaticMarkup(<InTheNewsSection news={n} failed={false} shared={false} onRetry={() => {}} {...over} />);

test("the takeaway stays in the header, and each story links to its publisher", () => {
  const page = html(news());
  assert.doesNotMatch(page, /Food leads/);
  assert.match(page, /href="https:\/\/chicago\.eater\.com\/a"[^>]*rel="noopener noreferrer"[^>]*>A cafe opened/);
  assert.match(page, /Read at Eater Chicago/);
  assert.match(page, /Jul 1, 2026/);
});

test("the summary opens the section and links each line to its stories", () => {
  const page = html(news({ summary: [{ label: "Opened", text: "A cafe opened on Division St.", stories: [{ headline: "A cafe opened", url: "https://chicago.eater.com/a" }, { headline: "Another", url: "https://chicago.eater.com/b" }, { headline: "Bad", url: "javascript:alert(1)" }] }] }));
  assert.ok(page.indexOf("A cafe opened on Division St.") < page.indexOf("This Property"));
  assert.match(page, />Eater Chicago 1<\/a><a href="https:\/\/chicago\.eater\.com\/b"[^>]*>2<\/a>/);
  assert.doesNotMatch(page, /javascript:/);
  assert.doesNotMatch(html(news({ summary: undefined as any })), /news-summary/);
});

test("a failed search is never shown as no news", () => {
  const page = html(news({ searches: [search("property", false), search("scene"), search("change"), search("development")] }));
  assert.match(page, /Could not be checked: property search/);
  assert.doesNotMatch(page, /No story about this property/);
  assert.match(page, /Try again/);
  assert.match(html(undefined, { failed: true }), /could not be searched/);
});

test("not searched, searching, and unsafe links", () => {
  assert.match(html(news({ status: "off" }), { shared: true }), /was not searched for this report/);
  assert.match(html(news({ status: "working", done: 1, of: 6 })), /1 of 6 searches done/);
  assert.doesNotMatch(html(news({ neighborhoodNews: [story({ sources: [{ name: "x", url: "javascript:alert(1)", title: "" }] })] })), /javascript:/);
  assert.match(html(news({ neighborhoodNews: [story({ newsroom: false })] })), /Not from a newsroom/);
});

test("projects close by are pointed to in Nearby Construction, never listed or counted here", () => {
  const page = html(news({ development: [story({ kind: "development", headline: "52 homes on Grand" })] }), { construction: { homesUnderWay: 405, homesProposed: 283 }, onOpenConstruction: () => {} });
  assert.match(page, /405 units<\/b> under way and <b>283<\/b> in proposals/);
  assert.match(page, /Open Nearby Construction/);
  assert.doesNotMatch(page, /52 homes on Grand/);
  assert.doesNotMatch(html(news()), /City records show/);
});

test("a story on a major corridor is tagged, and corridors can be picked out", () => {
  const out = html(news({ neighborhoodNews: [story({ mainStreet: "Division St" }), story({ mainStreet: null, headline: "Elsewhere" })] }));
  assert.match(out, /Major corridor · Division St/);
  assert.match(out, /Everywhere<\/span><b>2<.*On a major corridor<\/span><b>1</);
});
