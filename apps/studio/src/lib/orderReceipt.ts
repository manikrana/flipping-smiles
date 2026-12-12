import { customerOrderUrl } from "@kitabee/core";

const HTML_ENTITIES: Record<string, string> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);
}

export function renderOrderReceipt({ orderId, heroName, bookTitle, deliveryEstimate, sample = false }: {
  orderId: string;
  heroName: string;
  bookTitle: string;
  deliveryEstimate?: string | null;
  sample?: boolean;
}) {
  const displayOrderId = sample ? "DEMO-2026" : orderId;
  const orderUrl = sample ? "https://www.flippingsmiles.com/track" : customerOrderUrl(orderId);
  const hero = escapeHtml(heroName);
  const title = escapeHtml(bookTitle);
  const story = "We’ve received your order and we’re making your personalized book.";
  const nextSteps = "We’ll create and review your book, then send your hardcover to our print partner. Once it’s submitted for printing, we’ll email you a private PDF link. You’ll hear from us again when it ships, with tracking if available.";

  return {
    subject: `${sample ? "[Sample] " : ""}🎉 ${heroName}’s book is in the works! | Flipping Smiles`,
    text: [
      ...(sample ? ["Sample receipt for review. No order was placed."] : []),
      `🎉 Your order is in, and ${heroName} is the star!`,
      `We’ve received your order for ${bookTitle}. ${nextSteps}`,
      ...(deliveryEstimate ? [`Checkout delivery estimate: ${deliveryEstimate}.`] : []),
      `Order ID: ${displayOrderId}`,
      `Track your order: ${orderUrl}`,
      "Questions? Reply to this email or reach us at hello@flippingsmiles.com.",
    ].join("\n\n"),
    html: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Order received | Flipping Smiles</title>
</head>
<body style="margin:0;padding:0;background:#f7f1e8;color:#29231c;font-family:Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${story} We’ll email your PDF once your hardcover is submitted for printing.</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f7f1e8;">
    <tr><td align="center" style="padding:28px 14px;">
      <!--[if mso]><table role="presentation" width="560"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fffdf9;border:1px solid #eadfce;border-radius:22px;">
        <tr><td align="center" style="padding:28px 24px 22px;border-bottom:1px solid #eadfce;">
          <p style="margin:0;color:#703d19;font-size:17px;font-weight:bold;">Flipping Smiles</p>
        </td></tr>
        ${sample ? '<tr><td align="center" style="padding:12px 20px;background:#f9edd8;color:#624017;font-size:13px;">Sample receipt for review · No order was placed</td></tr>' : ""}
        <tr><td align="center" style="padding:32px 24px;background:#fbefd9;">
          <p aria-hidden="true" style="margin:0 0 12px;font-size:36px;line-height:1;">🎉</p>
          <p style="margin:0 0 10px;color:#703d19;font-size:12px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;">Order received</p>
          <h1 style="margin:0;font-family:Georgia,serif;font-size:33px;line-height:1.16;overflow-wrap:anywhere;">${hero} is the star!</h1>
        </td></tr>
        <tr><td style="padding:28px 24px 16px;">
          <p style="margin:0 0 18px;font-size:16px;line-height:1.65;">Thanks for ordering <strong>${title}</strong>. We’re creating a one-of-a-kind book with <strong>${hero}</strong> as the hero.</p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f7f1e8;border-radius:12px;">
            <tr><td style="padding:16px 18px;font-size:14px;line-height:1.6;">
              <strong>What happens next?</strong><br>
              ${nextSteps}
            </td></tr>
          </table>
          ${deliveryEstimate ? `<p style="margin:18px 0 0;color:#675748;font-size:13px;">Checkout delivery estimate: ${escapeHtml(deliveryEstimate)}.</p>` : ""}
          <p style="margin:18px 0 0;color:#675748;font-size:13px;overflow-wrap:anywhere;">Order ID <strong>${escapeHtml(displayOrderId)}</strong></p>
        </td></tr>
        <tr><td align="center" style="padding:8px 24px 28px;">
          <table role="presentation" cellspacing="0" cellpadding="0">
            <tr><td align="center" bgcolor="#754319" style="border-radius:12px;">
              <a href="${orderUrl}" style="display:inline-block;padding:14px 24px;border:1px solid #754319;border-radius:12px;color:#ffffff;text-decoration:none;font-size:15px;font-weight:bold;">Track your order</a>
            </td></tr>
          </table>
        </td></tr>
        <tr><td align="center" style="padding:18px 20px;border-top:1px solid #eadfce;color:#675748;font-size:13px;line-height:1.6;">Questions? Reply to this email or contact <a href="mailto:hello@flippingsmiles.com" style="color:#703d19;">hello@flippingsmiles.com</a>.</td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`,
  };
}
