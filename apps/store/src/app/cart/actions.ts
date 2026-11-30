"use server";

import { createServerClient } from "@/lib/supabase/server";
import { getStripe } from "@/lib/stripe";
import { markOrderPaidAndFulfill } from "@/lib/fulfillment";
import { getCartId } from "@/lib/cart";
import { priceCart, usdToCents } from "@/lib/cartPricing";
import { getPromoCode } from "@/lib/promoCodes";
import type Stripe from "stripe";

function isEditableIntent(intent: Stripe.PaymentIntent) {
  return ["requires_payment_method", "requires_confirmation", "requires_action"].includes(intent.status);
}

async function cancelEditableIntent(stripe: Stripe, intent: Stripe.PaymentIntent) {
  if (intent.status === "canceled") return true;
  if (!isEditableIntent(intent)) return false;
  try {
    await stripe.paymentIntents.cancel(intent.id);
    return true;
  } catch (error) {
    const latest = await stripe.paymentIntents.retrieve(intent.id);
    if (latest.status === "canceled") return true;
    if (!isEditableIntent(latest)) return false;
    throw error;
  }
}

export async function applyCartPromo(input: string) {
  if (!await getCartId()) return { error: "Your cart could not be found." };
  const promo = typeof input === "string" ? getPromoCode(input) : null;
  return promo ?? { error: "That promo code isn't valid." };
}

export async function removeFromCart(orderId: string) {
  const cartId = await getCartId();
  if (!cartId) return { error: "Your cart could not be found." };
  const supabase = createServerClient();
  const { data: order, error } = await supabase.from("orders")
    .select("stripe_payment_intent_id").eq("id", orderId).eq("cart_id", cartId)
    .eq("status", "pending_payment").maybeSingle();
  if (error || !order) return { error: "That book is no longer available in this cart." };

  const intentId = order.stripe_payment_intent_id;
  if (intentId) {
    const stripe = getStripe();
    if (!await cancelEditableIntent(stripe, await stripe.paymentIntents.retrieve(intentId))) {
      return { error: "A payment is already underway for this cart." };
    }
  }
  const deletion = supabase.from("orders").delete().eq("id", orderId)
    .eq("cart_id", cartId).eq("status", "pending_payment");
  const { data: deleted, error: deleteError } = await (intentId
    ? deletion.eq("stripe_payment_intent_id", intentId)
    : deletion.is("stripe_payment_intent_id", null)).select("id").maybeSingle();
  if (deleteError || !deleted) return { error: "Your cart changed. Refresh and try again." };
  return { ok: true };
}

export async function saveCartContactAndShipping(formData: FormData) {
  const cartId = await getCartId();
  if (!cartId) throw new Error("Your cart could not be found — please start over.");

  const name = formData.get("name") as string;
  const email = formData.get("email") as string;
  const phone = formData.get("phone") as string;
  const address = formData.get("address") as string;
  const city = formData.get("city") as string;
  const state = formData.get("state") as string;
  const zip = formData.get("zip") as string;

  if (!name || !email || !address || !city || !zip) {
    throw new Error("Please fill in all required fields.");
  }

  const supabase = createServerClient();
  const { error } = await supabase
    .from("orders")
    .update({
      contact_email: email,
      contact_phone: phone || null,
      shipping_address: { name, address, city, state, zip },
    })
    .eq("cart_id", cartId)
    .eq("status", "pending_payment");

  if (error) throw new Error(error.message);
}

export async function createCartPaymentIntent(promoCode: string, expectedTotalCents: number) {
  const cartId = await getCartId();
  if (!cartId) return { error: "Your cart could not be found. Please start over." };
  if (typeof promoCode !== "string") return { error: "That promo code isn't valid." };
  const promo = promoCode.trim() ? getPromoCode(promoCode) : null;
  if (promoCode.trim() && !promo) return { error: "That promo code isn't valid." };

  const supabase = createServerClient();
  const { data: cartOrders, error } = await supabase
    .from("orders")
    .select("id, stripe_payment_intent_id, stories(price_usd, status, archived)")
    .eq("cart_id", cartId)
    .eq("status", "pending_payment")
    .order("id");

  if (error) throw new Error(error.message);
  if (!cartOrders || cartOrders.length === 0) return { error: "Your cart is empty." };

  const orderIds = cartOrders.map((o) => o.id);
  const orderIdsKey = orderIds.join(",");
  if (orderIdsKey.length > 500) return { error: "Please split these books into smaller orders." };
  const stories = cartOrders.map((order) => order.stories as unknown as {
    price_usd: number; status: string; archived: boolean;
  } | null);
  if (stories.some((story) => !story || story.status !== "ready" || story.archived)) {
    return { error: "A book in your cart is no longer available. Remove it to continue." };
  }
  const quote = priceCart(stories.map((story) => usdToCents(story!.price_usd)), promo?.amountOffCents);
  if (quote.totalCents !== expectedTotalCents) {
    return { error: "Your cart total changed. Refresh the page and try again." };
  }
  if (quote.totalCents < 50) return { error: "The payment total must be at least $0.50." };
  const metadata = {
    cart_pricing: "1",
    order_ids: orderIdsKey,
    order_paid_cents: quote.linePayments.join(","),
    subtotal_cents: String(quote.subtotalCents),
    discount_cents: String(quote.discountCents),
    promo_code: promo?.code ?? "",
  };
  const stripe = getStripe();

  const existingIds = [...new Set(cartOrders.flatMap((o) => o.stripe_payment_intent_id ?? []))];
  const existing = await Promise.all(existingIds.map((id) => stripe.paymentIntents.retrieve(id)));
  const live = existing.filter((intent) => intent.status !== "canceled");
  if (live.some((intent) => !isEditableIntent(intent))) {
    return { error: "A payment is already underway for this cart." };
  }
  const previous = live.length === 1 ? live[0] : null;
  if (previous?.client_secret && previous.amount === quote.totalCents &&
    cartOrders.every((order) => order.stripe_payment_intent_id === previous.id) &&
    Object.entries(metadata).every(([field, value]) => (previous.metadata[field] ?? "") === value)) {
    return { clientSecret: previous.client_secret, totalCents: quote.totalCents };
  }
  for (const intent of live) {
    if (!await cancelEditableIntent(stripe, intent)) {
      return { error: "A payment is already underway for this cart." };
    }
  }

  const paymentIntent = await stripe.paymentIntents.create({
    amount: quote.totalCents,
    currency: "usd",
    automatic_payment_methods: { enabled: true },
    metadata,
  });

  const { data: bound, error: bindError } = await supabase.rpc("bind_cart_payment", {
    p_cart_id: cartId,
    p_expected: Object.fromEntries(cartOrders.map((order) => [order.id, order.stripe_payment_intent_id])),
    p_payment_intent_id: paymentIntent.id,
  });
  if (bindError || !bound || !paymentIntent.client_secret) {
    await stripe.paymentIntents.cancel(paymentIntent.id);
    if (bindError) console.error("[cart] Could not bind payment:", bindError.message);
    return { error: "We couldn't prepare payment. Refresh the cart and try again." };
  }
  return { clientSecret: paymentIntent.client_secret, totalCents: quote.totalCents };
}

// Dev/test-mode bypass -- mirrors confirmDummyPayment's guard, fans out
// across every order in the cart instead of a single order.
export async function confirmDummyCartPayment(): Promise<void> {
  if (process.env.NODE_ENV === "production" || process.env.STRIPE_SECRET_KEY) {
    throw new Error("Simulated payments are only available during local development without Stripe.");
  }

  const cartId = await getCartId();
  if (!cartId) throw new Error("Your cart could not be found — please start over.");

  const supabase = createServerClient();
  const { data: cartOrders, error } = await supabase
    .from("orders")
    .select("id")
    .eq("cart_id", cartId)
    .eq("status", "pending_payment");

  if (error) throw new Error(error.message);
  if (!cartOrders || cartOrders.length === 0) throw new Error("Your cart is empty.");

  await Promise.all(cartOrders.map((o) => markOrderPaidAndFulfill(o.id)));
}
