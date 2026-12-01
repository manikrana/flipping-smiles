import { NextRequest, NextResponse } from "next/server";
import { getStripe } from "@/lib/stripe";
import { markOrderPaidAndFulfill } from "@/lib/fulfillment";
import type Stripe from "stripe";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const body = await req.text();
  const signature = req.headers.get("stripe-signature");

  if (!signature || !process.env.STRIPE_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(body, signature, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error("[stripe webhook] signature verification failed:", err);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  if (event.type === "payment_intent.succeeded") {
    const paymentIntent = event.data.object as Stripe.PaymentIntent;
    // order_ids (plural, comma-separated) is the cart-checkout shape; order_id
    // (singular) is kept as a fallback for any PaymentIntent already in
    // flight from the old single-order checkout when this deploys.
    const orderIds = paymentIntent.metadata.order_ids
      ? paymentIntent.metadata.order_ids.split(",")
      : paymentIntent.metadata.order_id
        ? [paymentIntent.metadata.order_id]
        : [];

    if (orderIds.length === 0) {
      console.error("[stripe webhook] payment_intent.succeeded with no order_id(s) metadata:", paymentIntent.id);
      return NextResponse.json({ received: true });
    }

    if (paymentIntent.metadata.cart_pricing === "1") {
      const lineAmounts = (paymentIntent.metadata.order_paid_cents ?? "").split(",");
      const paidCents = lineAmounts.map(Number);
      const shippingAmounts = paymentIntent.metadata.order_shipping_cents?.split(",");
      if (
        paymentIntent.currency !== "usd" || orderIds.length !== paidCents.length ||
        new Set(orderIds).size !== orderIds.length ||
        lineAmounts.some((amount) => !/^\d+$/.test(amount)) ||
        paidCents.some((amount) => !Number.isSafeInteger(amount) || amount < 0) ||
        paidCents.reduce((sum, amount) => sum + amount, 0) !== paymentIntent.amount_received ||
        (shippingAmounts && (
          shippingAmounts.length !== paidCents.length ||
          shippingAmounts.some((amount, index) => !/^\d+$/.test(amount) || Number(amount) > paidCents[index])
        ))
      ) {
        console.error("[stripe webhook] Invalid cart payment breakdown:", paymentIntent.id);
        return NextResponse.json({ error: "Invalid payment breakdown" }, { status: 500 });
      }
      await Promise.all(orderIds.map((id, index) => markOrderPaidAndFulfill(id, {
        intentId: paymentIntent.id,
        paidCents: paidCents[index],
        promoCode: paymentIntent.metadata.promo_code ?? "",
      })));
    } else {
      await Promise.all(orderIds.map((id) => markOrderPaidAndFulfill(id)));
    }
  }

  return NextResponse.json({ received: true });
}
