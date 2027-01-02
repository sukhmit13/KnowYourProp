import assert from "node:assert/strict";
import test from "node:test";
import { drivewayAnswer, drivewayLines, listingDriveway, type DrivewayPhoto } from "../shared/driveway";
import type { LotPicture } from "../shared/lotLayout";
import { agreedLook, lotCrop, readLotPhoto } from "./driveway";

const said = (...facts: string[]) => ({ facts, onMarket: true, listed: null });
const photo = (driveway: any): DrivewayPhoto => ({ status: "read", year: 2025, driveway, garage: "no" });

test("only the listing's own words count, and an alley is not a street driveway", () => {
  assert.equal(listingDriveway(said("Side driveway for two cars")), true);
  assert.equal(listingDriveway(said("Driveway off the alley")), null);
  assert.equal(listingDriveway(said("No driveway")), false);
  assert.equal(listingDriveway(said("2 car garage")), null);
  assert.equal(listingDriveway(null), null);
});
test("both, one, neither and unclear are told apart", () => {
  const found = (p: any, s: any) => drivewayAnswer(p, s).found;
  assert.deepEqual([found(photo("yes"), said("Driveway")), found(photo("yes"), said()), found(photo("no"), said("Driveway")), found(photo("no"), said()), found(photo("unclear"), null), found({ status: "no-room" }, null), found(null, null)],
    ["confirmed", "photo", "listing", "no", "unknown", "no", "unknown"]);
  assert.match(drivewayLines(photo("yes"), null).join(""), /no listing to check it against.*Only one source/);
});
test("one doubt or one disagreement is never a yes", async () => {
  assert.deepEqual(agreedLook({ driveway: "yes", garage: "no" }, { driveway: "no", garage: "no" }), { driveway: "unclear", garage: "no" });
  assert.equal(agreedLook({ driveway: "Yes" }, {}).driveway, "unclear");
  const half = agreedLook({ driveway: "unclear", garage: "no" }, { driveway: "yes", garage: "no" });
  assert.deepEqual(half, { driveway: "unclear", garage: "no", maybe: true });
  assert.equal(drivewayAnswer({ status: "read", year: 2025, ...half }, said("Side drive")).found, "confirmed");
  assert.equal(drivewayAnswer({ status: "read", year: 2025, ...half }, said()).found, "unknown");
  let asked = 0;
  const client: any = { messages: { create: async (q: any) => { asked++; assert.equal(q.messages[0].content[0].type, "image"); return { stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: '{"seen":"x","driveway":"yes","garage":"unclear"}' }] }; } } };
  const got = await readLotPhoto(client, "abc", [[0, 0], [100, 0], [100, 100], [0, 100]], "north (top)");
  assert.deepEqual([asked, got.driveway, got.garage], [2, "yes", "unclear"]);
});
test("the crop holds the lot and the street end", () => {
  // Street to the north, so the drawing's right is west: a 200-foot square photo centered on the lot.
  const picture = { box: [-87.701, 41.9, -87.7, 41.901], place: [-200, 0, 0, 200, 112, -38], view: [0, 0, 1, 1], lot: [[0, 0], [25, 0], [25, 125], [0, 125], [0, 0]], buildings: [], north: [0, -1], curb: 12 } as unknown as LotPicture;
  const { box, corners, street } = lotCrop(picture, 125);
  assert.ok(box[0] > -87.701 && box[2] < -87.7 && box[1] < box[3]);
  assert.equal(street, "north (top)");
  assert.ok(corners.every(([x, y]) => x > 0 && x < 100 && y > 0 && y < 100));
});
