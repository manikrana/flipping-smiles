import type { Metadata } from "next";
import { getOpenReviewRequest, getReviewBooks, getReviewRequest } from "@/lib/bookReviews";
import { ReviewForm, ReviewPreferences } from "./ReviewForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Review your book — Flipping Smiles",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function ReviewPage({ params, searchParams }: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ preferences?: string }>;
}) {
  const [{ token }, { preferences }] = await Promise.all([params, searchParams]);
  let content: React.ReactNode;
  try {
    if (preferences === "1") {
      const request = await getReviewRequest(token);
      content = request?.recipient_key ? <ReviewPreferences token={token} /> : <p>This preference link is unavailable.</p>;
    } else {
      const request = await getOpenReviewRequest(token);
      const books = request ? await getReviewBooks(request.payment_intent_id) : [];
      content = books.length ? books.map((book) => (
        <section key={book.id} className="rounded-2xl border border-ink/15 bg-white p-5">
          <h2 className="mb-3 font-display text-xl font-semibold">{book.title}</h2>
          {book.reviewed ? <p>We’ve already received your review for this book.</p> : <ReviewForm token={token} bookId={book.id} />}
        </section>
      )) : <p>This review link has expired or is unavailable. Reply to the invitation email for help.</p>;
    }
  } catch {
    content = <p>We couldn’t load this page. Please try again in a moment.</p>;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-5 pb-16 pt-36">
      <h1 className="font-display text-3xl font-bold">{preferences === "1" ? "Review email preferences" : "How was your book?"}</h1>
      {content}
    </div>
  );
}
