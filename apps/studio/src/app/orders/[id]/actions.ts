"use server";

import { createServerClient } from "@/lib/supabase/server";
import { signAsset } from "@/lib/supabase/assets";
import { submitToGelato, GELATO_MIN_PAGES, GELATO_MAX_PAGES } from "@/lib/gelato";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import {
  parseOrderId, holidayDeliveryWindow, holidayUpgradeActive, isGelatoInnerPageCountSupported, quoteBookShipping, readHolidayUpgradeCap,
  type BookShippingQuote, type OrderDeliveryDetails,
} from "@kitabee/core";
import { getStripeDelivery } from "@/lib/stripeDelivery";
import { processFulfillmentJob } from "@/lib/orderFulfillment";
import { after } from "next/server";

function getLegacyDelivery(order: {
  shipping_address: { name?: string; address?: string; address2?: string; city?: string; state?: string; zip?: string; country?: string } | null;
  contact_email: string | null;
}): OrderDeliveryDetails {
  const shipping = order.shipping_address;
  const country = shipping?.country ?? "US";
  if (!shipping?.name || !shipping?.address || !shipping?.city || !shipping?.zip ||
      (["US", "CA", "AU"].includes(country) && !shipping.state) || !order.contact_email?.trim()) {
    throw new Error("Shipping address or recipient email incomplete.");
  }
  return {
    email: order.contact_email.trim(),
    phone: null,
    shipping: {
      name: shipping.name, line1: shipping.address, line2: shipping.address2, city: shipping.city,
      state: shipping.state ?? "", zip: shipping.zip, country,
    },
  };
}

type ExpressSelection = { methodUid: string; cents: number };

async function getPrintOrder(supabase: ReturnType<typeof createServerClient>, orderId: string) {
  const { data: order, error } = await supabase
    .from("orders")
    .select("status, gelato_order_id, pdf_url, pdf_page_count, cover_quality, shipping_address, contact_email, delivery_details_in_stripe, shipping_quote")
    .eq("id", orderId)
    .single() as unknown as {
      data: {
        status: string;
        gelato_order_id: string | null;
        pdf_url: string | null;
        cover_quality: "pending" | "passed" | "review" | null;
        pdf_page_count: number | null;
        contact_email: string | null;
        shipping_address: Parameters<typeof getLegacyDelivery>[0]["shipping_address"];
        delivery_details_in_stripe: boolean;
        shipping_quote: BookShippingQuote | null;
      } | null;
      error: unknown;
    };

  if (error || !order) throw new Error("Order not found");
  return order;
}

function getPrintDelivery(order: Awaited<ReturnType<typeof getPrintOrder>>, orderId: string) {
  return order.delivery_details_in_stripe ? getStripeDelivery(orderId, "print") : getLegacyDelivery(order);
}

async function studioUnlocked() {
  const password = process.env.SITE_PASSWORD;
  return password ? (await cookies()).get("flippingsmiles_unlocked")?.value === password : process.env.NODE_ENV !== "production";
}

export async function approveOrderCover(orderId: string, expectedCover: string) {
  const id = parseOrderId(orderId);
  if (!id || !await studioUnlocked()) return { error: "Unlock Studio to approve this cover." };

  const { data: approved, error } = await createServerClient().rpc("approve_saved_order_cover", {
    p_order_id: id, p_expected_cover: expectedCover,
  });
  if (error) return { error: "Studio could not record the cover approval. Refresh and try again." };
  if (!approved) return { error: "The cover or order changed, or generation or print submission is active. Refresh before approving." };

  revalidatePath("/orders");
  revalidatePath(`/orders/${id}`);
  revalidatePath(`/orders/${id}/history`);
  return { ok: true };
}

async function quoteManualExpress(
  orderId: string, standard: BookShippingQuote, shipping: OrderDeliveryDetails["shipping"],
) {
  const capCents = readHolidayUpgradeCap(process.env.GELATO_HOLIDAY_UPGRADE_MAX_CENTS);
  if (capCents === null) return { error: "The Express upgrade budget is not configured in Studio." };
  try {
    const quotes = await quoteBookShipping({ id: orderId, innerPageCount: standard.innerPageCount }, shipping);
    const express = quotes.find(({ service }) => service === "express");
    if (!express) return { error: "Gelato does not offer Express for this order." };
    const extraCents = Math.max(0, express.cents - standard.cents);
    const now = new Date();
    const deliveryWindow = holidayDeliveryWindow(express, now) ??
      (express.minDate && express.maxDate && !holidayUpgradeActive(now)
        ? { minDate: express.minDate, maxDate: express.maxDate } : undefined);
    return {
      quote: {
        methodUid: express.methodUid, methodName: express.methodName, cents: express.cents,
        minDays: express.minDays, maxDays: express.maxDays, deliveryWindow, extraCents, capCents,
      },
    };
  } catch {
    return { error: "Studio could not get a fresh Express quote from Gelato. Try again." };
  }
}

export async function getPrintExpressQuote(orderId: string): ReturnType<typeof quoteManualExpress> {
  if (!await studioUnlocked()) return { error: "Unlock Studio to check Express shipping." };
  try {
    const order = await getPrintOrder(createServerClient(), orderId);
    const standard = order.shipping_quote;
    if (order.status !== "pdf_ready" || order.gelato_order_id || !order.pdf_url ||
        standard?.service !== "standard" || order.pdf_page_count !== standard.innerPageCount ||
        !isGelatoInnerPageCountSupported(standard.innerPageCount)) {
      return { error: "Only Standard orders with a print-ready PDF can be upgraded." };
    }
    const delivery = await getPrintDelivery(order, orderId);
    return quoteManualExpress(orderId, standard, delivery.shipping);
  } catch {
    return { error: "Studio could not load this order’s delivery details for an Express quote." };
  }
}

export async function sendToPrint(orderId: string, expressSelection?: ExpressSelection) {
  if (expressSelection !== undefined && !await studioUnlocked()) return { error: "Unlock Studio to send with Express." };
  const supabase = createServerClient();
  const order = await getPrintOrder(supabase, orderId);
  if (order.gelato_order_id) throw new Error("This order already has a Gelato submission. Review it before retrying.");
  if (order.status !== "pdf_ready") {
    throw new Error(
      order.status === "sent_to_print" || order.status === "shipped" || order.status === "delivered"
        ? "This order has already been sent to print."
        : "PDF isn't ready for review yet — generate and export it first."
    );
  }
  if (!order.pdf_url) throw new Error("PDF not generated yet — export the PDF first");
  if (order.cover_quality && order.cover_quality !== "passed") {
    throw new Error("The cover must pass generation quality checks before printing.");
  }


  // Enforce the same QA gate server-side. The UI disables this action when a
  // page is unverified, but fulfillment must not depend on a client-side
  // button state: direct/stale requests must also fail closed.
  const { data: pageChecks, error: pageChecksError } = await supabase
    .from("order_pages")
    .select("page_number, generation_status, identity_verified, generation_quality")
    .eq("order_id", orderId)
    .order("page_number", { ascending: true });
  if (pageChecksError) throw new Error(`Could not verify order pages: ${pageChecksError.message}`);
  if (!pageChecks?.length) throw new Error("Cannot send to print: this order has no generated pages to verify.");
  const unsafePages = (pageChecks ?? []).filter(
    (page) => page.generation_status !== "done" || page.identity_verified !== true ||
      (page.generation_quality && page.generation_quality !== "passed")
  );
  if (unsafePages.length > 0) {
    throw new Error(
      `Cannot send to print: page${unsafePages.length === 1 ? "" : "s"} ${unsafePages.map((page) => page.page_number).join(", ")} ${unsafePages.length === 1 ? "has" : "have"} not passed identity and wardrobe verification.`
    );
  }

  if (order.pdf_page_count == null) {
    throw new Error("Page count unknown for this PDF — regenerate the PDF before sending to print.");
  }
  const pageCount = order.pdf_page_count;
  if (!isGelatoInnerPageCountSupported(pageCount)) {
    throw new Error(`Gelato requires an even interior page count from ${GELATO_MIN_PAGES} to ${GELATO_MAX_PAGES}. Regenerate this PDF before sending it to print.`);
  }

  const pdfSignedUrl = await signAsset(supabase, order.pdf_url);
  const { assertVerifiedPrintPdf } = await import("@/lib/pdf");
  await assertVerifiedPrintPdf(pdfSignedUrl);

  try {
    if (order.shipping_quote && order.shipping_quote.innerPageCount !== pageCount) {
      throw new Error("The PDF page count changed since the shipping quote. Review the booking and shipping method before sending to print.");
    }
    const delivery = await getPrintDelivery(order, orderId);
    let expressUpgrade: BookShippingQuote["expressUpgrade"] = null;
    if (expressSelection !== undefined) {
      if (!expressSelection || order.shipping_quote?.service !== "standard") {
        return { error: "Only an order paid with Standard shipping can be upgraded." };
      }
      const result = await quoteManualExpress(orderId, order.shipping_quote, delivery.shipping);
      if (!result.quote) return { error: result.error };
      const { extraCents, capCents, ...quote } = result.quote;
      if (extraCents > capCents) return { error: "The Express quote now exceeds the Studio upgrade budget." };
      if (quote.methodUid !== expressSelection.methodUid || quote.cents !== expressSelection.cents) {
        return { error: "The Express quote changed. Check the rate again before sending to print." };
      }
      expressUpgrade = quote;
    }

    const gelato = await submitToGelato({
      orderId,
      pdfUrl: pdfSignedUrl,
      pageCount,
      delivery,
      shipmentMethodUid: expressUpgrade?.methodUid ?? order.shipping_quote?.methodUid,
    });

    const { data: updated, error: saveError } = await supabase
      .from("orders")
      .update({
        status: "sent_to_print",
        gelato_order_id: gelato.id,
        ...(order.shipping_quote && (expressUpgrade || order.shipping_quote.expressUpgrade || order.shipping_quote.holidayUpgrade)
          ? { shipping_quote: { ...order.shipping_quote, holidayUpgrade: null, expressUpgrade } } : {}),
      })
      .eq("id", orderId)
      .eq("status", "pdf_ready")
      .select("id")
      .maybeSingle();
    if (saveError || !updated) {
      throw new Error(`Gelato accepted order ${gelato.id}, but Studio could not save it. Reconcile it before retrying.`);
    }
  } catch (failure) {
    const { error: flagError } = await supabase.from("order_fulfillment_jobs")
      .upsert({ order_id: orderId, kind: "admin_print_failed" }, {
        onConflict: "order_id,kind", ignoreDuplicates: true,
      });
    if (flagError) console.error("[print] Could not record failed submission", orderId, flagError.code);
    throw failure;
  } finally {
    revalidatePath("/orders");
    revalidatePath(`/orders/${orderId}`);
  }

  // The saved print submission enqueues the approved PDF. Leave any email
  // failure to fulfillment retries so it cannot look like a failed print.
  after(async () => {
    try {
      await processFulfillmentJob("pdf_email", orderId);
    } catch (error) {
      console.error("[print] Could not start the approved PDF email job", orderId, error);
    }
  });
}

// Manual QA override: an admin has looked at a page the automated judges
// flagged (identity/wardrobe unverified, or full quality checks failed) and
// approves it as-is. Clears the print gate for that page only and records the
// decision in the generation history so it stays auditable.
export async function acceptPageAnyway(orderId: string, pageNumber: number) {
  const supabase = createServerClient();
  const { data: order } = await supabase.from("orders").select("status").eq("id", orderId).single();
  if (!order) throw new Error("Order not found");
  if (["sent_to_print", "shipped", "delivered"].includes(order.status)) {
    throw new Error("This order has already been sent to print.");
  }
  const { data: page, error } = await supabase
    .from("order_pages")
    .select("id, generation_status, identity_verified, generation_quality")
    .eq("order_id", orderId)
    .eq("page_number", pageNumber)
    .single();
  if (error || !page) throw new Error(`Order page ${pageNumber} not found`);
  if (page.generation_status !== "done") throw new Error(`Page ${pageNumber} has not finished generating.`);

  const { error: updateError } = await supabase
    .from("order_pages")
    .update({
      identity_verified: true,
      ...(page.generation_quality ? { generation_quality: "passed" } : {}),
    })
    .eq("id", page.id);
  if (updateError) throw new Error(`Could not accept page ${pageNumber}: ${updateError.message}`);

  // Best-effort audit trail; never block the accept on it.
  await supabase.from("order_generation_history").insert({
    id: crypto.randomUUID(),
    order_id: orderId,
    run_id: crypto.randomUUID(),
    page_number: pageNumber,
    attempt: 0,
    stage: "manual review",
    outcome: "accepted",
    reason: `Accepted by admin despite failed automated checks (was identity_verified=${page.identity_verified}, quality=${page.generation_quality ?? "n/a"}).`,
    model: "human",
    prompt_version: "manual",
    reference_angle: null,
  }).then(({ error: logError }) => {
    if (logError) console.warn(`[order/accept] history log failed: ${logError.message}`);
  });

  revalidatePath(`/orders/${orderId}`);
}
