import Link from "next/link";
import { REVIEW_BUCKET } from "@kitabee/core";
import { createServerClient } from "@/lib/supabase/server";
import { reviewInvitesEnabled } from "@/lib/reviewInvites";
import { confirmReviewDelivery, moderateReview, sendDueReviewRequests } from "./actions";

export const dynamic = "force-dynamic";
const button = "rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold";

export default async function ReviewsPage({ searchParams }: {
  searchParams: Promise<{ filter?: string; notice?: string }>;
}) {
  const { filter, notice } = await searchParams;
  const status = filter === "published" || filter === "hidden" ? filter : "pending";
  const supabase = createServerClient();
  const [reviewResult, requestResult] = await Promise.all([
    supabase.from("book_reviews").select("*").eq("status", status).order("created_at", { ascending: status === "pending" }).limit(40),
    supabase.from("review_requests").select("order_id, due_at, status, attempts, last_error")
      .order("due_at", { ascending: false }).limit(20),
  ]);
  const reviews = reviewResult.data ?? [];
  const paths = reviews.flatMap((review) => [...review.photo_paths, ...[review.video_path, review.family_media_path].filter((path): path is string => Boolean(path))]);
  const signed = paths.length ? (await supabase.storage.from(REVIEW_BUCKET).createSignedUrls(paths, 600)).data : [];
  const media = new Map(signed?.map(({ path, signedUrl }) => [path, signedUrl]));
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <h1 className="text-2xl font-bold">Book reviews</h1>
      {notice && <p role="status" className="rounded-lg bg-blue-50 p-3 text-sm">{notice}</p>}
      {(reviewResult.error || requestResult.error) && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">The review tables are unavailable. Check the review migrations and the database connection.</p>
      )}
      <section className="space-y-3 rounded-xl border bg-white p-4">
        <h2 className="font-semibold">Review invitations</h2>
        <form action={confirmReviewDelivery} className="flex flex-wrap items-center gap-3">
          <label className="text-sm">Order ID <input name="order_id" required className="rounded border px-2 py-1" /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confirmed" required /> The carrier or customer confirmed delivery</label>
          <button className={button}>Confirm and queue</button>
        </form>
        <form action={sendDueReviewRequests}>
          <button disabled={!reviewInvitesEnabled()} className={`${button} disabled:opacity-40`}>Send due invitations</button>
          {!reviewInvitesEnabled() && <span className="ml-2 text-sm text-gray-500">Sending is disabled.</span>}
        </form>
        <ul className="divide-y text-sm">
          {(requestResult.data ?? []).map((request) => (
            <li key={request.order_id} className="py-2">
              <Link href={`/orders/${request.order_id}`} className="font-medium underline">{request.order_id.slice(0, 8)}</Link>
              {" · "}{request.status}{" · Due "}{new Date(request.due_at).toISOString().slice(0, 10)}
              {request.last_error ? ` · ${request.last_error}` : ""}
            </li>
          ))}
        </ul>
      </section>
      <nav className="flex gap-3 text-sm" aria-label="Review status">
        {["pending", "published", "hidden"].map((item) => (
          <Link key={item} href={`/reviews?filter=${item}`} aria-current={status === item ? "page" : undefined}
            className={`capitalize ${status === item ? "font-semibold underline" : ""}`}>{item}</Link>
        ))}
      </nav>
      <p className="text-sm text-gray-600">Use the same moderation rules for every rating. Review each upload before publishing. Keep faces and voices out of book-only media, and names, addresses and school details out of all media.</p>
      {!reviews.length && <p className="text-sm text-gray-600">No {status} reviews.</p>}
      {reviews.map((review) => {
        const reactionUrl = review.family_media_path ? media.get(review.family_media_path) : undefined;
        return (
          <article key={review.id} className="space-y-3 rounded-xl border bg-white p-4">
            <h2 className="font-semibold">{review.display_name} · {review.rating}/5 <Link href={`/orders/${review.order_id}`} className="ml-2 text-sm font-normal underline">Order</Link></h2>
            <p className="whitespace-pre-wrap break-words text-sm">{review.body}</p>
            {review.photo_paths.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {review.photo_paths.map((path) => media.get(path)
                  ? <img key={path} src={media.get(path) ?? undefined} alt="Submitted book photo" className="h-36 rounded object-contain" />
                  : <span key={path} className="text-sm">Photo unavailable</span>)}
              </div>
            )}
            {review.video_path && (media.get(review.video_path)
              ? <video src={media.get(review.video_path) ?? undefined} controls preload="none" className="max-h-48 rounded" />
              : <p className="text-sm">Video unavailable</p>)}
            {review.family_media_path && (
              <div className="space-y-2 rounded-lg border p-3">
                <h3 className="text-sm font-semibold">Family reaction</h3>
                <p className="text-sm">{review.family_media_consent_at ? "Parent or guardian publication permission recorded." : "Publication permission missing."}</p>
                {reactionUrl ? review.family_media_path.endsWith(".mp4")
                  ? <video src={reactionUrl} controls preload="none" className="max-h-48 rounded" aria-label="Submitted family reaction" />
                  : <img src={reactionUrl} alt="Submitted family reaction" className="h-36 rounded object-contain" />
                  : <p className="text-sm">Reaction unavailable</p>}
              </div>
            )}
            <form action={moderateReview} className="flex flex-wrap items-center gap-3">
              <input name="id" type="hidden" value={review.id} />
              {review.media_consent && (review.photo_paths.length > 0 || review.video_path) && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="show_media" defaultChecked={review.show_media} /> Publish book-only media
                </label>
              )}
              {review.family_media_path && review.family_media_consent_at && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="show_family_media" defaultChecked={review.show_family_media} disabled={!reactionUrl && !review.show_family_media} /> Approve family reaction for public display
                </label>
              )}
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="featured" defaultChecked={review.featured} /> Feature on homepage</label>
              <button name="action" value="publish" className={button}>{review.status === "published" ? "Save display settings" : "Publish review"}</button>
              {review.status !== "hidden" && <button name="action" value="hide" className={button}>Hide review</button>}
            </form>
          </article>
        );
      })}
    </div>
  );
}
