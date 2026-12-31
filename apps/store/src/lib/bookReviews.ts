import { REVIEW_BUCKET, isReviewLinkOpen, parseOrderId, type BookReview } from "@kitabee/core";
import { createServerClient } from "@/lib/supabase/server";

export async function getReviewRequest(token: string) {
  if (!parseOrderId(token)) return null;
  const { data, error } = await createServerClient().from("review_requests")
    .select("id, payment_intent_id, sent_at, recipient_key")
    .eq("token", token).eq("status", "sent").maybeSingle();
  if (error) throw new Error("Review request lookup failed.");
  return data;
}

export async function getReviewBooks(paymentIntentId: string) {
  const supabase = createServerClient();
  const { data: orders, error } = await supabase.from("orders")
    .select("id, story_id")
    .eq("stripe_payment_intent_id", paymentIntentId).eq("status", "delivered")
    .not("gelato_order_id", "is", null).order("created_at");
  if (error) throw new Error("Review books lookup failed.");
  if (!orders?.length) return [];
  const [reviewResult, storyResult] = await Promise.all([
    supabase.from("book_reviews").select("order_id").in("order_id", orders.map(({ id }) => id)),
    supabase.from("stories").select("id, title").in("id", [...new Set(orders.map(({ story_id }) => story_id))]),
  ]);
  if (reviewResult.error || storyResult.error) throw new Error("Review details could not be loaded.");
  const titles = new Map(storyResult.data?.map(({ id, title }) => [id, title]));
  const reviewed = new Set(reviewResult.data?.map(({ order_id }) => order_id));
  return orders.map((order) => ({
    id: order.id,
    title: (titles.get(order.story_id) ?? "Personalized hardcover")
      .replace(/\{\{hero_name\}\}/g, "Your child"),
    reviewed: reviewed.has(order.id),
  }));
}

export async function getOpenReviewRequest(token: string) {
  const request = await getReviewRequest(token);
  return request && isReviewLinkOpen(request.sent_at) ? request : null;
}

type VisibleReview = Pick<BookReview, "id" | "rating" | "display_name" | "body"> & {
  photos: string[];
  video: string | null;
  familyReaction: { url: string; kind: "photo" | "video" } | null;
};

export async function getPublishedReviews(storyId?: string): Promise<VisibleReview[]> {
  try {
    const supabase = createServerClient();
    const query = supabase.from("book_reviews")
      .select("id, rating, display_name, body, show_media, photo_paths, video_path, show_family_media, family_media_path, family_media_consent_at")
      .eq("status", "published").order("created_at", { ascending: false });
    const { data, error } = await (storyId ? query.eq("story_id", storyId).limit(20) : query.eq("featured", true).limit(3));
    // The Store remains usable while one service is deployed ahead of the migration.
    if (error || !data?.length) return [];
    const visible = data.map((review) => ({
      id: review.id,
      rating: review.rating,
      display_name: review.display_name,
      body: review.body,
      photos: review.show_media ? review.photo_paths : [],
      video: review.show_media ? review.video_path : null,
      reaction: review.show_family_media && review.family_media_consent_at ? review.family_media_path : null,
    }));
    const paths = visible.flatMap(({ photos, video, reaction }) => [
      ...photos, ...[video, reaction].filter((path): path is string => Boolean(path)),
    ]);
    const signed = paths.length ? (await supabase.storage.from(REVIEW_BUCKET).createSignedUrls(paths, 600)).data : [];
    const urls = new Map(signed?.map(({ path, signedUrl }) => [path, signedUrl]));
    return visible.map(({ photos, video, reaction, ...review }) => {
      const familyUrl = reaction ? urls.get(reaction) : undefined;
      return {
        ...review,
        photos: photos.map((path) => urls.get(path)).filter((url): url is string => Boolean(url)),
        video: video ? urls.get(video) ?? null : null,
        familyReaction: reaction && familyUrl ? { url: familyUrl, kind: reaction.endsWith(".mp4") ? "video" : "photo" } : null,
      };
    });
  } catch {
    return [];
  }
}
