import { createHmac } from "node:crypto";
import type { ReviewRequest } from "@kitabee/core";
import { createServerClient } from "@/lib/supabase/server";
import { getStripeDelivery } from "@/lib/stripeDelivery";
import { sendReviewInvitation } from "@/lib/email";

export function reviewInvitesEnabled() {
  return process.env.REVIEW_REQUESTS_ENABLED === "true"
    && Boolean(process.env.REVIEW_RECIPIENT_SECRET?.trim() && process.env.REVIEW_REPLY_POSTAL_ADDRESS?.trim());
}

async function settle(
  job: ReviewRequest,
  patch: Partial<ReviewRequest>,
) {
  const { error } = await createServerClient().from("review_requests")
    .update({ lease_until: null, ...patch })
    .eq("id", job.id).eq("status", "sending").eq("attempts", job.attempts);
  if (error) throw new Error("Could not record review request result.");
}

async function send(job: ReviewRequest) {
  const supabase = createServerClient();
  const { data: order, error } = await supabase.from("orders")
    .select("status, contact_email, delivery_details_in_stripe")
    .eq("id", job.order_id).eq("stripe_payment_intent_id", job.payment_intent_id).maybeSingle();
  if (error) throw new Error("Review order lookup failed.");
  if (!order || order.status !== "delivered") {
    await settle(job, { status: "skipped", last_error: "Order is no longer eligible." });
    return;
  }
  const email = (order.delivery_details_in_stripe
    ? (await getStripeDelivery(job.order_id, "email")).email
    : order.contact_email)?.trim();
  if (!email) {
    await settle(job, { status: "skipped", last_error: "No checkout email is available." });
    return;
  }
  const recipientKey = createHmac("sha256", process.env.REVIEW_RECIPIENT_SECRET!)
    .update(email.toLowerCase()).digest("hex");
  const { data: suppressed, error: suppressionError } = await supabase.from("review_suppressions")
    .select("recipient_key").eq("recipient_key", recipientKey).maybeSingle();
  if (suppressionError) throw new Error("Review preference lookup failed.");
  if (suppressed) {
    await settle(job, { status: "skipped", last_error: "Customer opted out of review requests." });
    return;
  }
  const { data: saved, error: recipientError } = await supabase.from("review_requests")
    .update({ recipient_key: recipientKey }).eq("id", job.id)
    .eq("status", "sending").eq("attempts", job.attempts).select("id").maybeSingle();
  if (recipientError || !saved) throw new Error("Review request lease is no longer active.");
  await sendReviewInvitation(email, job.id, job.token, process.env.REVIEW_REPLY_POSTAL_ADDRESS!);
  await settle(job, { status: "sent", sent_at: new Date().toISOString(), last_error: null });
}

export async function sendDueReviewInvitations() {
  if (!reviewInvitesEnabled()) return { enabled: false, processed: 0 };
  let processed = 0;
  const supabase = createServerClient();
  for (; processed < 5; processed++) {
    const { data, error } = await supabase.rpc("claim_review_request");
    if (error) throw new Error("Could not claim review requests.");
    const job = data?.[0];
    if (!job) break;
    try {
      await send(job);
    } catch {
      // Do not log the recipient, message body, or private review link.
      console.error("[review invite] attempt failed", job.id, job.attempts);
      await settle(job, {
        status: job.attempts >= 3 ? "failed" : "pending",
        due_at: new Date(Date.now() + 20 * 60_000).toISOString(),
        last_error: job.attempts >= 3 ? "Check Resend for prior acceptance before resending." : "Send failed. Will retry.",
      });
    }
  }
  return { enabled: true, processed };
}
