"use server";

import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import { getStripe } from "@/lib/stripe";
import { markOrderPaidAndFulfill } from "@/lib/fulfillment";
import { getCartId, getOrCreateCartId } from "@/lib/cart";
import { priceCart, usdToCents, payableCart, MIN_PAYMENT_CENTS } from "@/lib/cartPricing";
import { getPromoCode, OWNER_PROMO_LABEL } from "@/lib/promoCodes";
import { liveShippingEnabled, quoteCartShipping, readShippingDetails } from "@/lib/gelatoShipping";
import { DEDICATION_PRICE_CENTS, checkDedication, estimateInnerPageCount, isGelatoInnerPageCountSupported, parseOrderId, type ShippingService } from "@kitabee/core";
import type Stripe from "stripe";

export async function addPreviewToCart(previewId: string): Promise<{ ok: true } | { error: string }> {
  const orderId = parseOrderId(previewId);
  const unavailable = { error: "This preview is no longer available for checkout in this cart." };
  const failed = { error: "We couldn't add your book to the cart. Please try again." };
  if (!orderId) return unavailable;

  const cartId = await getOrCreateCartId();
  const supabase = createServerClient();
  const { data: added, error: addError } = await supabase.from("orders")
    .update({ cart_id: cartId })
    .eq("id", orderId).eq("status", "pending_payment")
    .is("cart_id", null).is("stripe_payment_intent_id", null)
    .select("id").maybeSingle();
  if (addError) return failed;

  if (!added) {
    // Existing carts and repeat clicks can continue without moving the book.
    const { data: existing, error: lookupError } = await supabase.from("orders")
      .select("id").eq("id", orderId).eq("cart_id", cartId)
      .eq("status", "pending_payment").maybeSingle();
    if (lookupError) return failed;
    if (!existing) return unavailable;
  }

  revalidatePath("/cart");
  return { ok: true };
}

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

/** Adds, changes or (with null) removes a book's own dedication, an optional paid extra. */
export async function saveDedication(orderId: string, input: string | null): Promise<{ text: string | null; error: null } | { error: string }> {
  const cartId = await getCartId();
  if (!cartId) return { error: "Your cart could not be found." };
  let text: string | null = null;
  if (input !== null) {
    const checked = checkDedication(String(input));
    if (checked.error) return { error: checked.error };
    text = checked.text;
  }
  const supabase = createServerClient();
  const { data: order, error } = await supabase.from("orders")
    .select("stripe_payment_intent_id, stories(price_usd)").eq("id", orderId).eq("cart_id", cartId)
    .eq("status", "pending_payment").maybeSingle();
  const story = order?.stories as unknown as { price_usd: number } | null;
  if (error || !order || !story) return { error: "That book is no longer available in this cart." };

  // A payment already set up was for the old price, so it can't be reused.
  const intentId = order.stripe_payment_intent_id;
  if (intentId) {
    const stripe = getStripe();
    if (!await cancelEditableIntent(stripe, await stripe.paymentIntents.retrieve(intentId))) {
      return { error: "A payment is already underway for this cart." };
    }
  }
  const update = supabase.from("orders").update({
    dedication_text: text,
    amount_usd: (usdToCents(story.price_usd) + (text ? DEDICATION_PRICE_CENTS : 0)) / 100,
  }).eq("id", orderId).eq("cart_id", cartId).eq("status", "pending_payment");
  const { data: saved, error: saveError } = await (intentId
    ? update.eq("stripe_payment_intent_id", intentId)
    : update.is("stripe_payment_intent_id", null)).select("id").maybeSingle();
  if (saveError) return { error: "We couldn't save your dedication. Please try again." };
  if (!saved) return { error: "Your cart changed. Refresh and try again." };
  revalidatePath("/cart");
  return { text, error: null };
}

async function loadCartOrders(cartId: string) {
  const supabase = createServerClient();
  const { data, error } = await supabase.from("orders")
    .select("*, stories(price_usd, status, archived, layout_type, end_page_image_url, story_pages(id))")
    .eq("cart_id", cartId)
    .eq("status", "pending_payment")
    .order("id");

  if (error) {
    console.error("[cart] Order lookup failed", error.code);
    throw new Error("We couldn't load your cart. Try again.");
  }
  if (!data?.length) throw new Error("Your cart is empty.");
  if (data.map((order) => order.id).join(",").length > 500) {
    throw new Error("Please split these books into smaller orders.");
  }
  return data.map((order) => {
    const story = order.stories as unknown as {
      price_usd: number; status: string; archived: boolean;
      layout_type: string | null; end_page_image_url: string | null; story_pages: { id: string }[];
    } | null;
    if (!story || story.status !== "ready" || story.archived) {
      throw new Error("A book in your cart is no longer available. Remove it to continue.");
    }
    return {
      ...order,
      priceCents: usdToCents(story.price_usd) + (order.dedication_text ? DEDICATION_PRICE_CENTS : 0),
      innerPageCount: estimateInnerPageCount({
        layoutType: story.layout_type,
        storyPageCount: story.story_pages.length,
        hasEndPage: !!story.end_page_image_url,
      }),
    };
  });
}

async function getShippingOptions(books: Awaited<ReturnType<typeof loadCartOrders>>, details: ReturnType<typeof readShippingDetails>) {
  if (books.some((book) => !isGelatoInnerPageCountSupported(book.innerPageCount))) {
    throw new Error("A book in your cart is outside the printer's page range. Remove it to continue.");
  }
  try {
    return await quoteCartShipping(books, details);
  } catch (error) {
    // Provider response bodies can contain the shipping address.
    console.error("[cart] Gelato shipping quote failed", error instanceof Error && /^Gelato quote HTTP \d+$/.test(error.message) ? error.message : "");
    throw new Error("We couldn't get shipping rates. Please try again.");
  }
}

export async function getCartShippingOptions(formData: FormData) {
  if (!liveShippingEnabled()) return { error: "Live shipping is unavailable." };
  const cartId = await getCartId();
  if (!cartId) return { error: "Your cart could not be found. Please start over." };
  try {
    const options = await getShippingOptions(await loadCartOrders(cartId), readShippingDetails(formData));
    return { options: options.map(({ service, cents, minDays, maxDays }) => ({ service, cents, minDays, maxDays })) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "We couldn't load shipping options." };
  }
}

export async function createCartPaymentIntent(
  formData: FormData, promoCode: string, expectedTotalCents: number, shippingService: ShippingService | null,
) {
  const cartId = await getCartId();
  if (!cartId) return { error: "Your cart could not be found. Please start over." };
  if (typeof promoCode !== "string") return { error: "That promo code isn't valid." };
  const promo = promoCode.trim() ? getPromoCode(promoCode) : null;
  if (promoCode.trim() && !promo) return { error: "That promo code isn't valid." };

  const cartOrders = await loadCartOrders(cartId);
  const orderIds = cartOrders.map((o) => o.id);
  const details = readShippingDetails(formData);
  const shippingEnabled = liveShippingEnabled();
  if (shippingEnabled && shippingService !== "standard" && shippingService !== "express") {
    return { error: "Choose a shipping option before paying." };
  }
  const options = shippingEnabled ? await getShippingOptions(cartOrders, details) : [];
  const shipping = options.find((option) => option.service === shippingService);
  const quote = priceCart(cartOrders.map((order) => order.priceCents), promo);
  const payable = payableCart(quote.linePayments, shipping?.lines.map((line) => line.cents) ?? null, promo?.coversShipping);
  const { totalCents } = payable;
  if ((shippingEnabled && !shipping) || totalCents !== expectedTotalCents) {
    return {
      error: "The price or availability changed. Review your total and shipping options before paying.",
      options: options.map(({ service, cents, minDays, maxDays }) => ({ service, cents, minDays, maxDays })),
    };
  }
  if (totalCents < MIN_PAYMENT_CENTS) return { error: "The payment total must be at least $0.50." };
  const metadata = {
    cart_pricing: "1",
    order_ids: orderIds.join(","),
    order_paid_cents: payable.paid.join(","),
    ...(shipping ? {
      order_shipping_cents: payable.shippingCharged.join(","),
      shipping_service: shipping.service,
    } : {}),
    subtotal_cents: String(quote.subtotalCents),
    discount_cents: String(quote.discountCents),
    promo_code: promo?.coversShipping ? OWNER_PROMO_LABEL : promo?.code ?? "",
  };
  const stripe = getStripe();

  const existingIds = [...new Set(cartOrders.flatMap((o) => o.stripe_payment_intent_id ?? []))];
  const existing = await Promise.all(existingIds.map((id) => stripe.paymentIntents.retrieve(id)));
  const live = existing.filter((intent) => intent.status !== "canceled");
  if (live.some((intent) => !isEditableIntent(intent))) {
    return { error: "A payment is already underway for this cart." };
  }
  for (const intent of live) {
    if (!await cancelEditableIntent(stripe, intent)) {
      return { error: "A payment is already underway for this cart." };
    }
  }

  const { address, email, phone } = details;
  // Only the server can change this Stripe Customer. Use its shipping
  // details as the source of truth even if confirmation supplies other data.
  const customer = await stripe.customers.create({
    email,
    ...(phone ? { phone } : {}),
    shipping: {
      name: address.name,
      ...(phone ? { phone } : {}),
      address: {
        line1: address.address, ...(address.address2 ? { line2: address.address2 } : {}),
        city: address.city, state: address.state, postal_code: address.zip, country: address.country,
      },
    },
  }).catch(() => {
    throw new Error("We couldn't save your delivery details with Stripe. Check the address and try again.");
  });
  const paymentIntent = await stripe.paymentIntents.create({
    amount: totalCents,
    currency: "usd",
    customer: customer.id,
    automatic_payment_methods: { enabled: true },
    metadata,
  });

  const { data: bound, error: bindError } = await createServerClient().rpc("bind_cart_checkout", {
    p_cart_id: cartId,
    p_expected: Object.fromEntries(cartOrders.map((order) => [order.id, order.stripe_payment_intent_id])),
    p_payment_intent_id: paymentIntent.id,
    p_shipping_lines: shipping ? Object.fromEntries(orderIds.map((id, index) => [id, shipping.lines[index]])) : null,
  });
  if (bindError || !bound || !paymentIntent.client_secret) {
    await stripe.paymentIntents.cancel(paymentIntent.id);
    if (bindError) console.error("[cart] Could not bind payment:", bindError.message);
    return { error: "We couldn't prepare payment. Refresh the cart and try again." };
  }
  return {
    clientSecret: paymentIntent.client_secret, totalCents,
    shipping: shipping ? { service: shipping.service, cents: shipping.cents, minDays: shipping.minDays, maxDays: shipping.maxDays } : null,
  };
}

// Dev/test-mode bypass -- mirrors confirmDummyPayment's guard, fans out
// across every order in the cart instead of a single order.
export async function confirmDummyCartPayment(): Promise<void> {
  if (process.env.NODE_ENV === "production" || process.env.STRIPE_SECRET_KEY || liveShippingEnabled()) {
    throw new Error("Simulated payments are only available during local development without Stripe.");
  }

  const cartId = await getCartId();
  if (!cartId) throw new Error("Your cart could not be found — please start over.");

  const supabase = createServerClient();
  const { data: cartOrders, error } = await supabase
    .from("orders")
    .select("id")
    .eq("cart_id", cartId)
    .eq("status", "pending_payment")
    .is("stripe_payment_intent_id", null);

  if (error) throw new Error(error.message);
  if (!cartOrders || cartOrders.length === 0) throw new Error("Your cart is empty.");

  await Promise.all(cartOrders.map((o) => markOrderPaidAndFulfill(o.id)));
}
