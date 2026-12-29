import { SALE_TYPES, salePriceTable, type SaleYear } from "@shared/salePrices";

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
