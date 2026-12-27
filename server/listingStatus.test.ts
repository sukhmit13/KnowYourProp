import test from "node:test";
import assert from "node:assert/strict";
import { applyStatusCheck, detailsAreOld, buildListingStatusPrompt, checkListingStatus, readStatusCheck } from "./listingStatus";

const URL_A = "https://www.redfin.com/IL/Chicago/123-N-Main-St-60647/home/1", HOME = "123 N Main St, Chicago, IL 60647";
const reply = (answer: object, urls = [URL_A], stop_reason = "end_turn") => ({
  stop_reason,
  content: [
    { type: "thinking", thinking: "" },
    { type: "web_search_tool_result", content: urls.map((url) => ({ type: "web_search_result", url })) },
    { type: "text", text: `Here it is: ${JSON.stringify(answer)}` },
  ],
});
const now = "2026-12-25T12:00:00.000Z";
const saved: any = {
  status: "active", statusLabel: "Active", listPrice: 650000, sourceName: "Zillow", sourceUrl: "https://www.zillow.com/x", daysOnMarket: 12,
  soldDate: null, soldPrice: null, remarksSummary: "Brick two-flat", unitCount: 2, keyFacts: ["New roof"], checkedAt: "2026-12-22T12:00:00.000Z",
};

test("a status and price change keeps every other detail", () => {
  const check = readStatusCheck(reply({ status: "pending", statusLabel: "Contingent", sourceName: "Redfin", sourceUrl: URL_A, listPrice: 625000 }), HOME, now);
  const next = applyStatusCheck({ ...saved, unconfirmedAt: "2026-12-24T00:00:00Z" }, check);
  assert.deepEqual([next.status, next.listPrice, next.sourceName, next.checkedAt], ["pending", 625000, "Redfin", now]);
  assert.deepEqual([next.remarksSummary, next.unitCount, next.keyFacts], ["Brick two-flat", 2, ["New roof"]]);
  assert.equal((next as any).unconfirmedAt, undefined);
  assert.equal(next.detailsCheckedAt, saved.checkedAt, "the details keep the date they were read");
});

test("days on market keeps counting while it is still for sale", () => {
  const check = readStatusCheck(reply({ status: "active", statusLabel: "Active", sourceUrl: URL_A }), HOME, now);
  const next = applyStatusCheck(saved, check);
  assert.equal(next.daysOnMarket, 15);
  assert.equal(next.listPrice, 650000, "a price the page did not show is not blanked");
});

test("a status without a page from the search results is not believed", () => {
  const made = readStatusCheck(reply({ status: "off_market", statusLabel: "Sold", soldPrice: 1, sourceUrl: "https://www.redfin.com/other" }), HOME, now);
  assert.deepEqual([made.status, made.soldPrice], ["not_found", null]);
  assert.equal(readStatusCheck(reply({ status: "pending", sourceUrl: null }), HOME, now).status, "not_found");
  assert.equal(readStatusCheck(reply({ status: "pending", sourceUrl: URL_A.replace("www.", "") + "/?utm=1" }), HOME, now).status, "pending");
});

test("a cut-off, refused or garbled reply is an error, not a status", () => {
  assert.throws(() => readStatusCheck(reply({ status: "active" }, [URL_A], "max_tokens"), HOME));
  assert.throws(() => readStatusCheck(reply({ status: "active" }, [URL_A], "refusal"), HOME));
  assert.throws(() => readStatusCheck(reply({ status: "maybe" }), HOME));
});

test("the prompt carries the last known answer and the date", () => {
  const prompt = buildListingStatusPrompt("123 N Main St", saved, "2026-12-25");
  assert.match(prompt, /Today is 2026-12-25/);
  assert.match(prompt, /Active, asking \$650000/);
});

test("a changed status is confirmed by the stronger model, an unchanged one is not paid for twice", async () => {
  const run = async (...answers: string[]) => {
    const models: string[] = [];
    const check = await checkListingStatus("x", saved, async (_a, _p, model) => {
      models.push(model);
      return { status: answers[models.length - 1], statusLabel: "", checkedAt: now } as any;
    });
    return [check.status, models.length, new Set(models).size];
  };
  assert.deepEqual(await run("active"), ["active", 1, 1]);
  assert.deepEqual(await run("not_found"), ["not_found", 1, 1]);
  assert.deepEqual(await run("off_market", "off_market"), ["off_market", 2, 2]);
  assert.deepEqual(await run("off_market", "active"), ["active", 2, 2], "the stronger model's answer stands");
});

test("a new price needs both checks, and a disagreement changes nothing", async () => {
  const run = (...answers: object[]) => { let n = 0; return checkListingStatus("x", saved, async () => ({ status: "active", statusLabel: "Active", listPrice: null, soldDate: null, soldPrice: null, checkedAt: now, ...answers[n++] }) as any).then((check) => ({ check, asked: n, next: applyStatusCheck(saved, check) })); };
  assert.equal((await run({ listPrice: 650000 })).asked, 1, "the same price costs one check");
  assert.equal((await run({ listPrice: 625000 }, { listPrice: 625000 })).next.listPrice, 625000);
  const split = await run({ listPrice: 625000 }, { listPrice: 599000 });
  assert.deepEqual([split.check.listPrice, split.next.listPrice, split.next.priceSeenAt], [null, 650000, saved.checkedAt]);
  assert.deepEqual([(await run({ listPrice: 625000 }, { status: "not_found" })).next.status, (await run({ listPrice: 625000 }, { status: "not_found" })).next.listPrice], ["active", 650000]);
  assert.equal((await run({ status: "pending" }, { status: "off_market" })).check.status, "not_found", "two different changes are no answer");
  const sold = await run({ status: "off_market", soldPrice: 640000 }, { status: "off_market", soldPrice: 460000, soldDate: "2026-12" });
  assert.deepEqual([sold.check.status, sold.check.soldPrice, sold.check.soldDate], ["off_market", null, "2026-12"]);
});

test("days on market come from the listing date, so repeated checks never drift", () => {
  let next = { ...saved, listedDate: "2026-12-01", rentRollReadAt: saved.checkedAt };
  for (const at of ["2026-12-23T23:00:00Z", "2026-12-24T01:00:00Z", "2026-12-25T02:00:00Z"]) next = applyStatusCheck(next, { status: "active", statusLabel: "Active", checkedAt: at } as any);
  assert.equal(next.daysOnMarket, 24);
  assert.equal(detailsAreOld(next, Date.parse("2027-01-20T00:00:00Z")), false);
  assert.equal(detailsAreOld(next, Date.parse("2027-01-22T00:00:00Z")), true, "counted from when the details were read");
});

test("a multi-unit listing saved before rents were asked for is read again once", () => {
  const at = Date.parse("2026-12-23T00:00:00Z");
  assert.equal(detailsAreOld(saved, at), true);
  assert.equal(detailsAreOld({ ...saved, rentRollReadAt: saved.checkedAt }, at), false);
  assert.equal(detailsAreOld({ ...saved, unitCount: 1 }, at), false);
  assert.equal(detailsAreOld({ ...saved, unitCount: 1, disclosures: ["Tenant in place until May"] }, at), true, "a rented house");
});
