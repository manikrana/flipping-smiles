"use server";

import { parseOrderId } from "@kitabee/core";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { sendManualReviewInvite } from "@/lib/manualReviewInvite";
import { createServerClient } from "@/lib/supabase/server";
import { sendDueReviewInvitations } from "@/lib/reviewInvites";

export async function confirmReviewDelivery(orderId: string, form: FormData) {
  const id = parseOrderId(orderId);
  if (!id) redirect("/orders");
  let notice = "Confirm that the carrier or customer reported delivery.";
  if (form.get("confirmed") === "on") {
    const { data, error } = await createServerClient().rpc("confirm_review_delivery", { p_order_id: id });
    notice = error ? "Could not queue the invitation." : data
      ? "Delivery confirmed. The invitation is queued unless this checkout already has a request."
      : "This order is no longer eligible for an invitation.";
  }
  redirect(`/orders/${id}?invitationNotice=${encodeURIComponent(notice)}#review-invitation`);
}

export async function sendDueReviewRequests() {
  let notice: string;
  try {
    const result = await sendDueReviewInvitations();
    notice = result.enabled ? `Processed ${result.processed} due invitations.` : "Review emails are disabled.";
  } catch {
    notice = "Could not process due invitations.";
  }
  redirect(`/orders?invitationNotice=${encodeURIComponent(notice)}#review-invitations`);
}


export async function sendOrderReviewEmail(orderId: string, useTestInbox: boolean) {
  const id = parseOrderId(orderId);
  if (!id) redirect("/orders");
  const password = process.env.SITE_PASSWORD;
  if (!password || (await cookies()).get("flippingsmiles_unlocked")?.value !== password) {
    redirect(`/unlock?from=${encodeURIComponent(`/orders/${id}#review-invitation`)}`);
  }

  let notice: string;
  try {
    notice = await sendManualReviewInvite(id, useTestInbox);
  } catch {
    notice = "Could not confirm the manual send. Check Resend before retrying.";
  }
  redirect(`/orders/${id}?invitationNotice=${encodeURIComponent(notice)}#review-invitation`);
}
