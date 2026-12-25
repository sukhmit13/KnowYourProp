import type Stripe from "stripe";

export interface PaidSubscription { subscriptionId: string; customerId: string | null; email: string | null }

/** A plan is only ever granted from what Stripe says, never from what the browser sends. */
export async function paidSubscriptionFrom(
  stripe: Pick<Stripe, "checkout" | "subscriptions">, sessionId: unknown,
): Promise<PaidSubscription | null> {
  if (typeof sessionId !== "string" || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return null;
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  if (session.mode !== "subscription" || session.status !== "complete" || session.payment_status !== "paid") return null;
  const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
  if (!subscriptionId) return null;
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  if (!["active", "trialing"].includes(subscription.status)) return null;
  return {
    subscriptionId,
    customerId: (typeof session.customer === "string" ? session.customer : session.customer?.id) ?? null,
    email: session.customer_details?.email?.toLowerCase() ?? null,
  };
}
