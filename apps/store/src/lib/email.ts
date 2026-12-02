import { Resend } from "resend";
import { customerOrderUrl } from "@kitabee/core";

// Lazy so importing this module doesn't throw at build/import time when
// RESEND_API_KEY isn't set (e.g. Next collects route data at build time,
// which evaluates this module even though no email is actually sent then).
let cachedResend: Resend | null = null;
function getResend(): Resend {
  if (!cachedResend) cachedResend = new Resend(process.env.RESEND_API_KEY);
  return cachedResend;
}

const FROM = "Flipping Smiles <hello@flippingsmiles.com>";
const HTML_ENTITIES: Record<string, string> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);
}

export async function sendShippingNotification({
  to,
  heroName,
  bookTitle,
  orderId,
  trackingNumber,
  trackingUrl,
  carrierName,
}: {
  to: string;
  heroName: string;
  bookTitle: string;
  orderId: string;
  trackingNumber: string | null;
  trackingUrl: string | null;
  carrierName: string | null;
}) {
  const orderUrl = customerOrderUrl(orderId);
  const carrierUrl = trackingUrl && /^https?:\/\//i.test(trackingUrl) ? trackingUrl : null;
  const trackingLabel = trackingNumber
    ? `${carrierName ? `${carrierName} · ` : ""}${trackingNumber}`
    : null;

  const { error } = await getResend().emails.send({
    from: FROM,
    to,
    subject: `${heroName}'s book has shipped! 📦`,
    text: [
      `The hardcover edition of ${bookTitle} has shipped!`,
      ...(trackingLabel ? [`Tracking: ${trackingLabel}`] : []),
      ...(carrierUrl ? [`Track your package: ${carrierUrl}`] : []),
      `View your order status: ${orderUrl}`,
      `Order ID: ${orderId}`,
      "Questions? Reply to this email or reach us at hello@flippingsmiles.com.",
    ].join("\n\n"),
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1a1a1a">
        <h1 style="font-size:24px;margin:0 0 8px">It's on its way! 📦</h1>
        <p style="color:#555;margin:0 0 24px;line-height:1.6">
          <strong>${escapeHtml(heroName)}</strong>'s hardcover copy of <strong>${escapeHtml(bookTitle)}</strong> has shipped and is headed to your door.
        </p>

        ${trackingLabel ? `
        <div style="background:#f9f7f4;border-radius:12px;padding:20px;margin-bottom:24px">
          <p style="margin:0 0 4px;font-size:13px;color:#888;font-weight:600;text-transform:uppercase;letter-spacing:0.05em">Tracking</p>
          <p style="margin:0;font-size:14px;color:#444">
            <span style="font-family:monospace">${escapeHtml(trackingLabel)}</span>
          </p>
        </div>` : ""}

        ${carrierUrl ? `
        <a href="${escapeHtml(carrierUrl)}" style="display:inline-block;background:#1a1a1a;color:#fff;text-decoration:none;padding:12px 24px;border-radius:10px;font-weight:600;font-size:14px;margin-right:8px">
          Track your package →
        </a>` : ""}
        <a href="${orderUrl}" style="display:inline-block;color:#1a1a1a;text-decoration:underline;padding:12px 0;font-weight:600;font-size:14px">
          View your order status
        </a>

        <p style="font-size:13px;color:#555;overflow-wrap:anywhere">Order ID <strong>${escapeHtml(orderId)}</strong></p>

        <p style="font-size:12px;color:#aaa;margin-top:32px">
          Questions? Reply to this email or reach us at hello@flippingsmiles.com
        </p>
      </div>
    `,
  }, { idempotencyKey: `order-shipped/${orderId}` });
  if (error) throw new Error(`Resend rejected the email: ${error.name}`);
}
