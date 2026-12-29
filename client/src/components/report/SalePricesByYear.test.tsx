import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { priceChange, salePriceTable, type SaleYear } from "../../../../shared/salePrices";
import { HousePricesBySize, SalePricesByYear } from "./SalePricesByYear";
(globalThis as any).React = React;

const year = (y: number, house: number | null, sales = 100): SaleYear => ({ year: y, singleFamily: sales, medianPrice: { singleFamily: house } });

test("prices are compared with the last two years, not with 2019", () => {
  const years = [year(2019, 400_000), year(2023, 500_000), year(2024, 550_000), year(2025, 561_000)];
  const rows = salePriceTable(years);
  assert.deepEqual(rows.map((r) => r.label), ["Change since 2024", "Change since 2023", "2025", "2024", "2023", "2019"]);
  assert.equal(rows[0].cells[0], "Up 2.0%");
  assert.equal(rows[1].cells[0], "Up 12.2%");
  assert.equal(rows[2].cells[0], "$561K");
  assert.match(renderToStaticMarkup(<SalePricesByYear years={years} />), /Change since 2023/);
});

test("a few sales, or a missing year, give no change", () => {
  assert.equal(priceChange([year(2024, 500_000, 8), year(2025, 900_000)], "singleFamily", 1), null);
  assert.equal(priceChange([year(2024, null), year(2025, 900_000)], "singleFamily", 1), null);
  assert.equal(priceChange([year(2023, 500_000), year(2025, 900_000)], "singleFamily", 1), null);
  assert.equal(renderToStaticMarkup(<SalePricesByYear years={[year(2025, null)]} />), "");
});

test("the row for this house's size is marked, and a thin year gives no change", () => {
  const y = (sales: number, median: number | null) => ({ sales, median });
  const sizes = { years: [2023, 2024, 2025], rows: [{ key: "m", byYear: [y(12, 600_000), y(90, 500_000), y(95, 550_000)] }] };
  const html = renderToStaticMarkup(<HousePricesBySize sizes={sizes} sqft={1408} />);
  assert.match(html, /1,200 to 1,799<\/strong><span class="why">This house&#x27;s size/);
  assert.match(html, /Up 10\.0%<\/strong><\/td><td><strong>Too few sales/);
  assert.equal(renderToStaticMarkup(<HousePricesBySize sizes={null} sqft={1408} />), "");
});
