import assert from "node:assert/strict";
import test from "node:test";
import { datedRates } from "./mortgageRate";
import { localLoanRates, rateCounter } from "./localLoanRates";

test("reads Freddie Mac's two adjustable averages and skips a week without one", () => {
  const file = "date,arm5,arm7\r\n12/24/2026,6,6.37\r\n12/17/2026,5.95,6.31\r\n1/7/2027,N/A,6.4\r\n";
  assert.deepEqual(datedRates(file).at(-1), { date: "2026-12-24", rate: 6 });
  assert.deepEqual(datedRates(file, 2).at(-1), { date: "2027-01-07", rate: 6.4 });
  assert.deepEqual(datedRates("observation_date,X\n2026-12-23,7.04\n2026-12-24,."), [{ date: "2026-12-23", rate: 7.04 }]);
  assert.deepEqual(datedRates("<html>\n<body>gone</body>"), []);
});

const head = "lien_status,loan_type,loan_term,intro_rate_period,interest_rate,occupancy_type,derived_dwelling_category,business_or_commercial_purpose,reverse_mortgage,open-end_line_of_credit";
const loan = (intro: string, rate: string, { use = "1", type = "1", term = "360", business = "2" } = {}) => `1,${type},${term},${intro},${rate},${use},Single Family (1-4 Units):Site-Built,${business},2,2`;
const feed = (extra: string[]) => {
  const counter = rateCounter(2025);
  [head, ...Array.from({ length: 10_000 }, () => loan("NA", "6.75")), ...extra].forEach(counter.line);
  return counter.result();
};
test("Cook County rates are kept apart by kind of loan", () => {
  const many = (line: string, n = 120) => Array.from({ length: n }, () => line);
  const got = feed([...many(loan("60", "6")), ...many(loan("60", "3", { business: "1" })), ...many(loan("60", "9", { type: "2" })), ...many(loan("84", "6.25", { term: "180" })), ...many(loan("120", "6.1"), 99), ...many(loan("NA", "7.125", { use: "3" }))]);
  assert.deepEqual(got, { year: 2025, fixed30: { rate: 6.75, loans: 10_000 }, arm5: { rate: 6, loans: 120 }, arm7: null, arm10: null, rental30: { rate: 7.125, loans: 120 } });
});
test("a short or changed file is refused", () => {
  const counter = rateCounter(2025); counter.line(head); counter.line(loan("NA", "6.75"));
  assert.throws(() => counter.result(), /Only 1/); assert.throws(() => rateCounter(2025).line("lien_status,loan_type"), /no loan_term/);
});
test("the list on file has a rate for each loan the calculator offers", () => {
  const list = localLoanRates()!;
  for (const key of ["fixed30", "arm5", "arm7", "arm10", "rental30"] as const) assert.ok(list[key]!.rate > 2 && list[key]!.loans >= 100, key);
});
