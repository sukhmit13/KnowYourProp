import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CompetitorLicenseHistory, { CompetitorLicenseHistoryDisplay } from "./CompetitorLicenseHistory";
import type { CompetitorHistoryResult } from "../../../../shared/competitorHistory";

function result(overrides: Partial<CompetitorHistoryResult> = {}): CompetitorHistoryResult {
  return {
    classification: "unknown",
    reason: "noUniqueMatch",
    firstLicenseDate: null,
    previousBusinesses: [],
    detail: "Insufficient matching license-history evidence.",
    sourceUrl: "https://data.cityofchicago.org/",
    checkedAt: "2026-06-05T12:00:00.000Z",
    ...overrides,
  };
}

test("replacement displays prior operator and earliest license date", () => {
  const markup = renderToStaticMarkup(
    <CompetitorLicenseHistoryDisplay result={result({
      classification: "replacement",
      reason: "none",
      firstLicenseDate: "2018-03-14",
      previousBusinesses: ["Marlow Market"],
      detail: "A prior operator appears at this location in City license history.",
    })} />,
  );
  assert.match(markup, /Replaced/);
  assert.match(markup, /after Marlow Market/);
  assert.match(markup, /since 2018/);
  assert.match(markup, /title="Earliest license Mar 14, 2018"/);
  assert.match(markup, /title="A prior operator appears at this location in City license history\."/);
  assert.doesNotMatch(markup, /cannot prove an actual opening date/);
  assert.match(markup, /href="https:\/\/data\.cityofchicago\.org\/"/);
});

test("additional location uses the compact New here label and year", () => {
  const markup = renderToStaticMarkup(
    <CompetitorLicenseHistoryDisplay result={result({
      classification: "additional",
      firstLicenseDate: "2022",
      reason: "none",
    })} />,
  );
  assert.match(markup, /New here/);
  assert.match(markup, /since 2022/);
  assert.match(markup, /title="Earliest license 2022"/);
  assert.doesNotMatch(markup, /opened today/i);
});

test("unknown history shows Unclear and a short server reason, with detail only in its tooltip", () => {
  const markup = renderToStaticMarkup(
    <CompetitorLicenseHistoryDisplay result={result({
      firstLicenseDate: "2020-09",
      detail: "Available records do not distinguish a replacement from co-tenancy.",
      reason: "ambiguousUnit",
    })} />,
  );
  assert.match(markup, /Unclear/);
  assert.match(markup, /unit not identified/);
  assert.match(markup, /title="Available records do not distinguish a replacement from co-tenancy\."/);
  assert.doesNotMatch(markup, /since 2020|Earliest license/);
  assert.doesNotMatch(markup, />[^<]*do not distinguish a replacement from co-tenancy/);
  assert.doesNotMatch(markup, /cannot prove an actual opening date/);
});

test("loading and failed history checks render restrained states", () => {
  const loading = renderToStaticMarkup(<CompetitorLicenseHistoryDisplay loading />);
  assert.match(loading, /Checking license history/);
  const failed = renderToStaticMarkup(<CompetitorLicenseHistoryDisplay failed />);
  assert.match(failed, /Unclear/);
  assert.match(failed, /title="City license history can help identify an earlier operator, but it cannot prove an actual opening date or net capacity\."/);
});

test("every rendered history row is one element in the meta strip", () => {
  const markup = renderToStaticMarkup(
    <CompetitorLicenseHistoryDisplay result={result({ classification: "additional", firstLicenseDate: "2022", reason: "none" })} />,
  );
  assert.match(markup, /^<span class="kyp-lh"/);
  assert.doesNotMatch(markup, /<div/);
});

test("query-bearing child stays unmounted until the row is visible", () => {
  const markup = renderToStaticMarkup(
    <CompetitorLicenseHistory name="Northside Childcare" address="14 N Main St" projectUse="Day Care Center" />,
  );
  assert.match(markup, /Checking license history/);
  assert.match(markup, /^<span><span class="kyp-lh-loading"/);
});
