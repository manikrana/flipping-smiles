"use server";

import { parseOrderId } from "@kitabee/core";
import { redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { sendDueReviewInvitations } from "@/lib/reviewInvites";

function finish(message: string): never {
  redirect(`/reviews?notice=${encodeURIComponent(message)}`);
}

export async function moderateReview(form: FormData) {
  const id = parseOrderId(form.get("id"));
  const action = form.get("action");
  if (!id || (action !== "publish" && action !== "hide")) finish("Invalid review action.");
  const supabase = createServerClient();
  const { data: review, error } = await supabase.from("book_reviews")
    .select("media_consent, photo_paths, video_path, family_media_path, family_media_consent_at").eq("id", id).maybeSingle();
  if (error || !review) finish("Review could not be loaded.");
  const publish = action === "publish";
  const showMedia = publish && form.get("show_media") === "on";
  if (showMedia && (!review.media_consent || (!review.photo_paths.length && !review.video_path))) {
    finish("There is no approved publication consent for this media.");
  }
  const showFamilyMedia = publish && form.get("show_family_media") === "on";
  if (showFamilyMedia && (!review.family_media_path || !review.family_media_consent_at)) {
    finish("The family reaction needs parent or guardian permission before publication.");
  }
  const { error: writeError } = await supabase.from("book_reviews").update({
    status: publish ? "published" : "hidden",
    show_media: showMedia,
    show_family_media: showFamilyMedia,
    featured: publish && form.get("featured") === "on",
  }).eq("id", id);
  finish(writeError ? "Could not update the review." : publish ? "Review published." : "Review hidden.");
}

export async function confirmReviewDelivery(form: FormData) {
  const id = parseOrderId(form.get("order_id"));
  if (!id || form.get("confirmed") !== "on") finish("Enter the order ID and confirm delivery.");
  const { data, error } = await createServerClient().rpc("confirm_review_delivery", { p_order_id: id });
  finish(error ? "Could not confirm delivery." : data
    ? "Delivery confirmed. The request is queued if it hasn’t already been sent."
    : "No eligible shipped or delivered order was found.");
}

export async function sendDueReviewRequests() {
  let result;
  try {
    result = await sendDueReviewInvitations();
  } catch {
    finish("Could not process review requests.");
  }
  finish(result.enabled ? `Processed ${result.processed} due requests.` : "Review emails are disabled.");
}
