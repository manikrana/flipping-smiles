import { Resend } from "resend";
import { customerOrderUrl } from "@kitabee/core";
import { renderOrderReceipt } from "./orderReceipt";
import type { AdminFulfillmentJobKind } from "./supabase/types";

// Lazy so importing this module doesn't throw at build/import time when
// RESEND_API_KEY isn't set (Next collects route data at build time, which
// evaluates this module even though no email is actually sent then).
let cachedResend: Resend | null = null;
function getResend(): Resend {
  if (!cachedResend) cachedResend = new Resend(process.env.RESEND_API_KEY);
  return cachedResend;
}

const FROM = "Flipping Smiles <hello@flippingsmiles.com>";
export const ADMIN_EMAIL = "rohit.bhoompally@gmail.com";

const ADMIN_MESSAGES = {
  admin_print_review: ["Book ready for print review", "The final PDF is saved. Review the book and its page checks in Studio, then approve and send it to print when ready."],
  admin_receipt_failed: ["Order receipt needs attention", "The order receipt could not be confirmed after the retry limit. Check Resend for prior acceptance before resending."],
  admin_generate_failed: ["Book generation needs attention", "The worker could not finish building the book after its retries. Open the order in Studio and check generation and PDF export."],
  admin_pdf_email_failed: ["Customer PDF email needs attention", "Delivery of the book email could not be confirmed after the retry limit. Check Resend for prior acceptance before resending."],
  admin_print_failed: ["Print submission needs attention", "Studio could not confirm the print submission. Look up the order in Gelato using the full order ID before retrying to avoid a duplicate print."],
} satisfies Record<AdminFulfillmentJobKind, [string, string]>;

export async function sendAdminFulfillmentEmail({
  kind, orderId, jobId,
}: {
  kind: AdminFulfillmentJobKind;
  orderId: string;
  jobId: string;
}) {
  const reference = orderId.slice(0, 8).toUpperCase();
  const [title, body] = ADMIN_MESSAGES[kind];
  const orderUrl = new URL(`/orders/${orderId}`, process.env.STUDIO_ADMIN_URL?.trim() || "http://localhost:3001");
  const { error } = await getResend().emails.send({
    from: FROM,
    to: process.env.FULFILLMENT_ADMIN_EMAIL?.trim() || ADMIN_EMAIL,
    subject: `${title} · ${reference}`,
    text: `${body}\n\nOpen in Studio: ${orderUrl}\nOrder ID: ${orderId}`,
  }, { idempotencyKey: `book-fulfillment/${jobId}` });
  if (error) throw new Error(`Resend rejected the email: ${error.name}`);
}

export async function sendCustomerBookEmail({
  to, orderId, heroName, bookTitle, deliveryEstimate, expressUpgrade, kind, jobId,
}: {
  to: string;
  orderId: string;
  heroName: string;
  bookTitle: string;
  deliveryEstimate: string | null;
  expressUpgrade: boolean;
  kind: "receipt" | "pdf_email";
  jobId: string;
}) {
  const site = "https://www.flippingsmiles.com";
  const message = kind === "receipt" ? renderOrderReceipt({ orderId, heroName, bookTitle, deliveryEstimate }) : {
    subject: "Your personalized book is ready — Flipping Smiles",
    text: [
      `Your digital copy of ${bookTitle} is ready to enjoy!`,
      `Download your book: ${site}/api/books/download/${jobId}\nThis private link is available for 30 days.`,
      "We’ve reviewed your book and sent your hardcover to our print partner. You’ll get another email when it ships, with tracking if available.",
      ...(expressUpgrade ? ["We upgraded your order to Express shipping at no extra charge."] : []),
      ...(deliveryEstimate ? [expressUpgrade ? `Estimated delivery: ${deliveryEstimate}.`
        : `Checkout delivery estimate: ${deliveryEstimate}.`] : []),
      `Track your order: ${customerOrderUrl(orderId)}\nOrder ID: ${orderId}`,
      "Questions? Reply to this email or reach us at hello@flippingsmiles.com.",
    ].join("\n\n"),
  };

  const { error } = await getResend().emails.send({ from: FROM, to, ...message }, {
    idempotencyKey: `book-fulfillment/${jobId}`,
  });
  if (error) throw new Error(`Resend rejected the email: ${error.name}`);
}

export async function sendAdminNewOrderNotification({
  orderId,
  heroName,
  bookTitle,
  cartoonReady,
}: {
  orderId: string;
  heroName: string;
  bookTitle: string;
  cartoonReady: boolean;
}) {
  const orderUrl = `https://kitabee-studio-production.up.railway.app/orders/${orderId}`;

  await getResend().emails.send({
    from: FROM,
    to: ADMIN_EMAIL,
    subject: `New order ready to generate — ${heroName}`,
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
        <h2 style="margin:0 0 8px">New paid order 🎉</h2>
        <p style="color:#555;margin:0 0 24px">A new order is ready to generate.</p>
        <table style="width:100%;border-collapse:collapse;margin-bottom:24px">
          <tr><td style="padding:8px 0;color:#888;font-size:13px">Hero</td><td style="padding:8px 0;font-weight:600">${heroName}</td></tr>
          <tr><td style="padding:8px 0;color:#888;font-size:13px">Book</td><td style="padding:8px 0">${bookTitle}</td></tr>
          <tr><td style="padding:8px 0;color:#888;font-size:13px">Character</td><td style="padding:8px 0">${cartoonReady ? "✅ Ready to generate" : "⚠️ Needs cartoon first"}</td></tr>
        </table>
        <a href="${orderUrl}" style="display:inline-block;background:#7c3aed;color:#fff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:600;font-size:14px">
          Open order →
        </a>
      </div>
    `,
  });
}

export async function sendReviewInvitation(
  to: string, requestId: string, token: string, postalAddress: string, testWithoutPreferences = false,
) {
  const url = new URL(`/review/${token}`, process.env.REVIEW_STORE_ORIGIN || "https://www.flippingsmiles.com");
  const preferences = new URL(url);
  preferences.searchParams.set("preferences", "1");
  const unsubscribeUrl = preferences.toString();
  const { error } = await getResend().emails.send({
    from: FROM,
    to,
    subject: "How was your Flipping Smiles book?",
    text: [
      "We’d love to hear how your book turned out. An honest review helps other families decide if it’s right for them.",
      `Leave a review: ${url}`,
      "You can write a few words or add an optional photo of the book. Please keep children’s faces, names, voices and addresses out of any media.",
      testWithoutPreferences ? "This is a one-time Studio test." : `Stop future review requests: ${unsubscribeUrl}`,
      postalAddress,
    ].filter(Boolean).join("\n\n"),
  }, { idempotencyKey: `book-review/${requestId}` });
  if (error) throw new Error("Resend rejected the review request.");
}
