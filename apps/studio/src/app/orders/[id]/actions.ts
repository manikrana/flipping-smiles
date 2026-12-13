"use server";

import { createServerClient } from "@/lib/supabase/server";
import { signAsset } from "@/lib/supabase/assets";
import { submitToGelato, GELATO_MIN_PAGES, GELATO_MAX_PAGES } from "@/lib/gelato";
import { revalidatePath } from "next/cache";
import {
  chooseHolidayUpgrade, holidayUpgradeActive, isGelatoInnerPageCountSupported, quoteBookShipping, readHolidayUpgradeCap,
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

async function getHolidayUpgrade(
  orderId: string, quote: BookShippingQuote | null, shipping: OrderDeliveryDetails["shipping"],
): Promise<BookShippingQuote["holidayUpgrade"]> {
  const cap = readHolidayUpgradeCap(process.env.GELATO_HOLIDAY_UPGRADE_MAX_CENTS);
  if (!quote?.holidayUpgradeEligible || quote.service !== "standard" || cap === null || !holidayUpgradeActive(new Date())) {
    return null;
  }

  try {
    const quotes = await quoteBookShipping({ id: orderId, innerPageCount: quote.innerPageCount }, shipping);
    const express = chooseHolidayUpgrade(quote, quotes, cap, new Date(), 0);
    if (!express) return null;
    return {
      methodUid: express.methodUid, methodName: express.methodName, cents: express.cents,
      ...express.deliveryWindow,
    };
  } catch {
    console.warn("[print] Holiday shipping quote unavailable; using the selected shipping method", orderId);
    return null;
  }
}

export async function sendToPrint(orderId: string) {
  const supabase = createServerClient();

  const { data: order, error } = await supabase
    .from("orders")
    .select("status, pdf_url, pdf_page_count, cover_quality, shipping_address, contact_email, delivery_details_in_stripe, shipping_quote")
    .eq("id", orderId)
    .single() as unknown as {
      data: {
        status: string;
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

  // Sign the PDF path so Gelato can download it
  const pdfSignedUrl = await signAsset(supabase, order.pdf_url);

  if (order.pdf_page_count == null) {
    throw new Error("Page count unknown for this PDF — regenerate the PDF before sending to print.");
  }
  const pageCount = order.pdf_page_count;
  if (!isGelatoInnerPageCountSupported(pageCount)) {
    throw new Error(`Gelato requires an even interior page count from ${GELATO_MIN_PAGES} to ${GELATO_MAX_PAGES}. Regenerate this PDF before sending it to print.`);
  }

  try {
    if (order.shipping_quote && order.shipping_quote.innerPageCount !== pageCount) {
      throw new Error("The PDF page count changed since the shipping quote. Review the booking and shipping method before sending to print.");
    }
    const delivery = order.delivery_details_in_stripe
      ? await getStripeDelivery(orderId, "print") : getLegacyDelivery(order);
    const holidayUpgrade = await getHolidayUpgrade(orderId, order.shipping_quote, delivery.shipping);
    const gelato = await submitToGelato({
      orderId,
      pdfUrl: pdfSignedUrl,
      pageCount,
      delivery,
      shipmentMethodUid: holidayUpgrade?.methodUid ?? order.shipping_quote?.methodUid,
    });

    const { data: updated, error: saveError } = await supabase
      .from("orders")
      .update({
        status: "sent_to_print",
        gelato_order_id: gelato.id,
        ...(order.shipping_quote?.holidayUpgradeEligible
          ? { shipping_quote: { ...order.shipping_quote, holidayUpgrade } } : {}),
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
