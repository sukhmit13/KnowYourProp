import assert from "node:assert/strict";
import test from "node:test";
import { readTaxSaleLine, saleEnding, saleName, yearRuns } from "../shared/taxSaleHistory";
import { packLine } from "../scripts/pack_tax_sales";
import { openTaxSales, taxSaleHistory } from "./taxSales";

const blankSale = " 0000000000000                000000".padEnd(36, " ").slice(0, 36);
const sale = (kind: string, year: string, from: string, to: string, ind: string, date: string) => `${kind}${year}${from}${to}${ind}0${"CERT 12345".padEnd(15)}${date}`;
const owed = (year: string, status: string, first: number, second: number) => `${year}${status}${String(first).padStart(11, "0")}${String(second).padStart(11, "0")}${year}000000000`;
const line = (sales: string[], years: string[]) => "00000000000001"
  + [...sales, ...Array(7 - sales.length).fill(blankSale)].join("")
  + [...years, ...Array(20 - years.length).fill(`0000 ${"0".repeat(22)}0000 00000000`)].join("") + "2025050100000000";

test("the Clerk's fixed positions pack without certificate numbers", () => {
  const raw = line([sale("A", "2017", "0000", "0000", "1", "070220"), sale("S", "2019", "2007", "2017", "2", "091421")], [owed("2022", "O", 17275, 14854), owed("2021", "F", 0, 0)]);
  assert.equal(raw.length, 1082);
  assert.equal(packLine(raw), "00000000000001|A2017.1.202007 S2019-2007-2017.2.202109|2022:32129");
  assert.equal(packLine(line([], [])), null);
});

test("each sale says how it ended, newest first, and unpaid years add up", () => {
  const { sales, unpaid } = readTaxSaleLine("A2017.1.202007 S2019-2007-2017.2.202109 A2021.0.202401 A2016.3.202901|2019:100 2020:250 2022:32129", "2025-05-01");
  assert.deepEqual(sales.map((s) => [saleName(s), saleEnding(s, "2025-05-01")]), [
    ["2021 taxes", "Not paid back as of May 2025"],
    ["2007–2017 taxes", "Tax deed issued, Sep 2021"],
    ["2017 taxes", "Paid back, Jul 2020"],
    ["2016 taxes", "Sale canceled"],
  ]);
  assert.equal(unpaid!.total, 324.79);
  assert.equal(yearRuns(unpaid!.years), "2019–2020, 2022");
});

test("a property that is not on the list is empty, and a bad number is not 'none found'", () => {
  const file = () => openTaxSales(Buffer.from('{"asOf":"2025-05-01","covers":[2016,2022]}\n00000000000001|A2017.1.202007|\n00000000000002||2022:500\n'));
  assert.equal(taxSaleHistory("00000000000001", file)?.sales[0].outcome, "paid");
  assert.deepEqual(taxSaleHistory("00000000000002", file)?.unpaid, { years: [2022], total: 5 });
  assert.equal(taxSaleHistory("00000000000001", () => { throw new Error("unreadable"); }), null);
  const none = taxSaleHistory("99999999999999", file);
  assert.deepEqual([none?.sales, none?.unpaid, none?.covers], [[], null, [2016, 2022]]);
  assert.equal(taxSaleHistory("123"), null);
});
