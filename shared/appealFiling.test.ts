import assert from "node:assert/strict";
import test from "node:test";
import { APPEAL_FORMS, boardLine, boardStatus, boardWindowFor, formDue, OFFICE_RULES, readBoardDates, rulesDue, type BoardDates } from "./appealFiling";

const SHEET = `GROUP 	TOWNSHIP
OPEN FOR
FILING
Exemptions
(1st Installment) 	All townships 	8/3/2026 	9/1/2026
1
Rogers Park
8/3/2026 	9/1/2026 	9/11/2026
10/5/2026
Individual
10/26/2026 	10/28/2026
5
Lake
Lakeview
12/1/2026 	12/30/2026 	1/9/2027
6
Jefferson
12/28/2026 	1/26/2027 	2/5/2027
COOK COUNTY BOARD OF REVIEW DATES AND DEADLINES 2026 SESSION`;
const dates: BoardDates = { generatedAt: "2027-01-02T12:00:00Z", source: "x", ...readBoardDates(SHEET) };
const on = (day: string, read = day) => [{ ...dates, generatedAt: `${read}T12:00:00Z` }, new Date(`${day}T18:00:00Z`)] as const;

test("each township gets its own three dates, and hearing and exemption dates are left out", () => {
  assert.equal(dates.session, 2026);
  assert.deepEqual(dates.windows, [
    { townships: ["Rogers Park"], opens: "2026-08-03", closes: "2026-09-01", evidence: "2026-09-11" },
    { townships: ["Lake", "Lakeview"], opens: "2026-12-01", closes: "2026-12-30", evidence: "2027-01-09" },
    { townships: ["Jefferson"], opens: "2026-12-28", closes: "2027-01-26", evidence: "2027-02-05" },
  ]);
});

test("a sheet laid out another way is refused, never guessed at", () => {
  assert.throws(() => readBoardDates(SHEET.replace("12/28/2026 	1/26/2027 	2/5/2027", "12/28/2026 	1/26/2027")));
  assert.throws(() => readBoardDates(SHEET.replace("1/26/2027", "1/26/2026")));
  assert.throws(() => readBoardDates(SHEET.replace("2026 SESSION", "")));
  assert.throws(() => readBoardDates(SHEET.replace("Jefferson", "Lake")));
});

test("open on its last day in Chicago, closed the next", () => {
  assert.deepEqual([boardStatus("Jefferson", ...on("2027-01-02")).status, boardStatus("Jefferson", ...on("2027-01-02")).daysLeft], ["open", 24]);
  // 11 PM in Chicago on the last day is already the next day in UTC.
  assert.equal(boardStatus("Jefferson", on("2027-01-20")[0], new Date("2027-01-27T05:00:00Z")).status, "open");
  assert.equal(boardStatus("Jefferson", on("2027-01-20")[0], new Date("2027-01-27T07:00:00Z")).status, "closed");
  assert.equal(boardStatus("Lake View", ...on("2026-12-15")).status, "open");
});

test("old or missing dates never say open, and a township not on the sheet is not called closed", () => {
  assert.equal(boardStatus("Jefferson", ...on("2027-01-20", "2026-12-20")).status, "check needed");
  assert.equal(boardStatus("Jefferson", null).status, "check needed");
  assert.equal(boardStatus("South Chicago", ...on("2027-01-02")).status, "not posted");
});

test("a form is due for a check on its date", () => {
  const form = APPEAL_FORMS[0];
  assert.equal(formDue(form, form.recheckBy), true);
  assert.equal(formDue(form, form.checked), false);
  const board = APPEAL_FORMS.find((f) => f.link)!, papers = (links: string[]) => ({ generatedAt: "", links, rulesUpdated: "July 27, 2026" });
  assert.equal(formDue(board, board.checked, papers([board.link!])), false);
  assert.equal(formDue(board, board.checked, papers(["https://www.cookcountyboardofreview.com/2027.pdf"])), true);
  const rules = OFFICE_RULES.find((r) => r.updated)!;
  assert.deepEqual([rulesDue(rules, rules.checked, papers([])), rulesDue(rules, rules.checked, { ...papers([]), rulesUpdated: "July 26, 2027" })], [false, true]);
});

test("the first look states the Board's date and never sends the reader to look it up", () => {
  const dates: BoardDates = { generatedAt: "2027-01-02T08:00:00.000Z", session: 2026, source: "https://www.cookcountyboardofreview.com/sheet.pdf",
    windows: [{ townships: ["Jefferson"], opens: "2026-12-28", closes: "2027-01-26", evidence: "2027-02-05" }, { townships: ["Lakeview"], opens: "2026-08-31", closes: "2026-09-29", evidence: "2026-10-09" }] };
  const jefferson = boardWindowFor("Jefferson", dates);
  assert.equal(boardLine("Jefferson", jefferson, "2027-01-03"), "The Board of Review's 2026 window for Jefferson is open until January 26, 2027, with evidence due February 5, 2027.");
  assert.equal(boardLine("Jefferson", jefferson, "2026-12-20"), "The Board of Review's 2026 window for Jefferson opens December 28, 2026 and closes January 26, 2027.");
  // The County spells it "Lake View" and the Board "Lakeview". A day that has passed stays passed, however old the reading.
  assert.equal(boardLine("Lake View", boardWindowFor("Lake View", dates), "2027-06-01"), "The Board of Review's 2026 window for Lake View closed September 29, 2026.");
  // Not on the sheet yet: say so with the day we looked, never "closed".
  const north = boardWindowFor("North Chicago", dates);
  assert.equal(boardLine("North Chicago", north, "2027-01-03"), "The Board of Review had not posted North Chicago's 2026 dates when we last looked on January 2, 2027.");
  // An old reading of an open or unposted window is not relied on, so the page links the Board's calendar instead.
  assert.equal(boardLine("Jefferson", jefferson, "2027-01-25"), null);
  assert.equal(boardLine("North Chicago", north, "2027-02-15"), null);
  assert.equal(boardWindowFor(null, dates), null);
  assert.equal(boardWindowFor("Jefferson", null), null);
});
