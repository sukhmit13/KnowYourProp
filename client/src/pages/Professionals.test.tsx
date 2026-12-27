import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ProfessionalPreview } from "@shared/professionalRecord";
import { PreviewList } from "./Professionals";

(globalThis as typeof globalThis & { React: typeof React }).React = React;
const none: ProfessionalPreview = { found: 0, firstYear: null, lastYear: null, groups: [], unchecked: [] };
const show = (preview: ProfessionalPreview) => renderToStaticMarkup(<PreviewList preview={preview} />);

test("none on record, not checked and found read differently", () => {
  assert.match(show(none), /No professionals on record/);
  const unchecked = show({ ...none, unchecked: ["Board of Review appeals", "Assessor appeals"] });
  assert.match(unchecked, /Board of Review appeals and Assessor appeals could not be checked/);
  assert.doesNotMatch(unchecked, /No professionals on record/);
  const found = show({ ...none, found: 1, firstYear: 2019, lastYear: 2019, groups: [{ label: "Contractors", rows: [{ role: "Roofing Contractor", work: ["Repair or replacement"], year: "2019", records: 1 }] }] });
  assert.match(found, /Professional found/);
  assert.match(found, /Roofing Contractor/);
});
