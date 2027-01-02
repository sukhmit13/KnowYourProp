import assert from "node:assert/strict";
import test from "node:test";
import { APPEAL_FORMS } from "../shared/appealFiling";
import { blankForm, boardDates, datesLink, readOpenFilings } from "./appealFiling";

test("the sheet of dates is found by its own link, on the Board's own site", () => {
  const link = '<a href="/sites/g/files/document/file/2026-08/2026TOWNSHIPOPEN-CLOSE.pdf">Dates</a>';
  assert.equal(datesLink(link + '<a href="/other.pdf">x</a>' + link), "https://www.cookcountyboardofreview.com/sites/g/files/document/file/2026-08/2026TOWNSHIPOPEN-CLOSE.pdf");
  assert.throws(() => datesLink('<a href="/other.pdf">x</a>'));
  assert.throws(() => datesLink('<a href="https://example.com/TOWNSHIP-OPEN.pdf">x</a>'));
});

test("open filings keep their group, name and link, and an empty page is an error", () => {
  const html = `<ul id="available-filings-list"><h4>CCAO - Exemptions</h4><li><div><span><a href="/Filing/Info/A">Apply for
    2025</a></span></div><div>For homeowners.</div></li></ul>`;
  assert.deepEqual(readOpenFilings(html), [{ group: "CCAO - Exemptions", name: "Apply for 2025", about: "For homeowners.", url: "https://propertytaxfilings.cookcountyil.gov/Filing/Info/A" }]);
  assert.throws(() => readOpenFilings("<ul></ul>"));
});

test("every blank form is here, is a PDF, and has nothing filled in", async () => {
  const { PDFDocument, PDFTextField, PDFCheckBox } = await import("pdf-lib");
  for (const { id } of APPEAL_FORMS) {
    const { pdf } = blankForm(id);
    const fields = (await PDFDocument.load(pdf)).getForm().getFields();
    for (const f of fields) {
      // Read as stored: one of the Board's fields is rich text, which getText refuses.
      if (f instanceof PDFTextField) assert.ok(!/[A-Za-z]{3}|\d{4}/.test(f.acroField.getValue()?.decodeText() ?? ""), `${id}: ${f.getName()} is filled in`);
      if (f instanceof PDFCheckBox) assert.equal(f.isChecked(), false, `${id}: ${f.getName()} is checked`);
    }
  }
});

test("the site starts with the Board's dates", () => assert.ok(boardDates()!.windows.length));
