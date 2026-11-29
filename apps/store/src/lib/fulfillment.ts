import { createServerClient } from "./supabase/server";

// Called server-to-server by the Stripe webhook (real payments) and by the
// dev-mode dummy-payment action (when Stripe isn't configured) — either way,
// this is the single place that marks an order paid, emails the customer,
// and kicks off Studio's generation -> PDF pipeline.
export async function markOrderPaidAndFulfill(
  orderId: string,
  payment?: { intentId: string; paidCents: number; promoCode: string },
): Promise<boolean> {
  const supabase = createServerClient();

  const { data: updated, error } = payment
    ? await supabase.rpc("record_priced_order_payment", {
      p_order_id: orderId, p_payment_intent_id: payment.intentId,
      p_paid_cents: payment.paidCents, p_promo_code: payment.promoCode,
    })
    : await supabase.rpc("mark_order_paid_and_enqueue", { p_order_id: orderId });
  if (error) throw new Error(`Could not record payment for order ${orderId}: ${error.message}`);
  if (!updated) return false;

  await triggerFulfillment(orderId);
  return true;
}

export async function triggerFulfillment(orderId: string) {
  if (!process.env.STUDIO_APP_URL || !process.env.FULFILLMENT_WEBHOOK_SECRET) {
    console.error("[fulfillment] STUDIO_APP_URL / FULFILLMENT_WEBHOOK_SECRET not configured — skipping auto-generation");
    return;
  }
  try {
    const response = await fetch(`${process.env.STUDIO_APP_URL.replace(/\/$/, "")}/api/fulfillment/start`, {
      method: "POST",
      signal: AbortSignal.timeout(5000),
      headers: {
        "Content-Type": "application/json",
        "x-fulfillment-secret": process.env.FULFILLMENT_WEBHOOK_SECRET,
      },
      body: JSON.stringify({ orderId }),
    });
    if (response.status !== 202) {
      console.error(`[fulfillment] Studio rejected wake-up for order ${orderId}: HTTP ${response.status}`);
    }
  } catch (err) {
    // The scheduled worker can pick up the durable jobs after a missed wake-up.
    console.error(`[fulfillment] failed to trigger fulfillment for order ${orderId}:`, err);
  }
}
