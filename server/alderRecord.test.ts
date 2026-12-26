import assert from "node:assert/strict";
import test from "node:test";
import { sortAlderRecords, termStart } from "./alderRecord";

const roll = (date: string, absent: string[] = [], extra: string[] = [], status = "Scheduled") => ({
  date: `${date}T15:00:00+00:00`, status,
  attendance: [{ votes: [...Array.from({ length: 45 }, (_, i) => `P${i + 1}`), ...extra].map((personId) => ({ personId, voterName: personId, vote: absent.includes(personId) ? "Absent" : "Present" })) }],
});
const everyone = Array.from({ length: 45 }, (_, i) => `P${i + 1}`);

test("attendance leaves out cancelled meetings and sittings without a quorum", () => {
  const old = Array.from({ length: 100 }, (_, i) => roll(`20${11 + Math.floor(i / 10)}-0${1 + (i % 9)}-10`));
  const meetings = [...old, roll("2023-06-21", ["P2"], ["NEW"]), roll("2024-01-24", [], ["NEW"]), roll("2024-02-16", everyone, ["NEW"], "Cancelled"), roll("2024-03-01", everyone.slice(5), ["NEW"])];
  const people = [...everyone, "NEW"].map((id, i) => ({ personId: id.toLowerCase(), ward: String(i + 1).padStart(2, "0"), displayName: id, isActive: true }));
  const { wards, since } = sortAlderRecords(people, meetings, new Date("2026-12-26T00:00:00Z"))["alderperson_record.json"] as any;
  assert.equal(since, "2023-05-15");
  assert.deepEqual(wards["2"], { name: "P2", present: 1, meetings: 2, attendance: "50%", yearsInOffice: "15+" });
  assert.equal(wards["46"].yearsInOffice, "3");
  assert.equal(wards["46"].attendance, "100%");
});

test("a Council term starts on the third Monday of May", () => {
  assert.equal(termStart(new Date("2027-05-01T00:00:00Z")), "2023-05-15");
  assert.equal(termStart(new Date("2027-06-01T00:00:00Z")), "2027-05-17");
  assert.equal(termStart(new Date("2020-01-01T00:00:00Z")), "2019-05-20");
});
