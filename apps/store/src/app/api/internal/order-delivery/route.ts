import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase/server";
import { getStripeDeliveryDetails, getStripeDeliveryEmail } from "@/lib/stripeDelivery";

export const runtime = "nodejs";

const headers = { "Cache-Control": "no-store" };
const EMAIL_STATUSES = ["paid", "generating", "preview_ready", "pdf_ready", "sent_to_print", "shipped", "delivered"];

export async function POST(request: NextRequest) {
  const expected = Buffer.from(process.env.FULFILLMENT_WEBHOOK_SECRET ?? "");
  const supplied = Buffer.from(request.headers.get("x-fulfillment-secret") ?? "");
  if (!expected.length || supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  }

  const payload = await request.json().catch(() => null);
  if (typeof payload?.orderId !== "string" ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(payload.orderId) ||
      (payload.purpose !== "print" && payload.purpose !== "email")) {
    return NextResponse.json({ error: "Invalid delivery request" }, { status: 400, headers });
  }

  const { data: order, error } = await createServerClient().from("orders")
    .select("status, delivery_details_in_stripe, stripe_payment_intent_id")
    .eq("id", payload.orderId).maybeSingle();
  if (error) return NextResponse.json({ error: "Order lookup failed" }, { status: 503, headers });
  if (!order?.delivery_details_in_stripe || !order.stripe_payment_intent_id ||
      !(payload.purpose === "print" ? order.status === "pdf_ready" : EMAIL_STATUSES.includes(order.status))) {
    return NextResponse.json({ error: "No delivery details for this order" }, { status: 404, headers });
  }

  try {
    const delivery = payload.purpose === "print"
      ? await getStripeDeliveryDetails(order.stripe_payment_intent_id)
      : { email: await getStripeDeliveryEmail(order.stripe_payment_intent_id) };
    return NextResponse.json(delivery, { headers });
  } catch {
    console.error("[order delivery] Stripe delivery lookup failed", payload.orderId);
    return NextResponse.json({ error: "Stripe delivery lookup failed" }, { status: 503, headers });
  }
}
