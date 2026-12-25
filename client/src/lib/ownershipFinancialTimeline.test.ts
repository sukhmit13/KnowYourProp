import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLoanSpans, buildOwnershipFinancialTimeline, mortgageParcelScope } from "./ownershipFinancialTimeline";

const loan = {
  doc_number: "11111111", recording_date: "2017-04-17", lender: "Example Bank",
  original_amount: 240000, effective_amount: 500000, modified: true,
  original_interest_rate: 3.25, original_maturity_date: "2027-04-17",
  effective_interest_rate: 5.5, effective_maturity_date: "2032-04-17",
  extraction_confidence: "high", is_credit_line: false,
  modifications: [{ doc_number: "22222222", recording_date: "2022-04-17",
    extraction_confidence: "high",
    new_amount: 500000, new_interest_rate: 5.5, new_maturity_date: "2032-04-17" }],
};
const build = (overrides: any = {}) => buildOwnershipFinancialTimeline({
  sales: [], mortgages: [], released: [], claims: [], releaseDocuments: [], ...overrides,
});
test("portfolio scope is instrument-specific; unknown and contradictory evidence are not single-parcel", () => {
  const pins = ["17071170240000", "17071170250000"];
  assert.equal(mortgageParcelScope({ documented_pins: pins, blanket: true }).portfolio, true);
  assert.match(mortgageParcelScope({ documented_pins: [pins[0]], blanket: false }).scopeLabel, /Single-parcel/);
  for (const evidence of [{}, { blanket: false }, { documented_pins: pins, blanket: false },
    { documented_pins: [pins[0], "bad-pin"], blanket: true }]) {
    assert.equal(mortgageParcelScope(evidence).scopeLabel, "Parcel scope unconfirmed");
  }
  const events = build({ mortgages: [
    { ...loan, modifications: [], documented_pins: [pins[0]], blanket: false },
    { ...loan, doc_number: "PORTFOLIO", modifications: [], recording_date: "2020-01-01", documented_pins: pins, blanket: true },
  ] });
  assert.equal(events[1].portfolio, false);
  assert.equal(events[0].portfolio, true);
  assert.match(events[0].scopeWarning!, /share.*not stated.*Do not compare/);
  assert.equal(events[0].amount, 240000, "total retained without allocating it to the subject");
});
test("portfolio modifications and releases qualify scope without asserting new collateral or payoff allocations", () => {
  const portfolio = { ...loan, documented_pins: ["17071170240000", "17071170250000"], blanket: true,
    satisfied_by: "RELEASE", satisfy_match: "doc-ref" };
  const events = build({ mortgages: [portfolio], released: [portfolio],
    releaseDocuments: [{ documentNumber: "RELEASE", recordedDate: "2024-01-01" }] });
  const modification = events.find(event => event.label === "Loan modified")!;
  assert.match(modification.scopeWarning!, /collateral changes.*not established/);
  const loanRow = events.find(event => event.key.startsWith("loan-"))!;
  assert.match(loanRow.scopeWarning!, /share.*not stated/);
  assert.match(loanRow.status, /Released Jan 1, 2024 by #RELEASE/);
});
test("multi-parcel sale warnings apply only to that transaction, never neighboring dates", () => {
  const sale = { ms: Date.parse("2010-01-01"), date: "2010", price: 500000, description: "",
    targetId: "sale", fullRecord: "Sale" };
  const events = build({ sales: [{ ...sale, key: "earlier" },
    { ...sale, key: "later", ms: Date.parse("2020-01-01"), sharedDeed: true }] });
  assert.equal(events[1].scopeWarning, undefined);
  assert.match(events[0].scopeWarning!, /allocation is not stated/);
});
test("financing remains visible without a sale; modifications use their own dates and are not additive debt", () => {
  const events = build({ mortgages: [loan] });
  assert.equal(events.length, 2);
  assert.equal(events[1].amount, 240000);
  assert.equal(events[1].ms, Date.parse("2017-04-17"));
  assert.match(events[1].terms.join(" "), /3\.25%/);
  assert.doesNotMatch(events[1].terms.join(" "), /5\.5%|2032/);
  assert.equal(events[0].amount, 500000);
  assert.equal(events[0].label, "Loan modified");
  assert.match(events[0].terms.join(" "), /5\.5%/);
  assert.match(events[0].status, /do not add to its original principal/);
});
test("ordinary loans do not become confirmed refinances or imply value growth", () => {
  const events = build({ mortgages: [{ ...loan, modified: false, modifications: [] },
    { ...loan, doc_number: "33333333", recording_date: "2024-01-01", original_amount: 750000,
      modified: false, modifications: [], cashOutSuspect: true }] });
  assert.equal(events[1].label, "Mortgage recorded");
  assert.equal(events[0].label, "Possible refinance");
  assert.doesNotMatch(JSON.stringify(events), /appreciat|cash taken out|property is worth/i);
});
test("unknown original terms are not retroactively filled from a modification", () => {
  const events = build({ mortgages: [{ ...loan, original_amount: null, original_interest_rate: null,
    original_maturity_date: null }] });
  assert.equal(events[1].amount, null);
  assert.deepEqual(events[1].terms, []);
});
test("a modification's terms require its own extraction confidence, not the mortgage's confidence", () => {
  const event = build({ mortgages: [{ ...loan, modifications: [{
    ...loan.modifications[0], extraction_confidence: "low",
  }] }] })[0];
  assert.deepEqual(event.terms, []);
});
test("credit lines and low-confidence extractions do not invent balloons, rates or appraisals", () => {
  const event = build({ mortgages: [{ ...loan, is_credit_line: true, modifications: [],
    extraction_confidence: "low" }] })[0];
  assert.equal(event.amountLabel, "Maximum indebtedness");
  assert.deepEqual(event.terms, ["Revolving line of credit"]);
  const estimated = build({ mortgages: [{ doc_number: "44444444", effective_amount: 200000,
    effective_maturity_date: "2030-01-01", maturity_source: "estimated", extraction_confidence: "high" }] })[0];
  assert.deepEqual(estimated.terms, []);
});
test("a supported mortgage release has a real date but never a zero balance or payoff assertion", () => {
  const released = { ...loan, modifications: [], satisfied_by: "55555555", satisfy_match: "doc-ref" };
  const events = build({ mortgages: [released], released: [released],
    releaseDocuments: [{ documentNumber: "55555555", recordedDate: "2023-06-01" }] });
  assert.equal(events.length, 1, "one row per loan");
  assert.match(events[0].status, /^Released Jun 1, 2023 by #55555555$/);
  assert.doesNotMatch(events[0].status, /paid|balance/i);
});
test("every lien, judgment and lawsuit is listed, and only a foreclosure filing is called one", () => {
  const events = build({ mortgages: [{ ...loan, modifications: [] }], claims: [
    { documentNumber: "66666666", documentType: "MECHANICS LIEN", recordedDate: "2018-01-01" },
    { documentNumber: "77777777", documentType: "JUDGMENT", recordedDate: "2019-01-01" },
    { documentNumber: "88888888", documentType: "LIS PENDENS", recordedDate: "2020-01-01" },
    { documentNumber: "99999999", documentType: "FORECLOSURE", recordedDate: "2021-01-01", isProbablyCleared: true },
  ] });
  assert.deepEqual(events.filter(event => event.kind !== "financing").map(event => event.kind), ["foreclosure", "claim", "claim", "claim"]);
  assert.equal(events[0].kind, "foreclosure");
  assert.equal(events[0].amount, null);
  assert.match(events[0].status, /Historical.*verification/);
  assert.equal(events[0].targetId, "ownership-claim-99999999");
});
test("foreclosure-linked lis pendens requires supported document text, not an assumed connection", () => {
  const claim = { documentNumber: "99999999", documentType: "LIS PENDENS", extracted: {
    extraction_confidence: "high", filing_details: { basis: "complaint to foreclose the mortgage" },
  } };
  assert.equal(build({ claims: [claim] })[0].kind, "foreclosure");
  assert.equal(build({ claims: [{ ...claim, extracted: { ...claim.extracted, extraction_confidence: "low" } }] })[0].kind, "claim");
});
test("all financial history remains visible instead of being displaced by claims or truncated at twelve", () => {
  const events = build({ mortgages: Array.from({ length: 15 }, (_, index) => ({
    ...loan, doc_number: `LOAN-${index}`, modifications: [], recording_date: `${2000 + index}-01-01`,
  })) });
  assert.equal(events.length, 15);
  assert.equal(events[0].date, "Jan 1, 2014");
  assert.equal(events[14].date, "Jan 1, 2000");
});
test("nominal/trust transfers retain their qualification and are not market sale evidence", () => {
  const event = build({ sales: [{ key: "sale-nominal", ms: Date.parse("2016-01-01"), date: "2016",
    price: 1, isTransfer: true, status: "Into a land trust — likely a title transfer, not a sale",
    description: "Owner to trust", targetId: "ownership-sale-nominal", fullRecord: "Quit claim" }] })[0];
  assert.equal(event.label, "Transfer recorded");
  assert.equal(event.amountLabel, "Declared transfer amount");
  assert.match(event.status, /not a sale/);
});

test("combined history is newest first with undated records last", () => {
  const events = build({
    sales: [{ key: "sale-2026", ms: Date.parse("2026-01-20"), date: "Jan 20, 2026",
      price: 580000, description: "Seller to buyer", targetId: "sale", fullRecord: "Warranty deed" }],
    mortgages: [{ ...loan, recording_date: "2006-08-10", modifications: [],
      satisfied_by: "RELEASE", satisfy_match: "doc-ref" },
      { ...loan, doc_number: "UNDATED", recording_date: null, modifications: [] }],
    releaseDocuments: [{ documentNumber: "RELEASE", recordedDate: "2014-03-11" }],
  });
  assert.deepEqual(events.map(event => event.label),
    ["Sale recorded", "Mortgage recorded", "Mortgage recorded"]);
  assert.equal(events.at(-1)?.ms, null);
  assert.equal(events.filter(event => event.kind === "sale").length, 1);
});

test("a loan bar ends only at a dated release or a later sale", () => {
  const base = { ...loan, modifications: [], recording_date: "2010-01-01" };
  const sale = { key: "s", ms: Date.parse("2015-05-01"), date: "May 1, 2015", price: 300000, description: "", targetId: "s", fullRecord: "" };
  const purchase = { ...sale, key: "p", ms: Date.parse("2009-12-20") };
  const span = (over: any, releaseDocuments: any[] = []) => {
    const row = { ...base, ...over };
    return buildLoanSpans({ sales: [purchase, sale], mortgages: [row], released: over.closed ? [row] : [], releaseDocuments })[0];
  };
  assert.equal(span({}).state, "open");
  assert.equal(span({}).end, null);
  const released = span({ closed: true, satisfied_by: "R", satisfy_match: "doc-ref" }, [{ documentNumber: "R", recordedDate: "2013-06-01" }]);
  assert.equal(released.state, "released");
  assert.equal(released.end, Date.parse("2013-06-01"));
  assert.equal(span({ closed: true, resolved_by_sale: true }).end, sale.ms);
  assert.equal(span({ closed: true, satisfied_by: "R", satisfy_match: "inferred — verify" }, [{ documentNumber: "R", recordedDate: "2013-06-01" }]).state, "unknown");
});
