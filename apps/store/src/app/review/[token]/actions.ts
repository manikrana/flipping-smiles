"use server";

import { randomUUID } from "node:crypto";
import sharp from "sharp";
import {
  parseOrderId, REVIEW_BUCKET, REVIEW_PHOTO_LIMIT, REVIEW_PHOTO_MAX_BYTES, REVIEW_VIDEO_MAX_BYTES,
} from "@kitabee/core";
import { createServerClient } from "@/lib/supabase/server";
import { getOpenReviewRequest, getReviewBooks, getReviewRequest } from "@/lib/bookReviews";

type Upload = { family: boolean; key: string; contents: Buffer; type: "image/webp" | "video/mp4" };

function text(form: FormData, field: string) {
  const value = form.get(field);
  return typeof value === "string" ? value.trim() : "";
}

function uploads(form: FormData, key: string): File[] {
  return form.getAll(key).filter((value): value is File => value instanceof File && value.size > 0);
}

export async function submitBookReview(token: string, orderId: string, form: FormData): Promise<{ error?: string }> {
  const id = parseOrderId(orderId);
  const rating = Number(text(form, "rating"));
  const displayName = text(form, "display_name");
  const body = text(form, "body");
  const mediaConsent = form.get("media_consent") === "on";
  if (!id || form.get("publish_consent") !== "on") return { error: "Confirm you’re an adult and give permission to publish the written review." };
  if (!Number.isInteger(rating) || rating < 1 || rating > 5 || displayName.length < 1 || displayName.length > 40 ||
      body.length < 1 || body.length > 1500) return { error: "Enter a star rating, display name and a short review." };

  const photos = uploads(form, "photos");
  const videos = uploads(form, "video");
  if (photos.length > REVIEW_PHOTO_LIMIT || photos.some((file) => file.size > REVIEW_PHOTO_MAX_BYTES)) {
    return { error: "Choose up to two photos, each 2 MB or smaller." };
  }
  if (videos.length > 1 || videos.some((file) => file.size > REVIEW_VIDEO_MAX_BYTES)) {
    return { error: "Choose one MP4 video, 5 MB or smaller." };
  }
  const reactions = uploads(form, "family_media");
  const reaction = reactions[0];
  const familyConsent = form.get("family_consent") === "on";
  if (reactions.length > 1) return { error: "Choose one family reaction photo or video." };
  if (reaction && !familyConsent) return { error: "A parent or guardian must give permission to publish the family reaction." };
  if (reaction?.type === "video/mp4" && videos.length) return { error: "Choose one video per review." };
  if (reaction) {
    const limit = reaction.type === "video/mp4" ? REVIEW_VIDEO_MAX_BYTES : REVIEW_PHOTO_MAX_BYTES;
    if (reaction.size > limit) return { error: "Choose a family photo up to 2 MB or an MP4 video up to 5 MB." };
  }

  if ((photos.length || videos.length) && !mediaConsent) return { error: "Give permission to publish the media or remove it." };

  const supabase = createServerClient();
  const bucket = supabase.storage.from(REVIEW_BUCKET);
  const saved: Upload[] = [];
  let submissionUncertain = false;
  try {
    const request = await getOpenReviewRequest(token);
    if (!request) return { error: "This review link has expired or is unavailable." };
    const book = (await getReviewBooks(request.payment_intent_id)).find((book) => book.id === id);
    if (!book || book.reviewed) return { error: "This book has already been reviewed or is unavailable." };

    const pending: Upload[] = [];
    const familyPhoto = reaction && reaction.type !== "video/mp4" ? reaction : undefined;
    for (const photo of familyPhoto ? [...photos, familyPhoto] : photos) {
      const family = photo === familyPhoto;
      if (!["image/jpeg", "image/png", "image/webp"].includes(photo.type)) {
        return { error: "Choose JPEG, PNG or WebP photos." };
      }
      try {
        const contents = await sharp(Buffer.from(await photo.arrayBuffer()), { limitInputPixels: 20_000_000 })
          .rotate().resize(1400, 1400, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
        pending.push({ family, key: `${id}/${family ? "family-" : ""}${randomUUID()}.webp`, contents, type: "image/webp" });
      } catch {
        return { error: "We couldn’t read one of the photos. Try a smaller JPEG or PNG." };
      }
    }
    const familyVideo = reaction?.type === "video/mp4" ? reaction : undefined;
    const video = familyVideo ?? videos[0];
    if (video) {
      const family = video === familyVideo;
      const contents = Buffer.from(await video.arrayBuffer());
      if (video.type !== "video/mp4" || contents.length < 16 || contents.toString("ascii", 4, 8) !== "ftyp") {
        return { error: "Choose an MP4 video." };
      }
      pending.push({ family, key: `${id}/${family ? "family-" : ""}${randomUUID()}.mp4`, contents, type: "video/mp4" });
    }
    for (const upload of pending) {
      const { error } = await bucket.upload(upload.key, upload.contents, { contentType: upload.type, upsert: false, cacheControl: "0" });
      if (error) throw new Error("Review media upload failed.");
      saved.push(upload);
    }

    submissionUncertain = true;
    const { data, error } = await supabase.rpc("submit_verified_book_review_with_testimonial", {
      p_token: token, p_order_id: id, p_rating: rating, p_display_name: displayName, p_body: body,
      p_photo_paths: saved.filter((upload) => !upload.family && upload.type === "image/webp").map(({ key }) => key),
      p_video_path: saved.find((upload) => !upload.family && upload.type === "video/mp4")?.key ?? null,
      p_media_consent: mediaConsent,
      p_family_media_path: saved.find((upload) => upload.family)?.key ?? null,
      p_family_consent: Boolean(reaction && familyConsent),
    });
    if (error) throw new Error("Review submission failed.");
    submissionUncertain = false;
    if (!data) {
      if (saved.length) await bucket.remove(saved.map(({ key }) => key));
      return { error: "This book has already been reviewed or your link expired. Refresh the page to check." };
    }
    return {};
  } catch {
    // If the database call may have committed, leave its private media intact.
    if (saved.length && !submissionUncertain) await bucket.remove(saved.map(({ key }) => key)).catch(() => {});
    return { error: "We couldn’t confirm your review. Reload the link before trying again." };
  }
}

export async function stopReviewRequests(token: string): Promise<{ error?: string }> {
  try {
    // The review window can expire without disabling email preferences.
    const request = await getReviewRequest(token);
    if (!request?.recipient_key) return { error: "We couldn’t find this preference link. Reply to the email for help." };
    const { error } = await createServerClient().from("review_suppressions")
      .upsert({ recipient_key: request.recipient_key }, { onConflict: "recipient_key", ignoreDuplicates: true });
    return error ? { error: "We couldn’t save your preference. Please try again." } : {};
  } catch {
    return { error: "We couldn’t save your preference. Please try again." };
  }
}
