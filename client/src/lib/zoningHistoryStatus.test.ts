import test from "node:test";
import assert from "node:assert/strict";
import { zoningHistoryStatus } from "./zoningHistoryStatus";
import fs from "node:fs";
import ts from "typescript";
import { runInNewContext } from "node:vm";

const completed = { cityCouncil: { complete: true }, zba: { checked: true, complete: false } };
test("successful no-match searches are not mislabeled as archive failures", () => {
  const status = zoningHistoryStatus(completed, 0);
  assert.equal(status.badge, "No actions found");
  assert.match(status.empty, /searches completed/);
  assert.match(status.empty, /historical archive coverage remains limited/);
  assert.doesNotMatch(status.summary, /since the 2004/);
});
test("unfinished source searches never assert a confirmed no-match result", () => {
  for (const coverage of [
    { ...completed, cityCouncil: { complete: false } },
    { ...completed, zba: { checked: false } },
    {},
  ]) {
    assert.equal(zoningHistoryStatus(coverage, 0).badge, "Search incomplete");
  }
});
test("missing responses and request failures are unavailable, not no matches", () => {
  assert.equal(zoningHistoryStatus(undefined, 0).badge, "Search unavailable");
  assert.equal(zoningHistoryStatus(completed, 0, true).badge, "Search unavailable");
});
test("returned actions remain visible even when another search is incomplete", () => {
  assert.equal(zoningHistoryStatus(completed, 1).badge, "1 recorded action");
  assert.equal(zoningHistoryStatus({ ...completed, cityCouncil: { complete: false } }, 2).badge,
    "2 actions · search incomplete");
});

test("the displayed commercial median rounds upward without changing the source rates", () => {
  const source = ts.createSourceFile("RunDetail.tsx",
    fs.readFileSync(new URL("../pages/RunDetail.tsx", import.meta.url), "utf8"),
    ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const expressions: Record<string, string> = {};
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer &&
        ["commercialMedianRaw", "commercialMedian"].includes(node.name.text)) {
      expressions[node.name.text] = node.initializer.getText(source);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  for (const [rates, expected] of [
    [[], null], [[23.935000000000002], 24], [[23.87, 24], 24], [[24], 24], [[24.01], 25],
  ] as Array<[number[], number | null]>) {
    const context: any = { commercialRates: rates };
    context.commercialMedianRaw = runInNewContext(expressions.commercialMedianRaw, context);
    assert.equal(runInNewContext(expressions.commercialMedian, context), expected);
  }
});

