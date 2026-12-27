import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CorridorFilter, CorridorTag, isOn, streetCounts } from "./CorridorFilter";

(globalThis as any).React = React;
const items = [{ mainStreet: "Chicago Ave" }, { mainStreet: "Grand Ave" }, { mainStreet: "Chicago Ave" }, { mainStreet: null }];

test("the filter keeps what is on any corridor, or on the one chosen", () => {
  assert.deepEqual([null, "any", "Grand Ave"].map((pick) => items.filter((i) => isOn(i, pick)).length), [4, 3, 1]);
  assert.deepEqual(streetCounts(items), [["Chicago Ave", 2], ["Grand Ave", 1]]);
});

test("streets are offered once corridors are chosen, and nothing is offered where there are none", () => {
  const html = (list: typeof items, pick: string | null) => renderToStaticMarkup(<CorridorFilter items={list} pick={pick} onPick={() => {}} />);
  assert.match(html(items, null), /Everywhere<\/span><b>4<.*On a major corridor<\/span><b>3</);
  assert.doesNotMatch(html(items, null), /Chicago Ave/);
  assert.match(html(items, "any"), /Chicago Ave<\/span><b>2</);
  assert.equal(html([{ mainStreet: null }], null), "");
  assert.match(renderToStaticMarkup(<CorridorTag street="Grand Ave" />), /Major corridor · Grand Ave/);
  assert.equal(renderToStaticMarkup(<CorridorTag street={null} />), "");
});
