import { houseSizeTable, SALE_TYPES, salePriceTable, type HouseSizes, type SaleYear } from "@shared/salePrices";

export function SalePricesByYear({ years }: { years: SaleYear[] }) {
  const rows = salePriceTable(years);
  if (!rows.length) return null;
  return (
    <div className="kyp-tscroll" style={{ marginTop: 18 }}>
      <table className="kyp-dtab" data-testid="sale-prices-by-year">
        <thead><tr><th>Median sale price</th>{SALE_TYPES.map((t) => <th key={t.key}>{t.label}</th>)}</tr></thead>
        <tbody>{rows.map((row) => <tr key={row.label}>
          <td>{row.change ? <strong>{row.label}</strong> : row.label}</td>
          {row.cells.map((cell, i) => <td key={i}>{row.change ? <strong>{cell}</strong> : cell}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
  );
}

/** The same prices for houses of one size, so a year when bigger houses sold does not read as rising prices. */
export function HousePricesBySize({ sizes, sqft }: { sizes?: HouseSizes | null; sqft?: number | null }) {
  const rows = houseSizeTable(sizes, sqft);
  if (!sizes || !rows.length) return null;
  const last = sizes.years.length - 1;
  return (
    <div className="kyp-tscroll" style={{ marginTop: 18 }}>
      <table className="kyp-dtab" data-testid="house-prices-by-size">
        <thead><tr><th>Houses by size</th>{sizes.years.map((y) => <th key={y}>{y}</th>)}{[1, 2].map((b) => <th key={b}>Since {sizes.years[last - b]}</th>)}</tr></thead>
        <tbody>{rows.map((row) => <tr key={row.label}>
          <td>{row.mine ? <strong>{row.label}</strong> : row.label}{row.mine && <span className="why">This house's size</span>}</td>
          {row.cells.map((cell, i) => <td key={i}>{row.mine ? <strong>{cell.price}</strong> : cell.price}<span className="why">{cell.sales} {cell.sales === 1 ? "sale" : "sales"}</span></td>)}
          {row.changes.map((change, i) => <td key={i}>{row.mine ? <strong>{change}</strong> : change}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
  );
}
