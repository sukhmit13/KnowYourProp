import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { runInNewContext } from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const text = fs.readFileSync(new URL("./RunDetail.tsx", import.meta.url), "utf8");
const source = ts.createSourceFile("RunDetail.tsx", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let table: ts.JsxElement | undefined;
let formatter: ts.FunctionDeclaration | undefined;
const visit = (node: ts.Node) => {
  if (ts.isFunctionDeclaration(node) && node.name?.text === "formatSignedValue") formatter = node;
  if (ts.isJsxElement(node) && node.openingElement.tagName.getText(source) === "table" &&
      node.openingElement.attributes.properties.some(attribute => ts.isJsxAttribute(attribute) &&
        attribute.name.getText(source) === "className" && attribute.initializer &&
        ts.isStringLiteral(attribute.initializer) && attribute.initializer.text.includes("kyp-appeal-table"))) {
    table = node;
  }
  ts.forEachChild(node, visit);
};
visit(source);
assert.ok(table);
assert.ok(formatter);
const compiled = ts.transpileModule(
  `${formatter.getText(source)}\nfunction renderAppeals(propertyAppeals: any[]) {return (${table.getText(source)});}\nrenderAppeals;`,
  { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } },
).outputText;
const render = runInNewContext(compiled, { React });
const base = {
  taxYear: 2021, assessorLandValue: 119574, assessorImprovementValue: 4555, assessorTotalValue: 124129,
  borLandValue: 119574, borImprovementValue: 4555, borTotalValue: 124129, result: "No Change",
  appealReason: "Overvaluation",
  changeReason: "Consideration given to cost, income, or market data, and/or your appraisal",
  appellant: "CIMA DEVELOPERS INC Pride of Chivago",
  attorneyFirstName: "ALEXANDRA", attorneyLastName: "EXAMPLE",
  attorneyFirmName: "EXAMPLE TAX APPEAL REPRESENTATIVES AND COUNSEL",
};
const reduction = {
  ...base, taxYear: 2025, assessorLandValue: 293355, assessorImprovementValue: 4557,
  assessorTotalValue: 297912, borLandValue: 227985, borImprovementValue: 4559,
  borTotalValue: 232544, result: "Decrease",
};
const rows = [
  reduction,
  { ...reduction, taxYear: 2024, borLandValue: 205511, borImprovementValue: 228, borTotalValue: 205739 },
  base,
  { ...base, taxYear: 2018, borLandValue: 116917, borImprovementValue: 982, borTotalValue: 117899, result: "Decrease" },
];
const markup = renderToStaticMarkup(render(rows));

test("appeal table has the requested five-column fixed geometry", () => {
  assert.match(markup, /<colgroup><col class="c1"\/><col class="c2"\/><col class="c2"\/><col class="c4"\/><col class="c5"\/><\/colgroup>/);
  assert.equal((markup.match(/<th>/g) || []).length, 5);
});
test("the land/building composition prints once, under Assessor only", () => {
  assert.equal((markup.match(/class="sm">Land /g) || []).length, rows.length);
  assert.equal((markup.match(/<td><b>[^<]+<\/b><\/td>/g) || []).length, rows.length);
});
test("outcome tooltips preserve the signed component changes and unchanged result", () => {
  assert.match(markup, /title="Land −65,370 · Bldg \+2">Reduced \$65,368/);
  assert.match(markup, /title="Land −87,844 · Bldg −4,329">Reduced \$92,173/);
  assert.match(markup, /title="Land −2,657 · Bldg −3,573">Reduced \$6,230/);
  assert.match(markup, /title="The Board left both the land and the building value as assessed.">No Change/);
  const increased = renderToStaticMarkup(render([{ ...base, borTotalValue: 124130, borImprovementValue: 4556, result: "Increase" }]));
  assert.match(increased, /class="kyp-tax-outcome increase" title="Land 0 · Bldg \+1">Increase/);
});
test("the full Board reason and literal public-record appellant are retained", () => {
  assert.match(markup, /class="why sub" title="Consideration given to cost, income, or market data, and\/or your appraisal"/);
  assert.match(markup, /CIMA DEVELOPERS INC Pride of Chivago/);
});
test("the attached scoped CSS is appended verbatim, leaving global table gutters alone", () => {
  const css = fs.readFileSync(new URL("../kyp-base.css", import.meta.url), "utf8");
  const patch = fs.readFileSync(new URL("../../../attached_assets/kyp-base-patch-38-appeal-table_1791324232476.css", import.meta.url), "utf8");
  assert.ok(css.endsWith(patch));
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.equal((rules.match(/\.kyp-dtab td\{padding:10px 0/g) || []).length, 1);
});

// Optional local-only output for browser geometry checks; never creates an app route.
if (process.env.APPEAL_TABLE_VERIFICATION_HTML) {
  const css = fs.readFileSync(new URL("../kyp-base.css", import.meta.url), "utf8");
  fs.writeFileSync(process.env.APPEAL_TABLE_VERIFICATION_HTML,
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
    <base href="https://${process.env.REPLIT_DEV_DOMAIN}/"><style>${css}
    body{margin:0;background:var(--kyp-paper);font-family:var(--kyp-sans)}main{padding:24px;min-width:0}
    </style></head><body><main><div class="overflow-x-auto" style="overflow-x:auto">${markup}</div></main></body></html>`);
}
