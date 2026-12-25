import assert from "node:assert/strict";
import test from "node:test";
import { paidSubscriptionFrom } from "./subscriptionAccess";

const stripe = (session: object, status = "active") => ({
  checkout: { sessions: { retrieve: async () => ({ mode: "subscription", status: "complete", payment_status: "paid", subscription: "sub_1", customer: "cus_1", customer_details: { email: "Buyer@Example.com" }, ...session }) } },
  subscriptions: { retrieve: async () => ({ status }) },
}) as any;

test("a paid, active subscription is recognised", async () => {
  assert.deepEqual(await paidSubscriptionFrom(stripe({}), "cs_live_1"), { subscriptionId: "sub_1", customerId: "cus_1", email: "buyer@example.com" });
});
test("unpaid, one-time, cancelled or made-up purchases grant nothing", async () => {
  assert.equal(await paidSubscriptionFrom(stripe({ payment_status: "unpaid" }), "cs_1"), null);
  assert.equal(await paidSubscriptionFrom(stripe({ status: "open" }), "cs_1"), null);
  assert.equal(await paidSubscriptionFrom(stripe({ mode: "payment" }), "cs_1"), null);
  assert.equal(await paidSubscriptionFrom(stripe({}, "canceled"), "cs_1"), null);
  for (const id of [undefined, "", "sub_1", { $ne: 1 }]) assert.equal(await paidSubscriptionFrom(stripe({}), id), null);
});
