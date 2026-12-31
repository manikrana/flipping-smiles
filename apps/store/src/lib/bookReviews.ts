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
};

export async function getPublishedReviews(storyId?: string): Promise<VisibleReview[]> {
  try {
    const supabase = createServerClient();
    const query = supabase.from("book_reviews")
      .select("id, rating, display_name, body, show_media, photo_paths, video_path")
      .eq("status", "published").order("created_at", { ascending: false });
    const { data, error } = await (storyId ? query.eq("story_id", storyId).limit(20) : query.eq("featured", true).limit(3));
    // The Store remains usable while one service is deployed ahead of the migration.
    if (error || !data?.length) return [];
    const paths = data.flatMap((review) => review.show_media
      ? [...review.photo_paths, ...(review.video_path ? [review.video_path] : [])] : []);
    const signed = paths.length ? (await supabase.storage.from(REVIEW_BUCKET).createSignedUrls(paths, 600)).data : [];
    const urls = new Map(signed?.map(({ path, signedUrl }) => [path, signedUrl]));
    return data.map(({ id, rating, display_name, body, show_media, photo_paths, video_path }) => ({
      id, rating, display_name, body,
      photos: show_media ? photo_paths.map((path) => urls.get(path)).filter((url): url is string => Boolean(url)) : [],
      video: show_media && video_path ? urls.get(video_path) ?? null : null,
    }));
  } catch {
    return [];
  }
}
