import { NextRequest, NextResponse } from "next/server";
import { parseOrderId } from "@kitabee/core";
import { createServerClient } from "@/lib/supabase/server";
import { sendShippingNotification } from "@/lib/email";
import { getStripeDeliveryEmail } from "@/lib/stripeDelivery";

export const runtime = "nodejs";

type Tracking = { trackingCode?: string; trackingUrl?: string; shipmentMethodName?: string };
type GelatoEvent = Tracking & {
  event?: string;
  orderId?: string;
  orderReferenceId?: string;
  status?: string;
  fulfillmentStatus?: string;
  order?: { id?: string; orderReferenceId?: string };
  items?: (Tracking & { fulfillments?: Tracking[] })[];
  item?: Tracking;
};

// Gelato's Order Flow webhook fires on order status change and includes
// tracking info once an item ships. Registered as this route's full URL
// (with the shared secret below) in the Gelato dashboard for this store.
// See: https://dashboard.gelato.com/docs/webhooks/
//
// NOTE: Gelato's Order Flow API (distinct from GelatoConnect logistics) does
// not appear to sign webhook payloads — the query-param secret below is our
// own defense-in-depth on top of the URL only Gelato and us know. Revisit
// this if Gelato's dashboard exposes a signing secret when you register the
// webhook — if so, verify that instead/in addition.
export async function POST(req: NextRequest) {
  const secret = req.nextUrl.searchParams.get("secret");
  if (!process.env.GELATO_WEBHOOK_SECRET || secret !== process.env.GELATO_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null) as GelatoEvent | null;
  if (!body) return NextResponse.json({ error: "Invalid Gelato event" }, { status: 400 });

  const orderId = parseOrderId(body.orderReferenceId ?? body.order?.orderReferenceId ?? "");
  const gelatoOrderId = parseOrderId(body.orderId ?? body.order?.id ?? "");
  const trackingOnly = body.event === "order_item_tracking_code_updated";
  const status = body.fulfillmentStatus ?? body.status;
  if (!orderId || !gelatoOrderId || (body.event && !trackingOnly && body.event !== "order_status_updated") ||
      (!trackingOnly && status !== "shipped" && status !== "delivered")) {
    return NextResponse.json({ received: true });
  }

  const supabase = createServerClient();

  // The merchant reference is reused on retry, so match the current Gelato
  // order ID to ignore delayed events from older submissions.
  const item = body.items?.[0] ?? body.item;
  const fulfillment = body.items?.[0]?.fulfillments?.find((entry) => entry.trackingUrl || entry.trackingCode);
  const trackingCode = fulfillment?.trackingCode || item?.trackingCode || body.trackingCode;
  const trackingUrl = fulfillment?.trackingUrl || item?.trackingUrl || body.trackingUrl;
  const carrierName = fulfillment?.shipmentMethodName || item?.shipmentMethodName || body.shipmentMethodName;
  const tracking = {
    ...(trackingCode ? { tracking_number: trackingCode } : {}),
    ...(trackingUrl && /^https?:\/\//i.test(trackingUrl) ? { tracking_url: trackingUrl } : {}),
    ...(carrierName ? { carrier_name: carrierName } : {}),
  };
  if (Object.keys(tracking).length) {
    const { error } = await supabase.from("orders").update(tracking)
      .eq("id", orderId).eq("gelato_order_id", gelatoOrderId)
      .in("status", ["sent_to_print", "shipped", "delivered"]);
    if (error) return NextResponse.json({ error: "Could not save tracking" }, { status: 500 });
  }

  if (!trackingOnly && (status === "shipped" || status === "delivered")) {
    const { data: updated, error } = await supabase
      .from("orders")
      .update({ status })
      .eq("id", orderId)
      .eq("gelato_order_id", gelatoOrderId)
      .in("status", status === "shipped" ? ["sent_to_print"] : ["sent_to_print", "shipped"])
      .select("hero_name, contact_email, delivery_details_in_stripe, stripe_payment_intent_id, tracking_number, tracking_url, carrier_name, stories(title)")
      .maybeSingle();
    if (error) return NextResponse.json({ error: "Could not update order status" }, { status: 500 });

    if (updated && status === "shipped") {
      const order = updated as unknown as {
        hero_name: string; contact_email: string | null;
        delivery_details_in_stripe: boolean; stripe_payment_intent_id: string | null;
        tracking_number: string | null; tracking_url: string | null; carrier_name: string | null;
        stories: { title: string } | null;
      };
      try {
        const email = order.delivery_details_in_stripe && order.stripe_payment_intent_id
          ? await getStripeDeliveryEmail(order.stripe_payment_intent_id) : order.contact_email;
        if (email) {
          await sendShippingNotification({
            to: email,
            heroName: order.hero_name,
            bookTitle: order.stories?.title ? order.stories.title.replace(/{{hero_name}}/g, order.hero_name) : "your book",
            orderId,
            trackingNumber: order.tracking_number,
            trackingUrl: order.tracking_url,
            carrierName: order.carrier_name,
          });
        }
      } catch {
        console.error("[gelato webhook] shipping email failed", orderId);
      }
    }
  }

  return NextResponse.json({ received: true });
}
