import { createHmac } from "node:crypto";
import { ADMIN_EMAIL, sendReviewInvitation } from "@/lib/email";
import { createServerClient } from "@/lib/supabase/server";
import { getStripeDelivery } from "@/lib/stripeDelivery";

export async function hasReviewTestRecipient(orderId: string) {
  const { data, error } = await createServerClient().from("review_test_recipients")
    .select("order_id").eq("order_id", orderId).gt("expires_at", new Date().toISOString()).maybeSingle();
  return error ? null : Boolean(data);
}

export async function sendManualReviewInvite(orderId: string, useTestInbox: boolean) {
  const secret = process.env.REVIEW_RECIPIENT_SECRET?.trim() ? process.env.REVIEW_RECIPIENT_SECRET : undefined;
  const postalAddress = process.env.REVIEW_REPLY_POSTAL_ADDRESS?.trim() ?? "";
  if (!process.env.RESEND_API_KEY?.trim() || (!useTestInbox && (!secret || !postalAddress))) {
    return "Review email configuration is incomplete.";
  }

  const db = createServerClient();
  const { data: order, error: orderError } = await db.from("orders")
    .select("status, contact_email, delivery_details_in_stripe").eq("id", orderId).maybeSingle();
  if (orderError || order?.status !== "delivered") return "This order is unavailable or has not been delivered.";

  const destination = useTestInbox ? ADMIN_EMAIL : (order.delivery_details_in_stripe
    ? (await getStripeDelivery(orderId, "email")).email
    : order.contact_email);
  const recipient = destination?.trim();
  if (!recipient) return "No checkout email is available.";

  const key = secret ? createHmac("sha256", secret).update(recipient.toLowerCase()).digest("hex") : null;
  if (key) {
    const { data, error } = await db.from("review_suppressions").select("recipient_key").eq("recipient_key", key).maybeSingle();
    if (error) return "Could not verify the recipient’s review preferences.";
    if (data) return "The recipient opted out of review invitations.";
  }

  // The database verifies the confirmed recipient mode and consumes an override
  // before the mail provider is called. There is no fallback to the customer.
  const { data: reserved, error } = await db.rpc("reserve_manual_review_request", {
    p_order_id: orderId, p_use_test_inbox: useTestInbox,
  });
  if (error) return "Could not reserve the review invitation.";
  const request = reserved?.[0];
  if (!request) return "No email was sent. The checkout, invitation or recipient changed. Refresh the order before trying again.";

  try {
    await sendReviewInvitation(recipient, request.id, request.token, postalAddress, useTestInbox && !key);
  } catch {
    return "Could not confirm the send. Check Resend before retrying.";
  }

  const { data: saved, error: saveError } = await db.from("review_requests")
    .update({ status: "sent", sent_at: new Date().toISOString(), recipient_key: key, last_error: null })
    .eq("id", request.id).eq("status", "failed").select("id").maybeSingle();
  return saveError || !saved
    ? "Resend accepted the email, but Studio could not activate the review link."
    : useTestInbox ? "Review invitation sent to the test inbox." : "Review invitation sent to the order’s checkout email.";
}
