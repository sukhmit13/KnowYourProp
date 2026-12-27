import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { REPORT_SECTION_TITLES, SECTION_META, SECTION_ORDER } from "./sectionRegistry";

test("approved report titles are bound consistently to section, print, and jump surfaces", () => {
  assert.deepEqual(REPORT_SECTION_TITLES, {
    businessLicenses: "Business License History at This Address",
    newBusinessLicenses: "New Businesses Nearby",
    proximity: "Places, Culture & Surroundings",
    zoning: "Zoning & Allowed Uses",
    zoningHistory: "Zoning History",
  });

  assert.equal(SECTION_META.zoning.title, REPORT_SECTION_TITLES.zoning);
  assert.equal(SECTION_META.zoning.anchorId, "section-zoning");
  assert.equal(SECTION_META.newBusinessLicenses.title, REPORT_SECTION_TITLES.newBusinessLicenses);
  assert.equal(SECTION_META.newBusinessLicenses.anchorId, "section-newBusinessLicenses");
  const runDetail = readFileSync(new URL("../../pages/RunDetail.tsx", import.meta.url), "utf8");
  const accordionSection = readFileSync(new URL("./AccordionSection.tsx", import.meta.url), "utf8");
  const licenseHistory = readFileSync(new URL("./LicenseHistorySection.tsx", import.meta.url), "utf8");
  const nearbyLicenses = readFileSync(new URL("./NewBusinessLicensesSection.tsx", import.meta.url), "utf8");
  assert.match(runDetail, /<AccordionSection \{\.\.\.accProps\("zoning"\)\}>[\s\S]*?\{facts\?\.zoning && \(/);

  assert.match(runDetail, /businessLicenses:\s*\{\s*title:\s*REPORT_SECTION_TITLES\.businessLicenses/);
  assert.match(runDetail, /zoningHistory:\s*\{\s*title:\s*REPORT_SECTION_TITLES\.zoningHistory/);
  assert.match(runDetail, /\{\s*id: 'business-licenses', label: REPORT_SECTION_TITLES\.businessLicenses/);
  assert.match(runDetail, /\{\s*id: 'project-type', label: REPORT_SECTION_TITLES\.zoning/);
  assert.match(runDetail, /\{\s*id: 'zoning-details', label: 'Zoning District Details'/);
  assert.match(runDetail, /\{\s*id: 'zoning-history', label: REPORT_SECTION_TITLES\.zoningHistory/);

  // Search lists every section on the page under the title its own row shows, and opens it by the same id.
  assert.match(runDetail, /<ReportSearch\s+sections=\{accOrder\.filter\([\s\S]*?id: row, title: sectionTitle\(row\)/);
  assert.match(runDetail, /onOpenSection=\{openSectionRow\}/);

  assert.match(runDetail, /id="print-section-business-licenses"/);
  assert.match(runDetail, /id="print-section-zoning-history"/);
  // Zoning History is a part of Zoning, never a row of its own again.
  assert.doesNotMatch(runDetail, /accProps\("zoningHistory"\)/);
  assert.match(runDetail, /history=\{zoningHistoryPart\}/);
  assert.match(runDetail, /id="print-section-project-type"/);
  assert.match(runDetail, /id="print-section-zoning-details"/);
  assert.match(nearbyLicenses, /id="print-section-new-business-licenses"/);
  assert.match(accordionSection, /id=\{`section-\$\{id\}`\}/);
  assert.match(licenseHistory, /aria-label=\{REPORT_SECTION_TITLES\.businessLicenses\}/);
  assert.match(runDetail, /aria-label=\{REPORT_SECTION_TITLES\.zoningHistory\}/);
  assert.match(nearbyLicenses, /aria-label=\{REPORT_SECTION_TITLES\.newBusinessLicenses\}/);
  assert.match(runDetail, /if \(sectionId === 'project-type'\) \{\s*const row = document\.getElementById\('section-zoning'\);\s*if \(row instanceof HTMLElement\) return row;/);
  assert.match(runDetail, /\['business-licenses', 'professional-record', 'sba-loans'\]\.includes\(sectionId\)[\s\S]*?anchor\.closest\('\.kyp-accrow'\)/);
  assert.match(runDetail, /if \(sectionId === 'new-business-licenses'\) \{\s*const row = document\.getElementById\('section-newBusinessLicenses'\);\s*if \(row instanceof HTMLElement\) return row;/);
  const printTargetHelper = runDetail.match(/const getPrintTarget = \([\s\S]*?\n    \};/)?.[0];
  assert.ok(printTargetHelper, "print target helper stays available to the selection/cleanup passes");
  assert.doesNotMatch(printTargetHelper, /'ward'|'zoning-details'/);
  assert.match(printTargetHelper, /return anchor;\s*\n/);
  assert.match(runDetail, /id="print-section-ward"/);
  assert.match(runDetail, /\{\s*id: 'business-licenses', label: REPORT_SECTION_TITLES\.businessLicenses, defaultChecked: true/);
  assert.match(runDetail, /\{\s*id: 'new-business-licenses', label: REPORT_SECTION_TITLES\.newBusinessLicenses, defaultChecked: true/);
  assert.match(runDetail, /\{\s*id: 'project-type', label: REPORT_SECTION_TITLES\.zoning, defaultChecked: true/);
  assert.match(runDetail, /\{\s*id: 'zoning-details', label: 'Zoning District Details', defaultChecked: true/);
  assert.match(runDetail, /\{\s*id: 'zoning-history', label: REPORT_SECTION_TITLES\.zoningHistory, defaultChecked: true/);
});

test("canonical title updates preserve the established report section order", () => {
  assert.deepEqual(SECTION_ORDER, [
    "countyRecord", "permits", "ownership", "historic", "zoning", "valuation", "market", "businessLending", "incentives", "transit", "newBusinessLicenses",
    "crime", "proximity", "schools", "entCulture", "development", "people", "news", "professionals",
  ]);
  const runDetail = readFileSync(new URL("../../pages/RunDetail.tsx", import.meta.url), "utf8");
  const defaultOrder = runDetail.match(/const ACC_DEFAULT_ORDER = \[([^\]]*)\];/);
  assert.ok(defaultOrder, "accordion default order remains declared");
  assert.deepEqual([...defaultOrder[1].matchAll(/"([^"]+)"/g)].map(([, id]) => id), [
    "ownership", "propertyTax", "countyRecord", "zoning", "potential", "incentives", "transit", "crime", "businessLicenses", "rentalMarket", "valuation", "listing",
    "permits", "analysis", "newBusinessLicenses", "market", "businessLending", "proximity", "schools", "development", "people", "news", "professionals",
  ]);
});

test("county section moves to third in saved reports once, preserving other ordering and later drags", () => {
  const source = readFileSync(new URL("../../pages/RunDetail.tsx", import.meta.url), "utf8");
  const ast = ts.createSourceFile("RunDetail.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const statements: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isVariableStatement(node) && node.declarationList.declarations.some((declaration) => {
      const name = declaration.name.getText(ast);
      return name === "mergeAccOrder" || (name.startsWith("ACC_")
        && !!declaration.initializer && ts.isArrayLiteralExpression(declaration.initializer));
    })) statements.push(node.getText(ast));
    ts.forEachChild(node, visit);
  };
  visit(ast);
  const js = ts.transpileModule(statements.join("\n"), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
  }).outputText;
  const load = (migrated: boolean) => new Function("localStorage", "id",
    `${js}\nreturn { mergeAccOrder, ACC_DEFAULT_ORDER, ACC_BEFORE_COUNTY_REORDER };`)({
      getItem: (key: string) => key.startsWith("kyp-acc-order-county-historic-v1-") && !migrated ? null : "1",
    }, 1);
  const { mergeAccOrder, ACC_DEFAULT_ORDER, ACC_BEFORE_COUNTY_REORDER } = load(false);
  assert.deepEqual(mergeAccOrder(ACC_BEFORE_COUNTY_REORDER, ACC_DEFAULT_ORDER), ACC_DEFAULT_ORDER);
  const custom = ["news", ...ACC_DEFAULT_ORDER.filter((id: string) => id !== "news")];
  const reordered = mergeAccOrder(custom, ACC_DEFAULT_ORDER);
  assert.deepEqual(reordered.slice(2, 3), ["countyRecord"]);
  assert.deepEqual(reordered.filter((id: string) => id !== "countyRecord"),
    custom.filter((id: string) => id !== "countyRecord"));
  assert.equal(new Set(reordered).size, ACC_DEFAULT_ORDER.length);
  const laterDrag = [...ACC_DEFAULT_ORDER].reverse();
  assert.deepEqual(load(true).mergeAccOrder(laterDrag, ACC_DEFAULT_ORDER), laterDrag);
  assert.match(source, /localStorage\.setItem\(`kyp-acc-order-county-historic-v1-\$\{id\}`, "1"\)/);
});

test("proximity, schools, and culture are independent report sections", () => {
  const proximity = SECTION_ORDER.indexOf("proximity");
  assert.ok(proximity >= 0);
  assert.deepEqual(SECTION_ORDER.slice(proximity, proximity + 3), ["proximity", "schools", "entCulture"]);
  assert.equal(SECTION_META.proximity.title, "Places, Culture & Surroundings");
  assert.equal(SECTION_META.schools.anchorId, "print-section-schools-daycare");
  assert.equal(SECTION_META.entCulture.anchorId, "print-section-entertainment-culture");
  assert.ok(!SECTION_META.proximity.info.join(" ").match(/school|dining|culture|transit|traffic/i));
});

test("Pre-Title Check is absent from the report, navigation, and export settings", () => {
  assert.ok(!SECTION_ORDER.some((id) => id === ("debt" as string)));
  assert.equal(SECTION_META.debt, undefined);
  const source = readFileSync(new URL("../../pages/RunDetail.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /PreTitleCheck|preTitleCheck|pre-title-check/);
  assert.match(source, /<OwnershipTitleSection\b/);
  assert.match(source, /useDebtSnapshot/);
});

test("persisted report orders drop the retired section and preserve custom ordering", () => {
  const source = readFileSync(new URL("../../pages/RunDetail.tsx", import.meta.url), "utf8");
  const ast = ts.createSourceFile("RunDetail.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declarations: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) &&
        (node.name.text.startsWith("ACC_") && node.name.text.endsWith("_ORDER") ||
         node.name.text.startsWith("ACC_BEFORE_") || node.name.text === "mergeAccOrder")) {
      declarations.push(`const ${node.getText(ast)};`);
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  const { outputText } = ts.transpileModule(
    `${declarations.join("\n")}\nconst result = mergeAccOrder(saved, ACC_DEFAULT_ORDER);`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
  );
  const merge = new Function("saved", "id", "localStorage", `${outputText}\nreturn result;`);
  const saved = ["news", "ownership", "debt", "newConstruction", "development", "market", "people"];
  const result: string[] = merge(saved, "fixture", { getItem: () => "done" });
  assert.ok(!result.includes("debt"));
  assert.ok(!result.includes("newConstruction"));
  assert.deepEqual(result.filter((id) => saved.includes(id)), ["news", "ownership", "development", "market", "people"]);
  assert.ok(result.includes("propertyTax"));
});