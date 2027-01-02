import { getPublishedReviews } from "@/lib/bookReviews";

export async function BookReviews({ storyId }: { storyId?: string }) {
  const reviews = await getPublishedReviews(storyId);
  if (!reviews.length) return null;
  return (
    <section aria-labelledby={storyId ? "book-reviews" : "family-stories"} className="bg-white px-5 py-12 sm:py-16">
      <div className="mx-auto max-w-6xl">
        <h2 id={storyId ? "book-reviews" : "family-stories"} className="mb-5 font-display text-3xl font-bold text-ink">
          {storyId ? "Reviews for this book" : "Family stories"}
        </h2>
        {!storyId && <p className="mb-5 text-ink/75">Featured reviews from families who ordered a book.</p>}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {reviews.map((review) => (
            <article key={review.id} className="min-w-0 space-y-3 rounded-2xl border border-ink/15 bg-cream p-5">
              <p aria-label={`${review.rating} out of 5 stars`} className="font-semibold text-brand-600">
                <span aria-hidden="true">{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</span>
              </p>
              <p className="whitespace-pre-wrap break-words text-sm text-ink">{review.body}</p>
              <p className="text-sm font-semibold text-ink">{review.display_name} <span className="font-normal text-ink/70">· Verified purchase</span></p>
              {review.photos.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {review.photos.map((url, index) => (
                    <img key={url} src={url} loading="lazy" decoding="async"
                      alt={`Customer photo of the book ${index + 1}`} className="h-32 w-full rounded-lg object-contain" />
                  ))}
                </div>
              )}
              {review.video && <video className="max-h-56 w-full rounded-lg" src={review.video} controls playsInline preload="none" aria-label="Customer video of the book" />}
              {review.familyReaction && (
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-ink">Family reaction</p>
                  {review.familyReaction.kind === "video" ? (
                    <video className="max-h-56 w-full rounded-lg" src={review.familyReaction.url} controls playsInline preload="none" aria-label="Family reaction video" />
                  ) : (
                    <img className="max-h-56 w-full rounded-lg object-contain" src={review.familyReaction.url} loading="lazy" decoding="async" alt="Family reaction to their personalized book" />
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
